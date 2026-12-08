import type { TranslationItem } from '../types';

/**
 * Reads an SSE (text/event-stream) fetch Response and invokes `onData` for each `data:` payload
 * (skipping `[DONE]` sentinels and comment lines). Handles arbitrary chunk & UTF-8 boundaries.
 */
export async function readSseEvents(
  response: Response,
  onData: (payload: string) => void,
): Promise<void> {
  if (!response.body) return;

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let lineBuffer = '';
  let dataLines: string[] = [];

  const flushEvent = () => {
    if (dataLines.length === 0) return;
    const payload = dataLines.join('\n').trim();
    dataLines = [];
    if (!payload || payload === '[DONE]') return;
    onData(payload);
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuffer += decoder.decode(value, { stream: true });

      let nlIndex: number;
      while ((nlIndex = lineBuffer.indexOf('\n')) !== -1) {
        const line = lineBuffer.slice(0, nlIndex).replace(/\r$/, '');
        lineBuffer = lineBuffer.slice(nlIndex + 1);

        if (line === '') {
          flushEvent();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
    }

    const tail = decoder.decode();
    if (tail) lineBuffer += tail;
    if (lineBuffer.trim().startsWith('data:')) {
      dataLines.push(lineBuffer.trim().slice(5).trimStart());
    }
    flushEvent();
  } finally {
    reader.releaseLock();
  }
}

/**
 * Incrementally extracts completed `{"id":"...","text":"..."}` objects from a streamed
 * `{"translations":[...]}` JSON response the instant each object closes, enabling
 * paragraph-by-paragraph live rendering (~0.8-1.5s first paint) at $0 extra token cost.
 */
export class IncrementalTranslationStreamParser {
  private readonly expectedIds: Set<string>;
  private readonly onItem: (id: string, translatedText: string) => void;
  private readonly emittedIds = new Set<string>();

  private buffer = '';
  private scanPos = 0;
  private arrayOpened = false;
  private arrayClosed = false;

  constructor(
    expectedItems: TranslationItem[],
    onItem: (id: string, translatedText: string) => void,
  ) {
    this.expectedIds = new Set(expectedItems.map((i) => i.id));
    this.onItem = onItem;
  }

  push(delta: string): void {
    if (!delta) return;
    this.buffer += delta;
    if (this.arrayClosed) return;

    if (!this.arrayOpened) {
      const match = /"translations"\s*:\s*\[/.exec(this.buffer);
      if (!match) return;
      this.arrayOpened = true;
      this.scanPos = match.index + match[0].length;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    let objStart = -1;

    for (let i = this.scanPos; i < this.buffer.length; i++) {
      const ch = this.buffer[i];

      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        if (depth === 0) {
          objStart = i;
        }
        depth += 1;
      } else if (ch === '}') {
        if (depth > 0) {
          depth -= 1;
          if (depth === 0 && objStart !== -1) {
            const rawObj = this.buffer.slice(objStart, i + 1);
            this.scanPos = i + 1;
            objStart = -1;
            this.tryEmitObject(rawObj);
          }
        }
      } else if (ch === ']' && depth === 0) {
        this.arrayClosed = true;
        this.scanPos = i + 1;
        break;
      }
    }
  }

  private tryEmitObject(rawObj: string): void {
    try {
      const parsed = JSON.parse(rawObj) as { id?: unknown; text?: unknown };
      const id =
        typeof parsed.id === 'string'
          ? parsed.id
          : typeof parsed.id === 'number'
            ? String(parsed.id)
            : null;
      if (
        id !== null &&
        typeof parsed.text === 'string' &&
        this.expectedIds.has(id) &&
        !this.emittedIds.has(id)
      ) {
        this.emittedIds.add(id);
        this.onItem(id, parsed.text);
      }
    } catch {
      // Ignore malformed fragment; authoritative full parse runs at stream end
    }
  }

  getFullText(): string {
    return this.buffer;
  }
}
