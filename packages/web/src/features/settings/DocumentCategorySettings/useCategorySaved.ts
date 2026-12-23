import { useCache } from "@getbroccoli/web-sdk/data";
import { toast } from "sonner";

import { t } from "@/i18n";

import { type DocumentCategorySetting, rememberCategory } from "./cache";

/** What a category's dialog does once its change is stored: shows it, says so and closes. */
export function useCategorySaved(onClose: () => void) {
  const cache = useCache();
  return (setting: DocumentCategorySetting) => {
    rememberCategory(cache, setting);
    toast(t("settings.documents.saved", { name: setting.name }));
    onClose();
  };
}
