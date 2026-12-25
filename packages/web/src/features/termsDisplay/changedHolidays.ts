import { holidaysOf } from "@getbroccoli/web-sdk/terms";

/** The holidays a working week changed to, as its history line keeps them: "Scotland bank holidays". */
export function changedHolidays(calendar: string, name: string | null | undefined): string {
  const [code, known] = EARLIER_CALENDARS[calendar] ?? [calendar, name ?? calendar];
  return holidaysOf(code, known);
}

/** The calendars history lines name from before they had codes, and kept no name for. */
const EARLIER_CALENDARS: Record<string, [code: string, name: string]> = {
  england_and_wales: ["GB-ENG", "England and Wales"],
  scotland: ["GB-SCT", "Scotland"],
  northern_ireland: ["GB-NIR", "Northern Ireland"],
};
