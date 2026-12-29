import { t } from "../i18n";

type Counted =
  | "inventorySetup.assets"
  | "inventorySetup.models"
  | "inventorySetup.category.chosen"
  | "inventorySetup.manufacturer.chosen"
  | "inventorySetup.pick.add"
  | "inventorySetup.done.models"
  | "inventorySetup.done.models.text"
  | "inventorySetup.done.assets"
  | "inventorySetup.done.assets.text"
  | "inventorySetup.done.assets.models";

/** Copy with a count, such as "1 model" or "12 models". */
export function counted(key: Counted, count: number): string {
  return count === 1 ? t(`${key}.one`) : t(key, { count: String(count) });
}
