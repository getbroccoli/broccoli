import type { ExpenseLimitAction } from "../__generated__/graphql";
import { t } from "../i18n";

/** What happens over a category's limit, as Settings names it and explains it. */
export const LIMIT_ACTION_TEXT: Record<ExpenseLimitAction, { label: string; hint: string }> = {
  WARN: {
    label: t("settings.expenses.limit.action.WARN"),
    hint: t("settings.expenses.limit.hint.WARN"),
  },
  PAY_UP_TO_LIMIT: {
    label: t("settings.expenses.limit.action.PAY_UP_TO_LIMIT"),
    hint: t("settings.expenses.limit.hint.PAY_UP_TO_LIMIT"),
  },
  BLOCK: {
    label: t("settings.expenses.limit.action.BLOCK"),
    hint: t("settings.expenses.limit.hint.BLOCK"),
  },
};
