import type { RecordDescription } from "@/features/records";
import { t } from "@/i18n";

/** The profile's fields as its history shows them: its name, its description and its permissions in words. */
export const PROFILE_DESCRIPTION: RecordDescription = {
  titleField: "label",
  fields: [
    {
      key: "label",
      label: t("settings.permissions.history.label"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
    {
      key: "description",
      label: t("settings.permissions.history.description"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
    {
      key: "grants",
      label: t("settings.permissions.history.grants"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
  ],
};
