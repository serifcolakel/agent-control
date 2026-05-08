# Task-01: RxJS SSE Stream → Zustand Pipeline

## Amaç

office.py'nin `/api/stream` SSE endpoint'ini Tauri tarafında native olarak implement etmek ve agent durumlarını RxJS stream üzerinden Zustand store'a pipe etmek.

## Kapsam

- Rust tarafında `Channel<AgentState>` ile SSE streaming command
- Frontend'de RxJS `fromEvent`-style SSE client
- SSE verisini parse edip Zustand agents store'a `internal_setItems` ile aktarım
- Connection drop handling ve reconnect logic

## Referans

- `office.py:729-744` (SSE handler)
- `desktop/src/api/client.ts` (API client)
- `desktop/src/stores/agents.store.ts` (Zustand store)
- `tauri-v2` skill (channels, IPC)

## Yapılacaklar

- [x] Rust `stream_agent_states` command → `Channel<serde_json::Value>`
- [x] `desktop/src/streams/agent-sse.ts` RxJS observable
- [x] SSE → Zustand bridge hook: `useAgentStream()`
- [x] Error state ve reconnect handling
- [x] TanStack Query integration (invalidates on SSE update)

## Kabul Kriterleri

- Agent durumu 2 sn aralıklarla UI'da güncellenir
- Bağlantı koptuğunda otomatik reconnect dener
- office.py iframe yerine native React bileşenleri durumu render eder

## Önerilen Skilller

`tauri-v2`, `rxjs-like-a-pro`, `zustand`, `tanstack-query-best-practices`
