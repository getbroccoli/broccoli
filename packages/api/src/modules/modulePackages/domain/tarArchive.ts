import {
  MANIFEST_PATH,
  MAX_ENTRIES,
  MAX_PATH_BYTES,
  MAX_PATH_DEPTH,
  PACKAGE_ROOTS,
} from "./modulePackage";

/** One header as stored: its name field, one-character type flag and data size. */
export interface TarHeader {
  path: string;
  type: string;
  size: number;
}

/** One accepted entry: a regular file with its bytes, or a directory without its trailing `/`. */
export interface TarEntry {
  path: string;
  type: "file" | "directory";
  content: Buffer;
}

/**
 * The entries of a tar archive exactly as `package.sh` writes it with GNU tar: GNU headers,
 * regular files and directories under the package roots, and an unambiguous ending.
 */
export function readTarArchive(tar: Buffer): TarEntry[] {
  if (tar.length % BLOCK_BYTES !== 0) {
    throw new Error("The archive is not a whole number of 512-byte blocks.");
  }
  const { entries, end } = readEntries(tar);
  checkEnding(tar, end);
  checkTarEntries(entries.map(({ header }) => header));
  return entries.map(({ header, content }) => ({
    path: entryPath(header),
    type: header.type === FILE ? "file" : "directory",
    content: header.type === FILE ? content : Buffer.alloc(0),
  }));
}

/** One 512-byte header block; refuses any other magic than GNU tar's, a wrong checksum and a size that is not octal. */
export function readTarHeader(block: Buffer): TarHeader {
  if (!block.subarray(MAGIC_OFFSET, MAGIC_OFFSET + GNU_MAGIC.length).equals(GNU_MAGIC)) {
    throw new Error("A header has another magic than GNU tar's.");
  }
  if (readOctal(block.subarray(CHECKSUM_OFFSET, CHECKSUM_END)) !== checksumOf(block)) {
    throw new Error("A header's checksum does not match.");
  }
  const size = readOctal(block.subarray(SIZE_OFFSET, SIZE_OFFSET + SIZE_BYTES));
  if (size === null) throw new Error("A header's size is not octal.");
  const name = block.subarray(0, NAME_BYTES);
  const nameEnd = name.indexOf(0);
  return {
    path: name.subarray(0, nameEnd === -1 ? NAME_BYTES : nameEnd).toString("latin1"),
    type: String.fromCharCode(block[TYPE_OFFSET]!),
    size,
  };
}

/**
 * Refuses more than `MAX_ENTRIES` entries, any type but a regular file or a directory, a directory
 * with data, a path outside the package roots, and paths that are ambiguous together.
 */
export function checkTarEntries(headers: readonly TarHeader[]): void {
  if (headers.length > MAX_ENTRIES) {
    throw new Error(`The archive has more than ${MAX_ENTRIES} entries.`);
  }
  for (const header of headers) checkEntry(header);
  const paths = headers.map(entryPath);
  if (new Set(paths).size !== paths.length) throw new Error("Two entries have one path.");
  const files = new Set(headers.filter(({ type }) => type === FILE).map(entryPath));
  if (paths.some((path) => parentsOf(path).some((parent) => files.has(parent)))) {
    throw new Error("A file is also the parent of another entry.");
  }
}

const BLOCK_BYTES = 512;
const NAME_BYTES = 100;
const SIZE_OFFSET = 124;
const SIZE_BYTES = 12;
const CHECKSUM_OFFSET = 148;
const CHECKSUM_END = 156;
const TYPE_OFFSET = 156;
const MAGIC_OFFSET = 257;
const SPACE = 0x20;
/** GNU tar's default format, which `package.sh` writes: `ustar`, two spaces and a NUL. */
const GNU_MAGIC = Buffer.from("ustar  \0", "latin1");
const FILE = "0";
const DIRECTORY = "5";
/** The characters a path segment may hold; a first character other than `.` refuses `.`, `..` and hidden names. */
const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
/** Octal digits, then the NULs or spaces GNU tar ends a numeric field with. */
const OCTAL_FIELD = /^([0-7]+)[\0 ]+$/;

/** The headers and their data up to the first zero block, and where that block starts. */
function readEntries(tar: Buffer) {
  const entries: { header: TarHeader; content: Buffer }[] = [];
  let offset = 0;
  while (offset < tar.length && !isZero(tar.subarray(offset, offset + BLOCK_BYTES))) {
    const header = readTarHeader(tar.subarray(offset, offset + BLOCK_BYTES));
    const start = offset + BLOCK_BYTES;
    if (start + header.size > tar.length) throw new Error("An entry's data is cut short.");
    entries.push({ header, content: tar.subarray(start, start + header.size) });
    offset = start + Math.ceil(header.size / BLOCK_BYTES) * BLOCK_BYTES;
  }
  return { entries, end: offset };
}

/** Two zero blocks end the entries, and only zeros, tar's record padding, may follow them. */
function checkEnding(tar: Buffer, end: number): void {
  if (end + 2 * BLOCK_BYTES > tar.length) throw new Error("The archive has no end marker.");
  if (!isZero(tar.subarray(end + BLOCK_BYTES, end + 2 * BLOCK_BYTES))) {
    throw new Error("A single zero block is followed by more data.");
  }
  if (!isZero(tar.subarray(end + 2 * BLOCK_BYTES))) {
    throw new Error("Data follows the archive's end marker.");
  }
}

function checkEntry(header: TarHeader): void {
  if (header.type !== FILE && header.type !== DIRECTORY) {
    throw new Error("An entry is neither a regular file nor a directory.");
  }
  if (header.type === DIRECTORY && header.size !== 0) {
    throw new Error("A directory entry holds data.");
  }
  if (!isAllowedPath(entryPath(header), header.type)) {
    throw new Error("An entry's path is not allowed.");
  }
}

function isAllowedPath(path: string, type: string): boolean {
  const segments = path.split("/");
  return (
    Buffer.byteLength(path) <= MAX_PATH_BYTES &&
    segments.length <= MAX_PATH_DEPTH &&
    segments.every((segment) => SEGMENT.test(segment)) &&
    (path === MANIFEST_PATH ? type === FILE : PACKAGE_ROOTS.includes(segments[0]!))
  );
}

/** GNU tar ends a directory's name with one `/`. */
function entryPath({ path, type }: TarHeader): string {
  return type === DIRECTORY && path.endsWith("/") ? path.slice(0, -1) : path;
}

function parentsOf(path: string): string[] {
  const segments = path.split("/");
  return segments.slice(1).map((_, index) => segments.slice(0, index + 1).join("/"));
}

function readOctal(field: Buffer): number | null {
  const digits = OCTAL_FIELD.exec(field.toString("latin1"))?.[1];
  return digits === undefined ? null : Number.parseInt(digits, 8);
}

/** The sum of the header's bytes, its checksum field counted as spaces. */
function checksumOf(block: Buffer): number {
  let sum = 0;
  for (const [index, byte] of block.entries()) {
    sum += index >= CHECKSUM_OFFSET && index < CHECKSUM_END ? SPACE : byte;
  }
  return sum;
}

function isZero(bytes: Buffer): boolean {
  return bytes.every((byte) => byte === 0);
}
