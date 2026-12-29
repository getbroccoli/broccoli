import { useQuery } from "@apollo/client/react";
import { SetupStepForm } from "@getbroccoli/web-sdk/setup";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { AiStepDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AiFooter } from "./AiFooter";
import { AiForm } from "./AiForm";

/** The Setup AI step: which AI Broccoli uses and what it may read. */
export function AiStep() {
  // Back from Gather: refresh, as the AI choice may have changed there.
  const { data, error, refetch } = useQuery(AiStepDocument, { fetchPolicy: "cache-and-network" });
  const ai = data?.setup.ai;

  if (ai) {
    return <AiForm ai={ai} />;
  }
  return (
    <SetupStepForm onSubmit={() => {}} footer={<AiFooter checking={null} disabled busy={false} />}>
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("setup.ai.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("setup.ai.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[280px] rounded-xl" />
      )}
    </SetupStepForm>
  );
}
