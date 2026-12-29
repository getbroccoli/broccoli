import { z } from "zod";

import { t } from "@/i18n";

/** The API's password policy. */
export const PASSWORD_LENGTH = { min: 8, max: 128 };

/** New-password rules shared by owner setup, reset and change: 8–128 characters. */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_LENGTH.min, t("setup.owner.passwordHint"))
  .max(PASSWORD_LENGTH.max, t("setup.owner.passwordTooLong"));
