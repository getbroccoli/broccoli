import { useQuery } from "@apollo/client/react";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import type { SetupInviteSearch } from "@getbroccoli/web-sdk/setup";

import {
  AiStepDocument,
  type SetupOwnerNameInput,
  SetupOwnerPersonDocument,
} from "@/__generated__/graphql";
import {
  BackFromSetup,
  OwnerSetupForm,
  ownerNameForRing,
  ReceiptReadingChoice,
  SetupLayout,
  useReceiptReadingChoice,
  useSetupPages,
} from "@/features/setup";
import { t } from "@/i18n";

import { ApprovedPeopleSummary } from "../ApprovedPeopleSummary";
import { BackToWho } from "./BackToWho";
import { finishLabel } from "./finishLabel";
import { SetupInviteSection } from "./SetupInviteSection";
import { useSetupInvites } from "./useSetupInvites";

type Props = {
  /** What the owner chose on "Who uses Broccoli". */
  search: SetupInviteSearch;
};

/**
 * The last step of self-hosted setup: the browser holding it creates the owner account, around
 * the people its import adds and the invites the owner chose, which go out with the account.
 */
export function OwnerStep({ search }: Props) {
  const { setupFlow } = useRouteContext({ from: "__root__" });
  // With no approved people, the owner names themselves here.
  const asksOwnerName = setupFlow.fresh;
  const { previous, reopensReview } = useSetupPages("owner");
  const [ownerName, setOwnerName] = useState<SetupOwnerNameInput>({
    firstName: "",
    lastName: "",
  });
  // The chosen person's work email as the review has it now, not as the import first read it.
  const chosen = useQuery(SetupOwnerPersonDocument, {
    variables: { me: search.me ?? "" },
    skip: !search.me,
  });
  const workEmail = chosen.data?.import.chosen?.email.value ?? "";
  // As typed once the field is left, so the preview leaves out whoever has that work email.
  const [enteredEmail, setEnteredEmail] = useState<string | null>(null);
  const invites = useSetupInvites(search, (enteredEmail ?? workEmail).trim() || null);
  const [noteHasLink, setNoteHasLink] = useState(false);
  // A fresh company skips the Setup AI step, so its owner answers for receipts here.
  const aiStep = useQuery(AiStepDocument, {
    skip: !setupFlow.fresh,
    // Setup data keeps no history, and the person's agent may change it meanwhile.
    fetchPolicy: "network-only",
  });
  const receiptReading = useReceiptReadingChoice(aiStep.data?.setup.ai);
  const asksReceiptReading = aiStep.data?.setup.ai?.receiptReading.available ?? false;
  // The form reads its email once, so it waits for the work email.
  const ready = !search.me || chosen.data !== undefined || chosen.error !== undefined;
  const ringName = ownerNameForRing(ownerName, enteredEmail ?? workEmail);

  return (
    <SetupLayout step="owner" title={t("setup.owner.heading")} width="narrow">
      {ready && (
        <OwnerSetupForm
          intro={(isSubmitting) => (
            <>
              <ApprovedPeopleSummary ownerName={asksOwnerName ? ringName : undefined} />
              {/* Above the fields: below them, "Create account" could confirm it out of sight. */}
              {asksReceiptReading && (
                <ReceiptReadingChoice
                  checked={receiptReading.checked}
                  onChange={receiptReading.choose}
                  disabled={isSubmitting}
                />
              )}
            </>
          )}
          secondaryAction={
            asksOwnerName ? (
              <BackFromSetup previous={previous} reopensReview={reopensReview} search={search} />
            ) : (
              <BackToWho search={search} />
            )
          }
          width="narrow"
          defaultEmail={workEmail}
          onEmailEntered={setEnteredEmail}
          choices={{
            ...invites.choices,
            ...(asksReceiptReading && { receiptReading: receiptReading.checked }),
          }}
          ownerName={asksOwnerName ? ownerName : null}
          onOwnerNameChange={setOwnerName}
          canSubmit={invites.loaded && !aiStep.loading}
          onCreated={invites.finish}
          onNoteRefused={(codes) => setNoteHasLink(codes.includes("has_link"))}
          submitLabel={finishLabel(invites, "setup.owner.submit", "setup.owner.submitAnd")}
        >
          <SetupInviteSection invites={invites} noteHasLink={noteHasLink} />
        </OwnerSetupForm>
      )}
      {invites.linksDialog}
    </SetupLayout>
  );
}
