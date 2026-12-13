import type { Readable } from "node:stream";

import {
  type AppMenuWarning,
  itemsThatFit,
  LOG_LEVELS,
  type LogEntry,
  type LogLevelLabel,
  type LogPage,
  type LogQuery,
  MAX_LOG_LINE_BYTES,
  sandboxLogModule,
  utf8Prefix,
} from "../domain";

/** One child's lines in its runner's memory; a noisy child evicts its oldest lines, never more. */
export interface LogBuffer {
  /** Adds the complete lines in `chunk`, joining a line split across chunks of one stream. */
  write(stream: LogEntry["stream"], chunk: Buffer): void;
  /** Appends a bounded audit entry from the runner. */
  appendRunner(text: string): void;
  /** Appends a checked warning reported by the child. */
  appendMenuWarning(warning: AppMenuWarning): void;
  /** The newest entries matching `query`, oldest first, in a page that fits the wire. */
  read(query: LogQuery): LogPage;
  /** The entries so far, oldest first, each with the module its line names. */
  snapshot(): LogBufferSnapshot;
  /** Ends the buffer: a line its stream left without a newline becomes an entry. */
  finish(): void;
}

/** One buffer's entries at an instant, and how many it had already evicted. */
export interface LogBufferSnapshot {
  entries: readonly { entry: LogEntry; moduleId: string | null }[];
  evicted: number;
}

/** The buffer's memory bound, so a noisy child cannot grow the runner without limit. */
const MAX_LOG_BUFFER_BYTES = 16 * 1024 * 1024;
/** Charged per entry beside its text, so many tiny lines also reach the memory bound. */
const LOG_ENTRY_OVERHEAD_BYTES = 128;
/** The entry bound, which tiny lines reach before the byte bound. */
export const MAX_LOG_ENTRIES = 50_000;

const NEWLINE = 0x0a;

export function createLogBuffer(
  clock: () => Date = () => new Date(),
  initial?: LogBufferSnapshot,
): LogBuffer {
  const entries = entryQueue();
  const partials = { stdout: newPartial(), stderr: newPartial() };
  let nextSeq = (initial?.entries.at(-1)?.entry.seq ?? 0) + 1;
  let bytes = 0;
  let evicted = initial?.evicted ?? 0;

  const keep = (buffered: BufferedLog) => {
    entries.push(buffered);
    bytes += chargeOf(buffered);
    while (entries.size() > MAX_LOG_ENTRIES || bytes > MAX_LOG_BUFFER_BYTES) {
      bytes -= chargeOf(entries.shift());
      evicted++;
    }
  };
  initial?.entries.forEach(keep);

  const add = (stream: LogEntry["stream"], line: string, truncated: boolean, source?: "runner") => {
    const text = line.endsWith("\r") ? line.slice(0, -1) : line;
    if (text === "") return;
    const { level, moduleId } = source
      ? { level: "info" as const, moduleId: null }
      : metadataOf(text);
    const entry = {
      seq: nextSeq++,
      at: clock().toISOString(),
      stream,
      level,
      text,
      truncated,
      ...(source ? { source } : {}),
    };
    keep({ entry, moduleId });
  };

  return {
    appendMenuWarning(warning) {
      add(
        "stdout",
        JSON.stringify({
          level: LOG_LEVELS.warn,
          event: "sandbox_app_menu_warning",
          reportedBy: "child",
          ...warning,
        }),
        false,
      );
    },
    appendRunner(text) {
      const bounded = utf8Prefix(text, MAX_LOG_LINE_BYTES);
      add("stdout", bounded, bounded !== text, "runner");
    },
    write(stream, chunk) {
      const partial = partials[stream];
      let start = 0;
      for (let end = chunk.indexOf(NEWLINE); end !== -1; end = chunk.indexOf(NEWLINE, start)) {
        partial.append(chunk.subarray(start, end));
        const { line, truncated } = partial.take();
        add(stream, line, truncated);
        start = end + 1;
      }
      partial.append(chunk.subarray(start));
    },

    read(query) {
      return pageOf(matchingNewestFirst(entries.newest(), query), evicted, query.limit);
    },

    snapshot() {
      return { entries: [...entries.oldest()], evicted };
    },

    finish() {
      const stdout = partials.stdout.take();
      add("stdout", stdout.line, stdout.truncated);
      const stderr = partials.stderr.take();
      add("stderr", stderr.line, stderr.truncated);
    },
  };
}

/** The newest entries of `snapshot` matching `query`, oldest first, in a page that fits the wire. */
export function readLogPage(snapshot: LogBufferSnapshot, query: LogQuery): LogPage {
  return pageOf(
    matchingNewestFirst(reversed(snapshot.entries), query),
    snapshot.evicted,
    query.limit,
  );
}

/** Buffers a child's stdout and stderr, from its first byte, in the run's one buffer. */
export function bufferChildOutput(
  logs: LogBuffer,
  { stdout, stderr }: { stdout: Readable; stderr: Readable },
): void {
  stdout.on("data", (chunk: Buffer) => logs.write("stdout", chunk));
  stderr.on("data", (chunk: Buffer) => logs.write("stderr", chunk));
}

