import { useQuery } from "@apollo/client/react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { ProcessBuilderDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuilderPage } from "./BuilderPage";

type Props = {
  processKey: string;
  onClose: () => void;
};

export function ProcessBuilder({ processKey, onClose }: Props) {
  const { data, error, refetch } = useQuery(ProcessBuilderDocument, {
    variables: { key: processKey },
    // Editing starts from the draft as it is now, never from an older cached one.
    fetchPolicy: "network-only",
    nextFetchPolicy: "cache-first",
  });
  if (data?.process) {
    return <BuilderPage process={data.process} catalog={data.processCatalog} onClose={onClose} />;
  }
  if (!data && !error) return <Skeleton className="h-[480px] rounded-xl" />;
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p className="text-sm">{t(error ? "processBuilder.loadFailed" : "processBuilder.gone")}</p>
      <Button variant="outline" onClick={error ? () => void refetch() : onClose}>
        {t(error ? "processBuilder.retry" : "processBuilder.back")}
      </Button>
    </div>
  );
}
