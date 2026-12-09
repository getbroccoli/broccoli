import type { ModuleOptionsSettingsQuery } from "@/__generated__/graphql";
import type { RecordDescription } from "@/features/records";

/** A module's options as their history shows them: each by its label, its values as saved. */
export function moduleOptionsDescription(
  options: ModuleOptionsSettingsQuery["moduleOptions"][number]["options"],
): RecordDescription {
  return {
    titleField: "label",
    fields: options.map(({ key, label }) => ({
      key,
      label,
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    })),
  };
}
