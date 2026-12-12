import { useRouteAction } from "@getbroccoli/web-sdk/router";
import { useQuery } from "@apollo/client/react";
import { SetupStepForm } from "@getbroccoli/web-sdk/setup";
import { ArrowRight } from "@phosphor-icons/react";
import { useRouteContext } from "@tanstack/react-router";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import type { SetupInviteSearch } from "@getbroccoli/web-sdk/setup";
import { Button } from "@getbroccoli/web-sdk/ui";

import { CompleteSetupDocument, ReadyStepDocument } from "@/__generated__/graphql";
import { BackFromSetup, ownerNameForRing, SetupLayout, useSetupPages } from "@/features/setup";
import { t } from "@/i18n";

import { ApprovedPeopleSummary } from "./ApprovedPeopleSummary";
import { BackToWho } from "./SetupInvites/BackToWho";
import { finishLabel } from "./SetupInvites/finishLabel";
import { SetupInviteSection } from "./SetupInvites/SetupInviteSection";
import { useSetupInvites } from "./SetupInvites/useSetupInvites";

type Props = {
  /** What the owner chose on "Who uses Broccoli". */
  search: SetupInviteSearch;
};

/**
 * The last step with an existing owner: the people it adds, and the invites the owner chose. Start
 * adds the people, links the owner, sends the invites and completes setup, which routing follows
 * into the app once any links are copied; Back returns to the page before, which is
 * "Who uses Broccoli" unless the Fresh company path has no Who page.
 */
export function ReadyStep({ search }: Props) {
  const { setupFlow } = useRouteContext({ from: "__root__" });
  const { previous, reopensReview } = useSetupPages("ready");
  // Setup data keeps no history, and the person's agent may change it meanwhile.
  const { data } = useQuery(ReadyStepDocument, { fetchPolicy: "network-only" });
  const [completeSetup, { error, payloadError }] = usePayloadMutation(CompleteSetupDocument);
  const [run, starting] = useRouteAction();
  const invites = useSetupInvites(search);
  const company = data?.company.name;
  const ringName = ownerNameForRing({}, data?.me?.email ?? "");
  const noteHasLink =
    payloadError?.__typename === "InvalidInputError" &&
    payloadError.fields.some(({ field, code }) => field === "note" && code === "has_link");

  // `error` or `payloadError`, such as another tab having gone back to the review, shows a failure.
  const start = () =>
    run(async () => {
      const { invites: sent } = await completeSetup({ variables: { input: invites.choices } });
      await invites.finish(sent ?? []);
    });

  return (
    <SetupLayout
      step="ready"
      title={company ? t("setup.ready.heading", { company }) : t("setup.ready.title")}
      description={t("setup.ready.description")}
      width="narrow"
    >
      <SetupStepForm
        width="narrow"
        onSubmit={start}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            {setupFlow.fresh ? (
              <BackFromSetup previous={previous} reopensReview={reopensReview} />
            ) : (
              <BackToWho search={search} disabled={starting} />
            )}
            <Button
              type="submit"
              size="lg"
              className="ml-auto h-10 gap-2 px-4"
              disabled={starting || !invites.loaded}
            >
              {starting
                ? t("setup.ready.starting")
                : finishLabel(invites, "setup.ready.start", "setup.ready.startAnd")}
              <ArrowRight weight="bold" aria-hidden />
            </Button>
          </div>
        }
      >
        <ApprovedPeopleSummary showEmpty ownerName={setupFlow.fresh ? ringName : undefined} />
        <SetupInviteSection invites={invites} noteHasLink={noteHasLink} />
        {(error || payloadError) && !noteHasLink && (
          <p role="alert" className="text-center text-sm text-destructive">
            {t("setup.ready.failed")}
          </p>
        )}
      </SetupStepForm>
      {invites.linksDialog}
    </SetupLayout>
  );
}
