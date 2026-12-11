import { z } from "zod";

/**
 * The Studio tab open in the URL: Studio unless the URL names Published; anything else opens Studio.
 * `publish` opens the publish dialog for the ready preview, as the preview's own Publish… asks.
 */
export const studioSearch = z.object({
  tab: z.enum(["studio", "published"]).default("studio").catch("studio"),
  publish: z.boolean().optional().catch(undefined),
});

export type StudioSearch = z.infer<typeof studioSearch>;

/** The defaults, left out of the URL. */
export const DEFAULT_STUDIO_SEARCH = { tab: "studio" } as const;
