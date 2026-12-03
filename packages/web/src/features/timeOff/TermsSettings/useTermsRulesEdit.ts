import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { toast } from "sonner";

import {
  SaveTermsTimeOffRulesDocument,
  TermsTimeOffDocument,
  type TimeOffRulesInput,
} from "@/__generated__/graphql";
import { usePayloadMutation } from "@/apollo";
import { companyToday, splitVersions } from "@/features/termsDisplay";

import { t } from "../i18n";
import { TERMS_TIME_OFF_REFETCH, type TimeOffRow } from "./termsTimeOffQueries";
import {
  changesOnlyDays,
  type RulesDraft,
  rulesDraftOf,
  rulesErrors,
  ruleTextOf,
} from "./termsRulesDraft";
import { ruleLine } from "../Rules/rulesText";
import { rulesInputOf } from "../Rules/rulesValues";
import { type SettingsTerms, type TermsSectionEdit } from "@/features/settings";

/** A type's rules open for editing on a set of terms, with the form. */
type OpenRules = { timeOffTypeId: string; draft: RulesDraft };

/** Editing one type's rules on a set of terms at a time, as the terms' record coordinates it. */
export interface TermsRulesEdit extends TermsSectionEdit {
  /** The type open and its form; null while none is. */
  rules: OpenRules | null;
  /** The line under the open type's name: "Changed: 20 → 22 days" while only its days change. */
  summary: string;
  edit: (timeOffTypeId: string) => void;
  /** Opens the Offer form of a type the terms don't offer, such as one just added. */
  offer: (timeOffType: { id: string; defaultRules: TimeOffRulesInput }) => void;
  change: (draft: RulesDraft) => void;
}

/** Each type's rules on the terms, edited one at a time and saved unpublished. */
export function useTermsRulesEdit(terms: SettingsTerms): TermsRulesEdit {
  const rows = useQuery(TermsTimeOffDocument, { variables: { id: terms.id } }).data?.terms?.timeOff;
  const [chosen, setChosen] = useState<OpenRules | null>(null);
  const [opened, setOpened] = useState<OpenRules | null>(null);
  const [saveRules, saving] = usePayloadMutation(SaveTermsTimeOffRulesDocument, {
    refetch: TERMS_TIME_OFF_REFETCH,
  });
  // A type added from the panel opens once the reloaded terms list it; until then nothing is open.
  const row = chosen && rows?.find(({ timeOffType }) => timeOffType.id === chosen.timeOffTypeId);
  const rules = row ? chosen : null;
  const valid = rules !== null && Object.keys(rulesErrors(rules.draft)).length === 0;
  // Changed from what it opened with: only what saving sends, so typing a value back is no change.
  const dirty = rules !== null && savedValues(rules) !== savedValues(opened);
  const show = (next: OpenRules | null) => {
    setChosen(next);
    setOpened(next);
  };
  return {
    open: rules !== null,
    rules,
    dirty,
    // An offer saves as it opened too: taking the defaults is the point of it.
    canSave: rules !== null && valid && (dirty || rules.draft.offer),
    saving: saving.loading,
    summary: row && rules ? summaryOf(row, rules, dirty, terms.name) : "",
    edit: (timeOffTypeId) => {
      const found = rows?.find(({ timeOffType }) => timeOffType.id === timeOffTypeId);
      if (found) show({ timeOffTypeId, draft: draftOf(found) });
    },
    offer: ({ id, defaultRules }) =>
      show({ timeOffTypeId: id, draft: rulesDraftOf(null, defaultRules, true) }),
    change: (draft) => rules && setChosen({ ...rules, draft }),
    close: () => show(null),
    save: async () => {
      if (!rules || !row || !valid) return;
      try {
        await saveRules({
          variables: {
            input: {
              termsId: terms.id,
              timeOffTypeId: rules.timeOffTypeId,
              rules: rulesInputOf(rules.draft),
            },
          },
        });
        toast(t("terms.edit.saved", { what: row.timeOffType.name, terms: terms.name }));
        show(null);
      } catch {
        toast.error(t("terms.edit.saveFailed"));
      }
    },
  };
}

/** What saving would send, as one comparable string. */
function savedValues(rules: OpenRules | null): string {
  return rules ? JSON.stringify(rulesInputOf(rules.draft)) : "";
}

/** The type's rules form: from its unpublished rules, else today's, else its default rules. */
function draftOf(row: TimeOffRow): RulesDraft {
  const current = splitVersions(row.versions, companyToday()).current;
  return rulesDraftOf(row.unpublished ?? current, row.timeOffType.defaultRules, current === null);
}

function summaryOf(row: TimeOffRow, { draft }: OpenRules, dirty: boolean, termsName: string) {
  const current = row.unpublished ?? splitVersions(row.versions, companyToday()).current;
  if (dirty && changesOnlyDays(ruleTextOf(draft), current) && draft.days.trim() !== "") {
    return t("terms.edit.rules.changedDays", {
      before: String(current!.yearlyEntitlement?.days ?? 0),
      after: draft.days,
    });
  }
  return current ? ruleLine(current) : t("terms.timeOff.notOffered", { terms: termsName });
}
