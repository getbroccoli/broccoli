/** A one-time link's ticket and the address it opens. */
interface Link {
  ticket: string;
  url: string;
}

/** The shell command that sends the file at `path` through a one-time link and shows its answer. */
export function uploadCommand({
  ticket,
  url,
  path,
  contentType,
}: Link & { path: string; contentType?: string }): string {
  return withTicket(ticket, [
    "--fail-with-body -H @-",
    ...(contentType ? [`-H ${shellQuote(`content-type: ${contentType}`)}`] : []),
    `--data-binary @${shellQuote(path)}`,
    shellQuote(url),
  ]);
}

/**
 * The shell command that saves a one-time link's file in the current folder. The saved name can't
 * replace a file such as `.bashrc` or leave the folder, as someone else may have named the file.
 */
export function downloadCommand({ ticket, url, fileName }: Link & { fileName: string }): string {
  const savedName = `broccoli-${fileName.replace(/[^\p{L}\p{N} ._-]/gu, "_")}`;
  return withTicket(ticket, [
    "--fail -X POST -H @-",
    `-o ${shellQuote(savedName)}`,
    shellQuote(url),
  ]);
}

/** Curl reads the ticket from standard input, which keeps it out of the process list. */
function withTicket(ticket: string, curlArguments: string[]): string {
  return `printf 'Authorization: Bearer %s\\n' '${ticket}' | curl -sS ${curlArguments.join(" ")}`;
}

/** One shell word: quoted unless every character is plain. */
function shellQuote(word: string): string {
  return /^[\w./:-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}
