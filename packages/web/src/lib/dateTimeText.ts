/** An ISO instant as the viewer's time zone shows it, such as "15 Dec 2026, 14:32". */
export function dateTimeText(instant: string): string {
  return DATE_TIME_FORMAT.format(new Date(instant));
}

const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
