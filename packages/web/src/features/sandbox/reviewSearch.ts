import { z } from "zod";

/**
 * The review page's search: the preview path to open after a switch, carried from the preview's
 * banner. Live checks the path itself; a value this page cannot read is left out.
 */
export const reviewSearch = z.object({
  return: z.string().optional().catch(undefined),
});
