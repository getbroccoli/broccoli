import { z } from "zod";

/**
 * Settings → Fields & labels → Custom fields' search params: the record whose fields the page shows. It falls back
 * on the first record, so a hand-edited URL still opens the page.
 */
export const customFieldsSearch = z.object({
  record: z.string().default("").catch(""),
});

export type CustomFieldsSearch = z.infer<typeof customFieldsSearch>;

/** The defaults, left out of the URL. */
export const DEFAULT_CUSTOM_FIELDS_SEARCH = { record: "" } as const;
