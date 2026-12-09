import { z } from "zod";

/**
 * The search params of Settings → Permissions: which tab is open and, on Test permissions, which
 * person is picked. Each falls back on its own, so a hand-edited URL still opens the page.
 */
export const testPermissionsSearch = z.object({
  tab: z.enum(["profiles", "test"]).default("profiles").catch("profiles"),
  person: z.string().default("").catch(""),
});

export type TestPermissionsSearch = z.infer<typeof testPermissionsSearch>;

/** The defaults, left out of the URL. */
export const DEFAULT_TEST_PERMISSIONS_SEARCH = { tab: "profiles", person: "" } as const;
