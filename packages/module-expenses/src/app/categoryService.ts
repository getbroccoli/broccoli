import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type CategoryFields, categoryRepository, type ExpenseCategory } from "../db";
import type { ExpensesDependencies } from "./dependencies";

/** The operation that lets admins set the categories. */
export const MANAGE_SETTINGS = "expenses.MANAGE_SETTINGS";

/** Most characters of a category name or ledger code. */
const MAX_NAME_LENGTH = 60;

/** The categories employees pick for their lines; admins set them. */
export interface CategoryService {
  /** Every category by name, retired ones too, so old lines still read. Any signed-in caller. */
  listCategories(ctx: SecurityContext): Promise<ExpenseCategory[]>;
  /** Adds an active category; CONFLICT when its name is taken, whatever its case. */
  addCategory(
    ctx: SecurityContext,
    input: Pick<CategoryFields, "name" | "ledgerCode"> & Partial<CategoryLimitColumns>,
  ): Promise<ExpenseCategory>;
  /** Renames, recodes, retires or brings back a category; lines keep it either way. No limit named keeps the stored one. */
  changeCategory(
    ctx: SecurityContext,
    input: Pick<CategoryFields, "name" | "ledgerCode" | "active"> &
      Partial<CategoryLimitColumns> & { id: string },
  ): Promise<ExpenseCategory>;
}

export function createCategoryService({
  orm,
  logger,
}: Pick<ExpensesDependencies, "orm" | "logger">): CategoryService {
  const repository = categoryRepository(orm);
  return {
    listCategories: () => repository.list(),
    async addCategory(ctx, input) {
      ctx.require(MANAGE_SETTINGS);
      const added = await repository.insert({
        ...categoryFields(input),
        active: true,
        ...limitColumns(input),
      });
      logger.info({ categoryId: added.id }, "Added an expense category");
      return added;
    },
    async changeCategory(ctx, { id, ...input }) {
      ctx.require(MANAGE_SETTINGS);
      const categoryId = parseUuid(id);
      const keepsLimit =
        input.limitAmountMinor === undefined &&
        input.limitBasis === undefined &&
        input.limitAction === undefined;
      const limit = keepsLimit ? {} : limitColumns(input);
      const changed = categoryId
        ? await repository.update(categoryId, {
            ...categoryFields(input),
            active: input.active,
            ...limit,
          })
        : null;
      if (!changed) throw new ApplicationError("NOT_FOUND", "There is no such category.");
      logger.info(
        {
          categoryId: changed.id,
          active: changed.active,
          limitBasis: changed.limitBasis,
          limitAction: changed.limitAction,
        },
        "Changed an expense category",
      );
      return changed;
    },
  };
}

type CategoryLimitColumns = Pick<CategoryFields, "limitAmountMinor" | "limitBasis" | "limitAction">;

const NO_LIMIT = {
  limitAmountMinor: null,
  limitBasis: null,
  limitAction: null,
} as const;

const LIMIT_BASES = new Set(["per_expense", "per_person", "per_day", "per_month"]);
const LIMIT_ACTIONS = new Set(["warn", "pay_up_to_limit", "block"]);

/** A limit is stored whole, or not at all. A partial or a non-positive amount is refused. */
function limitColumns({
  limitAmountMinor = null,
  limitBasis = null,
  limitAction = null,
}: Partial<CategoryLimitColumns>) {
  const absent = [limitAmountMinor, limitBasis, limitAction].filter((part) => part === null).length;
  if (absent === 3) return NO_LIMIT;
  const known =
    limitAmountMinor !== null &&
    limitAmountMinor > 0n &&
    limitBasis !== null &&
    LIMIT_BASES.has(limitBasis) &&
    limitAction !== null &&
    LIMIT_ACTIONS.has(limitAction);
  if (!known) throw invalidInput([{ field: "limit", code: "invalid" }]);
  return { limitAmountMinor, limitBasis, limitAction };
}

function categoryFields({ name, ledgerCode }: Pick<CategoryFields, "name" | "ledgerCode">) {
  const trimmedName = name.trim();
  const trimmedCode = ledgerCode?.trim() || null;
  const refused = [
    ...(trimmedName === "" ? [{ field: "name", code: "required" }] : []),
    ...(trimmedName.length > MAX_NAME_LENGTH ? [{ field: "name", code: "too_long" }] : []),
    ...((trimmedCode?.length ?? 0) > MAX_NAME_LENGTH
      ? [{ field: "ledgerCode", code: "too_long" }]
      : []),
  ];
  if (refused.length > 0) throw invalidInput(refused);
  return { name: trimmedName, ledgerCode: trimmedCode };
}
