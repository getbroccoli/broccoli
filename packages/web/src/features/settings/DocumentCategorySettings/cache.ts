import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@getbroccoli/web-sdk/data";

import {
  DocumentCategorySettingsDocument,
  type DocumentCategoryKind,
  type DocumentCategorySettingFieldsFragment,
} from "@/__generated__/graphql";

/** A document category as Settings lists it, with who reaches it. */
export type DocumentCategorySetting = DocumentCategorySettingFieldsFragment;

/** Puts a saved category in the cached list: updated in place, or last in its kind when new. */
export function rememberCategory(cache: ApolloCache, category: DocumentCategorySetting): void {
  cache.updateQuery({ query: DocumentCategorySettingsDocument }, (data) =>
    data
      ? { documentCategorySettings: withCategory(data.documentCategorySettings, category) }
      : data,
  );
}

/** Puts a reordered kind in the cached list, in the order the server returned it. */
export function rememberReorderedCategories(
  cache: ApolloCache,
  kind: DocumentCategoryKind,
  reordered: readonly DocumentCategorySetting[],
): void {
  cache.updateQuery({ query: DocumentCategorySettingsDocument }, (data) => {
    if (!data) return data;
    const others = data.documentCategorySettings.filter((one) => one.kind !== kind);
    const at = insertionIndex(others, kind);
    return {
      documentCategorySettings: [...others.slice(0, at), ...reordered, ...others.slice(at)],
    };
  });
}

/** Removes a deleted category from the cached list and from the cache. */
export function forgetCategory(cache: ApolloCache, key: string): void {
  cache.updateQuery({ query: DocumentCategorySettingsDocument }, (data) =>
    data
      ? { documentCategorySettings: data.documentCategorySettings.filter((one) => one.key !== key) }
      : data,
  );
  evictRecord(cache, "DocumentCategorySetting", key);
  // Deleting the last category brings the setup back.
  cache.evict({ id: "ROOT_QUERY", fieldName: "documentSetup" });
}

/** The kinds in the order Settings lists them, employee documents first. */
const KIND_ORDER: readonly DocumentCategoryKind[] = ["EMPLOYEE_DOCUMENTS", "COMPANY_DOCUMENTS"];

/** The categories with `category` replacing the one of its key, or added last in its kind. */
function withCategory(
  categories: readonly DocumentCategorySetting[],
  category: DocumentCategorySetting,
): DocumentCategorySetting[] {
  if (categories.some(({ key }) => key === category.key)) {
    return categories.map((one) => (one.key === category.key ? category : one));
  }
  const at = insertionIndex(categories, category.kind);
  return [...categories.slice(0, at), category, ...categories.slice(at)];
}

/** Where a category of `kind` goes: after the last of its kind, else before the first kind after it. */
function insertionIndex(
  categories: readonly DocumentCategorySetting[],
  kind: DocumentCategoryKind,
): number {
  const last = categories.findLastIndex((one) => one.kind === kind);
  if (last !== -1) return last + 1;
  const next = categories.findIndex(
    (one) => KIND_ORDER.indexOf(one.kind) > KIND_ORDER.indexOf(kind),
  );
  return next === -1 ? categories.length : next;
}
