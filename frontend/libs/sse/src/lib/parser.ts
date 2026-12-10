import { SseEvent } from './types';

/**
 * Incremental `text/event-stream` parser (WHATWG EventSource algorithm): `id:`, `event:`, `data:`
 * and `retry:` lines, `:` comments, events delimited by a blank line. Feed decoded chunks with
 * `push()`; each call returns the events completed by that chunk.
 */
export class SseParser {
  private buffer = '';
  private dataLines: string[] = [];
  private type = 'message';
  private id: string | undefined;

  /** Last `retry:` value in milliseconds, if the server sent one. */
  retryMs: number | undefined;

  push(chunk: string): SseEvent[] {
    this.buffer += chunk;
    const events: SseEvent[] = [];
    let newline: number;
    while ((newline = this.buffer.search(/\r\n|\r|\n/)) !== -1) {
      const line = this.buffer.slice(0, newline);
      const skip = this.buffer.startsWith('\r\n', newline) ? 2 : 1;
      this.buffer = this.buffer.slice(newline + skip);
      const event = this.line(line);
      if (event) events.push(event);
    }
    return events;
  }

  /** Flush a trailing event that was not terminated by a blank line (end of stream). */
  end(): SseEvent[] {
    const events = this.push('\n\n');
    this.buffer = '';
    return events;
  }

  private line(line: string): SseEvent | undefined {
    if (line === '') return this.dispatch();
    if (line.startsWith(':')) return undefined;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    switch (field) {
      case 'event':
        this.type = value || 'message';
        break;
      case 'data':
        this.dataLines.push(value);
        break;
      case 'id':
        if (!value.includes('\0')) this.id = value;
        break;
      case 'retry': {
        const ms = Number(value);
        if (Number.isInteger(ms) && ms >= 0) this.retryMs = ms;
        break;
      }
      default:
        break;
    }
    return undefined;
  }

  private dispatch(): SseEvent | undefined {
    const type = this.type;
    this.type = 'message';
    if (this.dataLines.length === 0) return undefined;
    const raw = this.dataLines.join('\n');
    this.dataLines = [];
    return { id: this.id, type, data: parseData(raw) };
  }
}

/** JSON when it parses, otherwise the raw string. */
export function parseData(raw: string): unknown {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('"') ||
    trimmed === 'null' ||
    trimmed === 'true' ||
    trimmed === 'false' ||
    /^-?\d/.test(trimmed)
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
}

/** Parse a complete text/event-stream body in one go. */
export function parseEventStream(text: string): SseEvent[] {
  const parser = new SseParser();
  return [...parser.push(text), ...parser.end()];
}
