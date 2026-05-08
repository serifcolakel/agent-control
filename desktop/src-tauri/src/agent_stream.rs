use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use serde_json::{json, Value};
use tauri::{ipc::Channel, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

use crate::AppState;

const BACKOFF_MS: [u64; 5] = [500, 1_000, 2_000, 4_000, 8_000];

fn snapshot_message(items: Value) -> Value {
    json!({
        "kind": "snapshot",
        "items": items,
    })
}

fn status_message(connection: &str, error: Option<String>) -> Value {
    match error {
        Some(error) => json!({
            "kind": "status",
            "connection": connection,
            "error": error,
        }),
        None => json!({
            "kind": "status",
            "connection": connection,
        }),
    }
}

#[tauri::command]
pub fn stream_agent_states(
    channel: Channel<Value>,
    state: State<'_, AppState>,
) -> std::result::Result<(), String> {
    let port = {
        let guard = state.sidecar.lock().map_err(|e| e.to_string())?;
        guard
            .as_ref()
            .map(|handle| handle.port)
            .ok_or_else(|| "sidecar not started".to_string())?
    };

    tauri::async_runtime::spawn(async move {
        let mut backoff_index = 0usize;

        loop {
            if channel.send(status_message("connecting", None)).is_err() {
                break;
            }

            match read_agent_states_snapshot(port, &channel).await {
                Ok(()) => {
                    backoff_index = 0;
                }
                Err(err) => {
                    let message = err.to_string();
                    if channel.send(status_message("disconnected", Some(message))).is_err() {
                        break;
                    }
                    let delay = BACKOFF_MS[backoff_index.min(BACKOFF_MS.len() - 1)];
                    backoff_index = backoff_index.saturating_add(1);
                    tokio::time::sleep(Duration::from_millis(delay)).await;
                    continue;
                }
            }

            let delay = BACKOFF_MS[backoff_index.min(BACKOFF_MS.len() - 1)];
            backoff_index = backoff_index.saturating_add(1);
            tokio::time::sleep(Duration::from_millis(delay)).await;
        }
    });

    Ok(())
}

async fn read_agent_states_snapshot(port: u16, channel: &Channel<Value>) -> Result<()> {
    let addr = format!("127.0.0.1:{port}");
    let stream = tokio::net::TcpStream::connect(&addr)
        .await
        .with_context(|| format!("connect to sidecar stream at {addr}"))?;

    let mut stream = BufReader::new(stream);
    let request = format!(
        "GET /api/stream HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAccept: text/event-stream\r\nConnection: keep-alive\r\n\r\n"
    );
    stream
        .get_mut()
        .write_all(request.as_bytes())
        .await
        .context("write stream request")?;

    let mut line = String::new();
    loop {
        line.clear();
        let bytes_read = stream.read_line(&mut line).await.context("read stream header")?;
        if bytes_read == 0 {
            return Err(anyhow!("stream closed before headers"));
        }
        if line == "\n" || line == "\r\n" {
            break;
        }
    }

    if channel.send(status_message("connected", None)).is_err() {
        return Err(anyhow!("stream channel closed"));
    }

    let mut payload = String::new();
    loop {
        line.clear();
        let bytes_read = stream.read_line(&mut line).await.context("read stream event")?;
        if bytes_read == 0 {
            return Err(anyhow!("stream closed"));
        }

        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            if !payload.is_empty() {
                forward_snapshot(&payload, channel)?;
                payload.clear();
            }
            continue;
        }

        if let Some(data) = trimmed.strip_prefix("data:") {
            if !payload.is_empty() {
                payload.push('\n');
            }
            payload.push_str(data.trim_start());
        }
    }
}

fn forward_snapshot(payload: &str, channel: &Channel<Value>) -> Result<()> {
    let items: Value = serde_json::from_str(payload).context("parse SSE payload")?;
    channel
        .send(snapshot_message(items))
        .map_err(|err| anyhow!(err.to_string()))
}
