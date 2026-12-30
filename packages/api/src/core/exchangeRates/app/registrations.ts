// What this module adds to core's shared registries.
import type { FetchDailyRatesJob } from "./exchangeRatesService";

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "exchangeRates.fetchDaily": FetchDailyRatesJob;
    "exchangeRates.fillEmpty": Record<never, never>;
  }
}
