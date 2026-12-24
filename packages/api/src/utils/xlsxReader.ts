// The worker `parseXlsx` runs: Node loads this file by URL, so it imports no file of ours.
import { parentPort, workerData } from "node:worker_threads";

import { strFromU8, strToU8, Unzip, UnzipInflate, type Unzipped, zipSync } from "fflate";
import readXlsxFile from "read-excel-file/node";
import { Parser } from "saxen";

import type { XlsxSheet } from "./xlsx";

/** The workbook's visible sheets that hold any value; throws when it cannot be read. */
async function readWorkbook(bytes: Uint8Array): Promise<XlsxSheet[]> {
  const entries = unpackBounded(bytes);
  const workbook = entries["xl/workbook.xml"];
  if (workbook === undefined) {
    throw new Error("Not a workbook");
  }
  const hidden = hiddenSheetPositions(strFromU8(workbook));
  keepNumberFormats(entries);
  // Repacked, so the reader's buffers follow the verified sizes, not the declared ones.
  const repacked = zipSync(entries, { level: 0 });
  const sheets = await readXlsxFile(
    Buffer.from(repacked.buffer, repacked.byteOffset, repacked.length),
  );
  return (
    sheets
      .filter((_, position) => !hidden.has(position))
      // A chart sheet has no cells.
      .map(({ sheet, data }) => ({ name: sheet, rows: readRows(data ?? []) }))
      .filter(({ rows }) => rows.length > 0)
  );
}

/** A few megabytes of ZIP can declare or expand to gigabytes, outside the worker's heap limit. */
const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;
/** Deflate expands at most about 1,000 times, so one step adds at most about 16 MB. */
const CHUNK_BYTES = 16 * 1024;

