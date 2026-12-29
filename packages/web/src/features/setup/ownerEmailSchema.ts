import { z } from "zod";

import { t } from "@/i18n";

/** The email the owner form accepts, for signing up and for what it says about the address. */
export const ownerEmailSchema = z.email(t("setup.owner.emailInvalid"));
