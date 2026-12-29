import { invalidInput, type Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { ProfileDefinitions, SecurityContext } from "@getbroccoli/sdk/security";

import { readProfileDefinitions } from "../../../core/security";
import { documentCategoryRepository, type NewDocumentCategory } from "../db";
import {
  GENERAL_DOCUMENT_CATEGORIES,
  SUGGESTED_DOCUMENT_CATEGORIES,
  type SuggestedDocumentCategory,
} from "../domain";
import {
  logCategoryRefusal,
  refuseCategory,
  refuseTakenName,
  requireCategoryManager,
} from "./documentCategoryRefusal";
import type { CreateDocumentCategoryInput } from "./documentCategoryService";
import {
  customCategory,
  insertDocumentCategory,
  newDocumentCategory,
} from "./documentCategoryWrites";

/** Whether the company chose how it keeps documents, and what the caller may choose from. */
export interface DocumentSetup {
  isSetUp: boolean;
  canSetUp: boolean;
  /** Empty for a caller who may not set documents up. */
  suggestions: readonly SuggestedDocumentCategory[];
}

/** The categories a company starts with: suggested ones by key, and its own. */
export interface ChooseDocumentCategoriesInput {
  suggestionKeys: readonly string[];
  suggestionEdits?: readonly (Omit<SuggestedDocumentCategory, "kind"> & {
    confirmedLosingProfileKeys?: readonly string[] | null;
  })[];
  ownCategories: readonly CreateDocumentCategoryInput[];
}

/** Setting documents up: until a company has a category, nobody can keep a document. */
export interface FirstDocumentCategoriesService {
  readSetup(ctx: SecurityContext): Promise<DocumentSetup>;
  /** Folders and labels only: one place for employees' files and one for the company's. */
  setUpWithoutCategories(ctx: SecurityContext): Promise<DocumentSetup>;
  /** The chosen categories, suggested ones first, in the order given; at least one. */
  setUpWithCategories(
    ctx: SecurityContext,
    input: ChooseDocumentCategoriesInput,
  ): Promise<DocumentSetup>;
}

export function createFirstDocumentCategoriesService({
  orm,
  transact,
  logger,
  profiles,
  newId,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  /** The built-in profiles; a request reads the workspace's own on top of them. */
  profiles: ProfileDefinitions;
  newId: () => string;
}): FirstDocumentCategoriesService {
  const readSetup = async (ctx: SecurityContext): Promise<DocumentSetup> => {
    const canSetUp = ctx.can("documents.MANAGE_CATEGORIES") && !ctx.actor;
    return {
      isSetUp: (await documentCategoryRepository(orm).findCategories()).length > 0,
      canSetUp,
      suggestions: canSetUp ? SUGGESTED_DOCUMENT_CATEGORIES : [],
    };
  };
  const createAll = async (
    ctx: SecurityContext,
    categories: readonly Omit<NewDocumentCategory, "position">[],
  ) => {
    await refuseTakenName(logger, () =>
      transact(async (tx) => {
        if ((await documentCategoryRepository(tx).findCategories()).length > 0) {
          throw refuseCategory(logger, "CONFLICT", ALREADY_SET_UP, "already_set_up");
        }
        for (const [index, category] of categories.entries()) {
          await insertDocumentCategory(ctx, tx, { ...category, position: index + 1 });
        }
      }),
    );
    logger.info({ categoryKeys: categories.map(({ key }) => key) }, "Documents set up");
    return readSetup(ctx);
  };
  return {
    readSetup,

    setUpWithoutCategories: async (ctx) => {
      requireCategoryManager(ctx);
      return createAll(ctx, GENERAL_DOCUMENT_CATEGORIES);
    },

    setUpWithCategories: async (ctx, { suggestionKeys, suggestionEdits = [], ownCategories }) => {
      requireCategoryManager(ctx);
      const chosen = SUGGESTED_DOCUMENT_CATEGORIES.filter(({ key }) =>
        suggestionKeys.includes(key),
      );
      if (chosen.length !== new Set(suggestionKeys).size) {
        logCategoryRefusal(logger, "unknown_suggestion");
        throw invalidInput([{ field: "suggestionKeys", code: "invalid" }]);
      }
      const edits = new Map(suggestionEdits.map((edit) => [edit.key, edit]));
      if (
        edits.size !== suggestionEdits.length ||
        suggestionEdits.some(({ key }) => !suggestionKeys.includes(key))
      ) {
        logCategoryRefusal(logger, "invalid_suggestion_edit");
        throw invalidInput([{ field: "suggestionEdits", code: "invalid" }]);
      }
      const definitions = await readProfileDefinitions(orm, profiles);
      const suggestions = chosen.map((suggestion) => {
        const edit = edits.get(suggestion.key);
        if (!edit) return suggestion;
        return newDocumentCategory(
          { ...edit, kind: suggestion.kind },
          suggestion,
          definitions,
          logger,
        );
      });
      const own = ownCategories.map((category) =>
        newDocumentCategory(category, customCategory(newId()), definitions, logger),
      );
      if (chosen.length + own.length === 0) {
        logCategoryRefusal(logger, "none_chosen");
        throw invalidInput([{ field: "suggestionKeys", code: "required" }]);
      }
      return createAll(ctx, [...suggestions, ...own]);
    },
  };
}

const ALREADY_SET_UP = "Documents are already set up. Reload the page.";
