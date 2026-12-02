import type {
  BankHolidayCalendar,
  StandardLeavePolicyKey,
  StandardWorkingWeek,
  TurnOnTimeOffInput,
} from "@/__generated__/graphql";

/**
 * The owner's Company defaults page as they left it, kept for this tab until setup finishes or is
 * reset: never in the URL, since location names can be long or personal. Where storage fails,
 * such as in some private windows, it lasts until a reload.
 */
export interface TimeOffSetupState {
  /** The standard Annual leave policy everyone gets. */
  policyKey?: StandardLeavePolicyKey;
  week?: StandardWorkingWeek;
  /** Everyone's bank holidays when the staff file has no locations. */
  nation?: BankHolidayCalendar;
  /** The nation the owner picked per location name. */
  picked: Record<string, BankHolidayCalendar>;
  /** What setup's last page sends: the choice on "Use these defaults", null on "Skip, turn on later", absent before either. */
  timeOff?: TurnOnTimeOffInput | null;
}

export function readTimeOffSetup(): TimeOffSetupState {
  try {
    const stored = sessionStorage.getItem(KEY);
    return stored === null ? inMemory : (JSON.parse(stored) as TimeOffSetupState);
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

const KEY = "broccoli.setup.timeOff";

const EMPTY: TimeOffSetupState = { picked: {} };

let inMemory = EMPTY;

/** The API takes the time off choice's values in lower case, as it stores them. */
export function lowerCaseTimeOff({
  terms,
  locationTerms,
  defaultBankHolidayCalendar,
}: TurnOnTimeOffInput) {
  return {
    terms: terms.map((entry) => ({
      ...entry,
      bankHolidayCalendar: entry.bankHolidayCalendar.toLowerCase(),
      workingWeek: entry.workingWeek.toLowerCase(),
      annualLeavePolicyKey: entry.annualLeavePolicyKey.toLowerCase(),
    })),
    locationTerms: locationTerms.map((entry) => ({
      ...entry,
      bankHolidayCalendar: entry.bankHolidayCalendar.toLowerCase(),
    })),
    defaultBankHolidayCalendar: defaultBankHolidayCalendar?.toLowerCase(),
  };
}
