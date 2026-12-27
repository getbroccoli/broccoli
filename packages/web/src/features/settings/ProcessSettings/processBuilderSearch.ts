import { z } from "zod";

/** A process's page in the URL: the open tab, and the run open under Runs. */
export const processBuilderSearch = z.object({
  tab: z.enum(["steps", "preview", "runs"]).default("steps").catch("steps"),
  run: z.string().default("").catch(""),
});

export type ProcessBuilderSearch = z.infer<typeof processBuilderSearch>;

/** The defaults, left out of the URL. */
export const DEFAULT_PROCESS_BUILDER_SEARCH = { tab: "steps", run: "" } as const;
