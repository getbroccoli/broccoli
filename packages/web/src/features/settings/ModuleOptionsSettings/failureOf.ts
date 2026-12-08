import type { UpdateModuleOptionsMutation } from "@/__generated__/graphql";
import { t } from "@/i18n";

type Option = ModuleOptions["options"][number];

/**
 * A refused save, worded for the person: a message per option by key, or one for the whole form,
 * such as the module's own reason, which it shows as written.
 */
export function failureOf(
  error: UpdateModuleOptionsError | null,
  failed: boolean,
  options: readonly Option[],
): { fields: Record<string, string>; form: string | null } {
  if (error?.__typename === "InvalidInputError") {
    const fields = Object.fromEntries(
      error.fields.map(({ field, code }) => {
        const option = options.find(({ key }) => key === field);
        return [field, option ? fieldMessage(option, code) : t("settings.moduleOptions.failed")];
      }),
    );
    return { fields, form: null };
  }
  if (error?.__typename === "ConflictError") return { fields: {}, form: error.message };
  return { fields: {}, form: error || failed ? t("settings.moduleOptions.failed") : null };
}

type ModuleOptions = NonNullable<
  UpdateModuleOptionsMutation["moduleOptions"]["update"]["moduleOptions"]
>;

type UpdateModuleOptionsError = NonNullable<
  UpdateModuleOptionsMutation["moduleOptions"]["update"]["error"]
>;

function fieldMessage(option: Option, code: string): string {
  const text = option.__typename === "TextModuleOption";
  const max = text ? option.maxLength : option.max;
  const min = text ? null : option.min;
  if ((code === "too_long" || code === "too_large") && max !== null) {
    return t(
      code === "too_long" ? "settings.moduleOptions.tooLong" : "settings.moduleOptions.tooLarge",
      {
        max: String(max),
      },
    );
  }
  if (code === "too_small" && min !== null) {
    return t("settings.moduleOptions.tooSmall", { min: String(min) });
  }
  if (code === "not_integer") return t("settings.moduleOptions.notInteger");
  if (code === "unknown") return t("settings.moduleOptions.unknown");
  return t("settings.moduleOptions.invalid");
}
