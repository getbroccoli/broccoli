import { z } from "zod";

import { t } from "@/i18n";

/** The API's rule, so a name it refuses is caught here with the field's own message. */
export const companyNameSchema = z
  .string()
  .trim()
  .min(1, t("company.nameRequired"))
  .max(100, t("company.nameTooLong"));