/** The entries matching `query`, newest first, up to one past its limit. */
function* matchingNewestFirst(
  entries: Iterable<LogBufferSnapshot["entries"][number]>,
  { minLevel, since, before, limit, module }: LogQuery,
): Generator<LogBufferSnapshot["entries"][number]> {
  const sinceIso = since?.toISOString();
  let matched = 0;
  for (const buffered of entries) {
    const { entry, moduleId } = buffered;
    if (before !== null && entry.seq >= before) continue;
    if (sinceIso !== undefined && entry.at < sinceIso) continue;
    if (module !== undefined && moduleId !== module) continue;
    if (!atLeast(entry.level, minLevel)) continue;
    yield buffered;
    if (++matched > limit) return;
  }
}

/** `newest`, given newest first, cut to the requested and wire bounds, oldest first with its cursor. */
function pageOf(
  newest: Iterable<LogBufferSnapshot["entries"][number]>,
  evicted: number,
  limit: number,
): LogPage {
  const kept: LogEntry[] = [];
  for (const { entry } of newest) {
    kept.push(entry);
    if (kept.length > limit) break;
  }
  const page = kept.slice(
    0,
    itemsThatFit(kept.slice(0, limit), { entries: [], evicted, nextBefore: null }),
  );
  const oldestSent = page.at(-1);
  return {
    entries: page.reverse(),
    evicted,
    nextBefore: oldestSent && page.length < kept.length ? oldestSent.seq : null,
  };
}

function* reversed<T>(items: readonly T[]): Generator<T> {
  for (let index = items.length - 1; index >= 0; index--) yield items[index]!;
}

/** A stream's unfinished line: its first `MAX_LOG_LINE_BYTES`, and whether more were dropped. */
function newPartial() {
  let kept: Buffer[] = [];
  let size = 0;
  let truncated = false;
  return {
    append(bytes: Buffer) {
      const room = MAX_LOG_LINE_BYTES + 1 - size;
      // One byte past the bound shows the line was longer; `take` cuts it off.
      if (bytes.length > room) truncated = true;
      if (room <= 0) return;
      const taken = bytes.subarray(0, room);
      kept.push(Buffer.from(taken));
      size += taken.length;
    },
    take(): { line: string; truncated: boolean } {
      // Invalid bytes decode to U+FFFD, three bytes each, so the bound applies after decoding.
      const whole = Buffer.concat(kept).toString("utf8");
      const line = utf8Prefix(whole, MAX_LOG_LINE_BYTES);
      const cut = truncated || line.length < whole.length;
      kept = [];
      size = 0;
      truncated = false;
      return { line, truncated: cut };
    },
  };
}

/**
 * The entries in arrival order, in a ring of `MAX_LOG_ENTRIES` slots: evicting the oldest is O(1),
 * where `Array.shift` copies every kept entry once the buffer is full.
 */
interface BufferedLog {
  entry: LogEntry;
  moduleId: string | null;
}

function entryQueue() {
  const slots = new Array<BufferedLog | undefined>(MAX_LOG_ENTRIES + 1);
  let head = 0;
  let count = 0;
  return {
    size: () => count,
    push(entry: BufferedLog) {
      slots[(head + count) % slots.length] = entry;
      count++;
    },
    shift(): BufferedLog {
      const oldest = slots[head]!;
      slots[head] = undefined;
      head = (head + 1) % slots.length;
      count--;
      return oldest;
    },
    *oldest(): IterableIterator<BufferedLog> {
      for (let i = 0; i < count; i++) yield slots[(head + i) % slots.length]!;
    },
    *newest(): IterableIterator<BufferedLog> {
      for (let i = count - 1; i >= 0; i--) yield slots[(head + i) % slots.length]!;
    },
  };
}

function chargeOf({ entry, moduleId }: BufferedLog): number {
  return (
    Buffer.byteLength(entry.text) + Buffer.byteLength(moduleId ?? "") + LOG_ENTRY_OVERHEAD_BYTES
  );
}

const LABELS_BY_NUMBER = new Map<number, LogLevelLabel>(
  Object.entries(LOG_LEVELS).map(([label, number]) => [number, label as LogLevelLabel]),
);

/**
 * Pino's label when the line is a JSON object with a known numeric level. A line cut at the bound
 * is no longer JSON, so Pino's leading `{"level":<n>` still names its level.
 */
function metadataOf(text: string): { level: LogLevelLabel | null; moduleId: string | null } {
  if (!text.trimStart().startsWith("{")) return { level: null, moduleId: null };
  try {
    const { level, moduleId } = JSON.parse(text) as { level?: unknown; moduleId?: unknown };
    const module = typeof moduleId === "string" ? sandboxLogModule.safeParse(moduleId) : null;
    return {
      level:
        text.startsWith("{") && typeof level === "number"
          ? (LABELS_BY_NUMBER.get(level) ?? null)
          : null,
      moduleId: module?.success ? module.data : null,
    };
  } catch {
    const leading = PINO_LEVEL_PREFIX.exec(text);
    return {
      level: leading ? (LABELS_BY_NUMBER.get(Number(leading[1])) ?? null) : null,
      moduleId: null,
    };
  }
}

const PINO_LEVEL_PREFIX = /^\{"level":(\d+)[,}]/;

/** An entry without a level always matches; otherwise its level is `minLevel` or above. */
function atLeast(level: LogLevelLabel | null, minLevel: LogLevelLabel | null): boolean {
  return level === null || minLevel === null || LOG_LEVELS[level] >= LOG_LEVELS[minLevel];
}
