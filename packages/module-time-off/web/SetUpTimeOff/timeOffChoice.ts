import type { StandardLeavePolicyKey } from "../__generated__/graphql";
import type { StandardWorkingWeek, TurnOnTimeOffInput } from "../__generated__/schema";

/**
 * The owner's Company defaults page as they left it, kept for this tab until setup finishes or is
 * reset: never in the URL, since location names can be long or personal. Where storage fails,
 * such as in some private windows, it lasts until a reload.
 */
export interface TimeOffSetupState {
  /** The standard Annual leave policy everyone gets. */
  policyKey?: StandardLeavePolicyKey;
  week?: StandardWorkingWeek;
  /** The holiday calendar of people without a location: everyone's when the staff file has none. */
  calendar?: string;
  /** The holiday calendar the owner picked per location name. */
  picked: Record<string, string>;
  /** What setup's last page sends: the choice on "Use these defaults", null on "Skip, turn on later", absent before either. */
  timeOff?: TurnOnTimeOffInput | null;
}

export function readTimeOffSetup(): TimeOffSetupState {
  try {
    const stored = sessionStorage.getItem(KEY);
    return stored === null ? inMemory : parseStored(stored);
  } catch {
    return inMemory;
  }
}

export function saveTimeOffSetup(state: TimeOffSetupState): void {
  inMemory = state;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Kept in memory instead.
  }
}

/** Forgets the page once setup finishes or starts over, so the next setup begins fresh. */
export function clearTimeOffSetup(): void {
  inMemory = EMPTY;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}

/** Also reads a page kept from before calendars had codes, so an update mid-setup keeps the owner's picks. */
function parseStored(stored: string): TimeOffSetupState {
  const { nation, ...state } = JSON.parse(stored, withCalendarCodes) as TimeOffSetupState & {
    nation?: string;
  };
  return nation === undefined ? state : { ...state, calendar: nation };
}

function withCalendarCodes(key: string, value: unknown): unknown {
  return key === "locationName" ? value : (EARLIER_CALENDARS.get(value) ?? value);
}

const EARLIER_CALENDARS = new Map<unknown, string>([
  ["ENGLAND_AND_WALES", "GB-ENG"],
  ["SCOTLAND", "GB-SCT"],
  ["NORTHERN_IRELAND", "GB-NIR"],
]);

const KEY = "broccoli.setup.timeOff";

const EMPTY: TimeOffSetupState = { picked: {} };

let inMemory = EMPTY;
