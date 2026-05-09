use anyhow::{anyhow, Context, Result};
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_shell::{process::{CommandChild, CommandEvent}, ShellExt};
use tokio::sync::oneshot;
use tokio::time::timeout;

pub struct SidecarHandle {
    pub port: u16,
    pub child: Option<CommandChild>,
}

impl SidecarHandle {
    pub fn shutdown(mut self) {
        if let Some(child) = self.child.take() {
            let _ = child.kill();
        }
    }
}

fn dev_project_root() -> Result<PathBuf> {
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
}

fn python_binary() -> String {
    std::env::var("AGENT_CTRL_PYTHON").unwrap_or_else(|_| "python3".to_string())
}

fn bundled_zipapp(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().resource_dir().context("resource dir")?.join("python/office.pyz"))
}

pub fn office_version_path(app: &AppHandle) -> Result<PathBuf> {
    let dev_root = dev_project_root()?;
    let office_py = dev_root.join("office.py");
    if office_py.exists() {
        return Ok(office_py);
    }

    let bundled = app.path().resource_dir().context("resource dir")?.join("python/office.pyz");
    if bundled.exists() {
        return Ok(bundled);
    }

    Err(anyhow!("could not locate office.py or office.pyz"))
}

pub async fn spawn_python_sidecar(app: &AppHandle) -> Result<SidecarHandle> {
    let bundled_root = app.path().resource_dir().context("resource dir")?;
    log::info!("sidecar bundled root: {:?}", bundled_root);

    let spawn_dev = || -> Result<_> {
        let dev_root = dev_project_root()?;
        log::info!("sidecar dev root: {:?}", dev_root);
        let command = app
            .shell()
            .command(python_binary())
            .arg("office.py")
            .arg("--api-only")
            .arg("--port")
            .arg("0")
            .current_dir(&dev_root)
            .env("PYTHONUNBUFFERED", "1");
        command.spawn().map_err(|e| anyhow!(e.to_string()))
    };

    // Release fallback without external sidecar binary:
    // run bundled python/office.pyz with system python.
    let spawn_bundled_python = || -> Result<_> {
        let command = app
            .shell()
            .command(python_binary())
            .arg(bundled_zipapp(app)?)
            .arg("--api-only")
            .arg("--port")
            .arg("0")
            .current_dir(&bundled_root)
            .env("PYTHONUNBUFFERED", "1");
        command.spawn().map_err(|e| anyhow!(e.to_string()))
    };

    let spawn_bundled = || -> Result<_> {
        let command = app
            .shell()
            .sidecar("runtime-python")
            .map_err(|e| anyhow!(e.to_string()))?
            .arg(bundled_zipapp(app)?)
            .arg("--api-only")
            .arg("--port")
            .arg("0")
            .current_dir(&bundled_root)
            .env("PYTHONUNBUFFERED", "1");
        command.spawn().map_err(|e| anyhow!(e.to_string()))
    };

    let (rx, child) = if cfg!(debug_assertions) {
        spawn_dev().context("spawn python sidecar")?
    } else {
        match spawn_bundled() {
            Ok(value) => value,
            Err(err) => {
                log::warn!("bundled sidecar unavailable, trying bundled office.pyz with system python: {err:?}");
                match spawn_bundled_python() {
                    Ok(value) => value,
                    Err(py_err) => {
                        log::warn!("bundled python zipapp launch failed, falling back to dev root: {py_err:?}");
                        spawn_dev().context("spawn python sidecar fallback")?
                    }
                }
            }
        }
    };
    let (port_tx, port_rx) = oneshot::channel::<u16>();

    tauri::async_runtime::spawn(async move {
        let mut rx = rx;
        let mut port_tx = Some(port_tx);
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) => {
                    let line = String::from_utf8_lossy(&line);
                    log::info!("sidecar.out: {line}");
                    if let Some(tx) = port_tx.take() {
                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) {
                            if let Some(port) = v.get("port").and_then(|x| x.as_u64()) {
                                let _ = tx.send(port as u16);
                            } else {
                                port_tx = Some(tx);
                            }
                        } else {
                            port_tx = Some(tx);
                        }
                    }
                }
                CommandEvent::Stderr(line) => {
                    let line = String::from_utf8_lossy(&line);
                    log::warn!("sidecar.err: {line}");
                }
                CommandEvent::Error(err) => {
                    log::error!("sidecar stream error: {err}");
                }
                CommandEvent::Terminated(payload) => {
                    log::info!("sidecar terminated: {:?}", payload);
                }
                _ => {}
            }
        }
    });

    let port = timeout(Duration::from_secs(15), port_rx)
        .await
        .context("timeout waiting for sidecar port")?
        .context("sidecar stdout closed before port")?;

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
