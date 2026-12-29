import { useQuery } from "@apollo/client/react";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { RequestsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { RequestForm } from "./RequestForm";

type Props = {
  processKey: string;
  onSent: () => void;
};

export function RequestPage({ processKey, onSent }: Props) {
  const { data, error } = useQuery(RequestsDocument, {
    // The form may have changed since the list was read.
    fetchPolicy: "cache-and-network",
  });
  const form = data?.processStartForms.find((one) => one.processKey === processKey);
  return (
    <section className="flex flex-col gap-6">
      <PageHeader
        title={form?.name ?? t("requests.title")}
        description={form?.description}
        trail={[{ label: t("requests.title"), to: "/requests" }]}
      />
      {form && <RequestForm form={form} onSent={onSent} />}
      {!form && !data && !error && <Skeleton className="h-[240px] max-w-xl rounded-xl" />}
      {!form && (data ?? error) && (
        <p role="alert" className="text-sm">
          {t(data ? "requests.gone" : "requests.loadFailed")}
        </p>
      )}
    </section>
  );
}
