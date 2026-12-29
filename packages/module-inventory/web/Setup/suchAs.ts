import { CATEGORY } from "../../src/domain";
import { t } from "../i18n";

/** What a category's common models are, by its id. */
export const CATEGORY_EXAMPLES: Readonly<Record<string, string>> = {
  [CATEGORY.ELECTRONIC_DEVICE]: t("inventorySetup.category.ELECTRONIC_DEVICE"),
  [CATEGORY.OFFICE_EQUIPMENT]: t("inventorySetup.category.OFFICE_EQUIPMENT"),
  [CATEGORY.FURNITURE]: t("inventorySetup.category.FURNITURE"),
  [CATEGORY.UNIFORM_AND_WORKWEAR]: t("inventorySetup.category.UNIFORM_AND_WORKWEAR"),
  [CATEGORY.VEHICLE]: t("inventorySetup.category.VEHICLE"),
  [CATEGORY.SOFTWARE_LICENCE]: t("inventorySetup.category.SOFTWARE_LICENCE"),
  [CATEGORY.KEYS_AND_ACCESS_CARDS]: t("inventorySetup.category.KEYS_AND_ACCESS_CARDS"),
  [CATEGORY.OTHER]: t("inventorySetup.category.OTHER"),
};

/** What a manufacturer's common models are, by the category's id and its name. */
export const MANUFACTURER_EXAMPLES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  [CATEGORY.ELECTRONIC_DEVICE]: {
    Apple: t("inventorySetup.device.Apple"),
    Dell: t("inventorySetup.device.Dell"),
    Google: t("inventorySetup.device.Google"),
    HP: t("inventorySetup.device.HP"),
    Lenovo: t("inventorySetup.device.Lenovo"),
    Microsoft: t("inventorySetup.device.Microsoft"),
    Samsung: t("inventorySetup.device.Samsung"),
  },
  [CATEGORY.OFFICE_EQUIPMENT]: {
    Dell: t("inventorySetup.office.Dell"),
    HP: t("inventorySetup.office.HP"),
    Jabra: t("inventorySetup.office.Jabra"),
    LG: t("inventorySetup.office.LG"),
    Logitech: t("inventorySetup.office.Logitech"),
  },
};
