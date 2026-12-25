import type { DocumentCategorySetting } from "./cache";

/** The profiles that would lose the category if it turned sensitive, or gain it if ordinary. */
export function affectedProfiles(category: DocumentCategorySetting, sensitive: boolean) {
  return sensitive ? category.losesIfSensitive : category.gainsIfOrdinary;
}
