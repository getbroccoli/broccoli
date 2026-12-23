import { databaseFailureOf } from "./databaseFailure";

/** Postgres's code for a transaction it rolled back to break a deadlock. */
const DEADLOCK_DETECTED = "40P01";

/** Makes the attempt once more when Postgres rolled it back to break a deadlock, which left nothing behind. */
export async function retryOnDeadlock<T>(
  attempt: () => Promise<T>,
  onRetry: () => void,
): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (databaseFailureOf(error).pgCode !== DEADLOCK_DETECTED) throw error;
    onRetry();
    return attempt();
  }
}
