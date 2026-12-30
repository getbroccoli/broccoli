/** The typed name as a new record's title, or null when it is blank or a found record has it already. */
export function newRecordTitle(search: string, found: readonly { title: string }[]): string | null {
  const title = search.trim();
  const taken = found.some((record) => record.title.toLowerCase() === title.toLowerCase());
  return title && !taken ? title : null;
}
