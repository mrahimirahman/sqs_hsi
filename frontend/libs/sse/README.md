# @hqs/sse

Server-Sent Events client with reconnect and a polling fallback.

- `SseClient.eventSource(url, { eventTypes })`: browser `EventSource` for URLs without custom headers (patient tracker).
- `SseClient.fetchStream(url, { headers })`: `fetch`-based `text/event-stream` reader that supports headers (`X-Device-Key`, `Authorization`),
  parses id/event/data lines and reconnects with backoff sending `Last-Event-ID`.
- `pollWhileDown(connection.state$, snapshot, { intervalMs })`: calls a snapshot function every N seconds while the connection state is `polling`.
- Each connection exposes `events$` (`{id?, type, data}`), a `state` signal (`connecting | live | polling | closed`), `lastError`, `lastEventId` and `close()`.