/** Every entry, unpacked; throws once the declared or unpacked total passes the limit. */
function unpackBounded(bytes: Uint8Array): Unzipped {
  const entries: Unzipped = {};
  let declaredBytes = 0;
  let unpackedBytes = 0;
  const unzip = new Unzip((file) => {
    declaredBytes += file.originalSize ?? 0;
    if (declaredBytes > MAX_UNPACKED_BYTES) {
      throw new Error("Workbook declares too much content");
    }
    const chunks: Uint8Array[] = [];
    file.ondata = (error, chunk, final) => {
      if (error) {
        throw error;
      }
      unpackedBytes += chunk.length;
      if (unpackedBytes > MAX_UNPACKED_BYTES) {
        throw new Error("Workbook unpacks too large");
      }
      chunks.push(chunk);
      if (final) {
        entries[file.name] = concat(chunks);
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    unzip.push(bytes.subarray(offset, offset + CHUNK_BYTES), offset + CHUNK_BYTES >= bytes.length);
  }
  return entries;
}

function concat(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
}

/**
 * Rewrites each number its sheet shows with a currency or leading zeros, such as `€1000` or `00071`,
 * as that text: the reader drops number formats, so both would read as another value.
 */
function keepNumberFormats(entries: Unzipped): void {
  const styles = entries["xl/styles.xml"];
  const formats = styles ? cellFormats(strFromU8(styles)) : [];
  // Most workbooks have no such format, so their sheets stay as they are.
  if (!formats.some((format) => shownNumber(1, format) !== "1")) return;
  for (const [path, sheet] of Object.entries(entries)) {
    if (!path.startsWith("xl/worksheets/") || !path.endsWith(".xml")) continue;
    entries[path] = strToU8(
      strFromU8(sheet).replace(CELL, (cell, tag: string, attributes: string, content: string) => {
        const format = formats[Number(/\ss=["'](\d+)["']/.exec(attributes)?.[1])];
        const [saved, open, number] = SAVED_NUMBER.exec(content) ?? [];
        // A cell of another type holds text, a flag, an error or a position in the shared texts.
        if (!format || !saved || /\st=["'](?!n["'])/.test(attributes)) return cell;
        const shown = shownNumber(Number(number), format);
        // A date or another number stays one, for the reader to read.
        if (shown === plainNumber(Number(number))) return cell;
        const text = content.replace(saved, () => `${open}${shown}`);
        return `<${tag}${attributes.replace(/\st=["']n["']/, "")} t="str">${text}</${tag}>`;
      }),
    );
  }
}

/** A sheet's cell with content: its tag, attributes, and content up to its end or another cell. */
const CELL = /<((?:\w+:)?c)(\s[^<>]*[^<>/])>((?:(?!<\/?(?:\w+:)?c[\s>]).)*)<\/\1>/gs;

const SAVED_NUMBER = /(<(?:\w+:)?v>)(-?[\d.]+(?:E[+-]?\d+)?)/i;

/** A number with its format's currency or leading zeros; without them, as `plainNumber` writes it. */
function shownNumber(value: number, format: string): string {
  const [shape = ""] = format.split(";");
  const plain = plainNumber(value);
  const currency = /[0#]/.test(shape) ? currencyIn(shape) : undefined;
  // A sum that should be 0 may save as -2.5e-17, which is no amount to put a currency on.
  if (currency && !plain.includes("e")) return currency + plain;
  const padded = /^0+$/.test(shape) && Number.isInteger(value) && value >= 0;
  return padded ? String(value).padStart(shape.length, "0") : plain;
}

/**
 * The currency symbol or code a number format shows: `€` in `[$€-2]`, `US$`, or `EUR` in `"EUR"`.
 * shortcut: letters such as `kr` or `Fr.` name no single currency, so such an amount stays a plain
 * number; map their locale to a currency when a company imports them.
 */
function currencyIn(shape: string): string | undefined {
  // `[$€-2]` marks a currency with a dollar sign of its own, and `-2` is its locale.
  const text = shape
    .replace(/\[\$([^\]-]*)[^\]]*\]/g, '"$1"')
    // `_€` leaves a gap as wide as the sign and `* ` fills with one; `\€` shows it.
    .replace(/\\(.)|[_*]./gu, "$1")
    .replace("￥", "¥");
  const codes = text.match(/\b[A-Z]{3}\b/g) ?? [];
  return /\p{L}*\p{Sc}/u.exec(text)?.[0] ?? codes.find((code) => CURRENCY_CODES.has(code));
}

const CURRENCY_CODES = new Set(Intl.supportedValuesOf("currency"));

/** A calculated decimal without its rounding noise: a spreadsheet keeps 15 digits. */
function plainNumber(value: number): string {
  return String(Number.isInteger(value) ? value : Number(value.toPrecision(15)));
}

/** The number format of each cell style, in the order cells name them; empty without its own. */
function cellFormats(styles: string): string[] {
  const codes = new Map<string, string>();
  const formats: string[] = [];
  let inCellStyles = false;
  const parser = new Parser();
  parser.on("error", (error) => {
    throw error;
  });
  parser.on("openTag", (name, attributes, decodeEntities) => {
    const tag = withoutPrefix(name);
    if (tag === "cellXfs") inCellStyles = true;
    if (tag === "numFmt") {
      const { numFmtId, formatCode } = attributes();
      // Spreadsheets allow 255 characters; a longer one only costs time to read.
      codes.set(numFmtId ?? "", decodeEntities(formatCode ?? "").slice(0, 255));
    }
    if (tag === "xf" && inCellStyles) formats.push(codes.get(attributes().numFmtId ?? "") ?? "");
  });
  parser.parse(styles);
  return formats;
}

/**
 * Positions, in workbook order, of the sheets marked hidden or very hidden. Read with the
 * XML parser the reader is built on, prefixes dropped and entities decoded as it does, so
 * both see the same sheets.
 */
function hiddenSheetPositions(workbook: string): Set<number> {
  const hidden = new Set<number>();
  let position = 0;
  const parser = new Parser();
  parser.on("error", (error) => {
    throw error;
  });
  parser.on("openTag", (name, attributes, decodeEntities) => {
    if (withoutPrefix(name) !== "sheet") {
      return;
    }
    const attribute = (wanted: string) => {
      const found = Object.entries(attributes()).find(([key]) => withoutPrefix(key) === wanted);
      return found && decodeEntities(found[1]);
    };
    // The reader leaves out a sheet without a name, so it takes no position.
    if (!attribute("name")) {
      return;
    }
    if (HIDDEN_STATES.has(attribute("state") ?? "")) {
      hidden.add(position);
    }
    position += 1;
  });
  parser.parse(workbook);
  return hidden;
}

const HIDDEN_STATES = new Set(["hidden", "veryHidden"]);

function withoutPrefix(name: string): string {
  return name.slice(name.indexOf(":") + 1);
}

function readRows(data: readonly (readonly unknown[])[]): string[][] {
  return data.map((row) => row.map(readCell)).filter((row) => row.some((cell) => cell !== ""));
}

/** As a spreadsheet application's CSV export would write it, but dates in ISO form. */
function readCell(value: unknown): string {
  if (value instanceof Date) {
    // Throws for a date out of range, which makes the workbook unreadable.
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "boolean") {
    return value ? "TRUE" : "FALSE";
  }
  if (typeof value === "number") {
    return plainNumber(value);
  }
  return typeof value === "string" ? value.trim() : "";
}

// Last, so the constants above are set when the worker starts reading.
parentPort?.postMessage(await readWorkbook(workerData as Uint8Array));
