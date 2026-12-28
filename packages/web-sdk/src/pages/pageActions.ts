import { z } from "zod";

import { stateReadSchema } from "./textSchema";

/** A page with an address: its path pattern, such as `/assets/:asset`, and a value per `:name`. */
function navigateSchema(value: z.ZodType) {
  return z
    .object({ page: z.string().min(1), params: z.record(z.string(), value).optional() })
    .strict();
}

/** A literal address part, or one read from the page's state. */
const addressValueSchema = z.union([z.string(), z.number(), stateReadSchema]);

/** The page opened after a call or a create, whose address may read its result. */
const thenSchema = z
  .object({
    navigate: navigateSchema(
      z.union([addressValueSchema, z.object({ $result: z.string().min(1) }).strict()]),
    ),
  })
  .strict();

/**
 * What an event may do: give the page step a result with one of its codes, call the module's page
 * action, create a record or open another page of the module on a page with an address, or change
 * the page's own state. Nothing else writes.
 */
export const PAGE_ACTIONS = {
  result: z.object({ code: z.string().min(1) }).strict(),
  call: z
    .object({
      name: z.string().min(1),
      values: z.record(z.string(), z.unknown()),
      then: thenSchema.optional(),
    })
    .strict(),
  /** Creates a record through its type's `create`; `then` reads the new record's `id` or a field. */
  createRecord: z
    .object({
      recordType: z.string().min(1),
      values: z.union([stateReadSchema, z.record(z.string(), z.unknown())]),
      then: thenSchema.optional(),
    })
    .strict(),
  navigate: navigateSchema(addressValueSchema),
  /** A RecordForm's change: Broccoli saves the field the viewer changed, so it takes no params. */
  saveField: z.undefined(),
  setState: z.object({ statePath: z.string(), value: z.unknown() }).strict(),
  pushState: z
    .object({ statePath: z.string(), value: z.unknown(), clearStatePath: z.string().optional() })
    .strict(),
  removeState: z.object({ statePath: z.string(), index: z.number().int().min(0) }).strict(),
  validateForm: z.object({ statePath: z.string().optional() }).strict().optional(),
} as const;

/** The name of an action a page's event may run. */
export type PageActionName = keyof typeof PAGE_ACTIONS;
