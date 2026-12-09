import type { Logger } from "@getbroccoli/sdk";
import { ApplicationError } from "@getbroccoli/sdk";

/**
 * Runs one profile write and logs its terminal outcome after it commits, or its failure code;
 * identifiers only, never the label or the grants.
 */
export async function logProfileChange<T>(
  logger: Logger,
  operation: string,
  profileKey: string,
  change: () => Promise<T>,
): Promise<T> {
  try {
    const result = await change();
    logger.info({ operation, profileKey }, "A permission profile change finished");
    return result;
  } catch (error) {
    logger.warn(
      { operation, profileKey, failure: failureCode(error) },
      "A permission profile change failed",
    );
    throw error;
  }
}

/** How a failed profile write is identified in its log; never the message, which may carry contents. */
export function failureCode(error: unknown): string {
  return error instanceof ApplicationError ? error.code : "unexpected";
}
