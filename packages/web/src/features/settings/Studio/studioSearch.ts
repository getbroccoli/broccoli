import { z } from "zod";

/** The Studio tab open in the URL: Studio unless the URL names Published; anything else opens Studio. */
export const studioSearch = z.object({
  tab: z.enum(["studio", "published"]).default("studio").catch("studio"),
});

export type StudioSearch = z.infer<typeof studioSearch>;

/** The defaults, left out of the URL. */
export const DEFAULT_STUDIO_SEARCH = { tab: "studio" } as const;
