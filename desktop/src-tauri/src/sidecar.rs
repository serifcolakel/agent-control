use anyhow::{anyhow, Context, Result};
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::time::timeout;

pub struct SidecarHandle {
    pub port: u16,
    pub child: Option<Child>,
}

impl SidecarHandle {
    pub fn shutdown(mut self) {
        if let Some(mut child) = self.child.take() {
            let _ = child.start_kill();
        }
    }
}

fn project_root(app: &AppHandle) -> Result<PathBuf> {
    // Dev: parent of desktop/ is the project root (agent-ctrl).
    // Prod: bundled resources path.
    if cfg!(debug_assertions) {
        let cwd = std::env::current_dir().context("cwd")?;
        // src-tauri lives under desktop/, so two levels up = agent-ctrl.
        let candidate = cwd.parent().and_then(|p| p.parent()).map(|p| p.to_path_buf());
        if let Some(root) = candidate {
            if root.join("office.py").exists() {
                return Ok(root);
            }
        }
        // Fallback: walk up from cwd looking for office.py.
        let mut cur = cwd.clone();
        for _ in 0..5 {
            if cur.join("office.py").exists() {
                return Ok(cur);
            }
            match cur.parent() {
                Some(p) => cur = p.to_path_buf(),
                None => break,
            }
        }
        Err(anyhow!("could not locate office.py from cwd {:?}", cwd))
    } else {
        let resource = app
            .path()
            .resource_dir()
            .context("resource dir")?
            .join("python");
        Ok(resource)
    }
}

fn python_binary() -> String {
    std::env::var("AGENT_CTRL_PYTHON").unwrap_or_else(|_| "python3".to_string())
}

pub async fn spawn_python_sidecar(app: &AppHandle) -> Result<SidecarHandle> {
    let root = project_root(app)?;
    log::info!("sidecar root: {:?}", root);

    let mut cmd = Command::new(python_binary());
    cmd.arg("office.py")
        .arg("--api-only")
        .arg("--port")
        .arg("0")
        .current_dir(&root)
        .env("PYTHONUNBUFFERED", "1")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = cmd.spawn().context("spawn python sidecar")?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| anyhow!("no stdout from sidecar"))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| anyhow!("no stderr from sidecar"))?;

    // Drain stderr to log in background.
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            log::warn!("sidecar.err: {line}");
        }
    });

    // Read stdout until we see the JSON port line, then keep draining.
    let mut reader = BufReader::new(stdout).lines();
    let port = timeout(Duration::from_secs(15), async {
        loop {
            let line = reader.next_line().await?;
            let Some(line) = line else {
                return Err::<u16, anyhow::Error>(anyhow!("sidecar stdout closed before port"));
            };
            log::info!("sidecar.out: {line}");
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) {
                if let Some(p) = v.get("port").and_then(|x| x.as_u64()) {
                    return Ok(p as u16);
                }
            }
        }
    })
    .await
    .context("timeout waiting for sidecar port")??;

    // Continue draining stdout in background to prevent buffer back-pressure.
    tauri::async_runtime::spawn(async move {
        while let Ok(Some(line)) = reader.next_line().await {
            log::info!("sidecar.out: {line}");
        }
    });

    // Health probe.
    let probe_url = format!("http://127.0.0.1:{port}/api/agents");
    let probe_deadline = std::time::Instant::now() + Duration::from_secs(10);
    loop {
        if std::time::Instant::now() > probe_deadline {
            return Err(anyhow!("sidecar health probe timed out: {probe_url}"));
        }
        let ok = reqwest_get_ok(&probe_url).await.unwrap_or(false);
        if ok {
            break;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }

    Ok(SidecarHandle {
        port,
        child: Some(child),
    })
}

async fn reqwest_get_ok(url: &str) -> Result<bool> {
    // Avoid pulling reqwest as a dep — use a tiny TCP probe instead.
    let parsed = url.trim_start_matches("http://");
    let (host_port, _) = parsed.split_once('/').unwrap_or((parsed, ""));
    let mut stream = match tokio::net::TcpStream::connect(host_port).await {
        Ok(s) => s,
        Err(_) => return Ok(false),
    };
    use tokio::io::AsyncWriteExt;
    let req = format!(
        "GET /api/agents HTTP/1.0\r\nHost: {host_port}\r\nConnection: close\r\n\r\n"
    );
    if stream.write_all(req.as_bytes()).await.is_err() {
        return Ok(false);
    }
    let mut buf = [0u8; 16];
    use tokio::io::AsyncReadExt;
    let n = match timeout(Duration::from_millis(800), stream.read(&mut buf)).await {
        Ok(Ok(n)) => n,
        _ => return Ok(false),
    };
    let head = std::str::from_utf8(&buf[..n]).unwrap_or("");
    Ok(head.starts_with("HTTP/1.") && head.contains("200"))
}
