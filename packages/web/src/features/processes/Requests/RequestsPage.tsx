import { useQuery } from "@apollo/client/react";
import { CaretRight } from "@phosphor-icons/react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { Link } from "@tanstack/react-router";

import { RequestsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

/** The forms the person may send, each starting a process. */
export function RequestsPage() {
  const { data, error, refetch } = useQuery(RequestsDocument, {
    // A process turned on or off sends no nudge, so the list reloads whenever shown.
    fetchPolicy: "cache-and-network",
  });
  const forms = data?.processStartForms;
  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={t("requests.title")} description={t("requests.description")} />
      {forms?.length === 0 && (
        <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          {t("requests.empty")}
        </p>
      )}
      {forms && forms.length > 0 && (
        <ul className="flex max-w-2xl flex-col rounded-xl border border-border">
          {forms.map(({ processKey, name, description }) => (
            <li key={processKey} className="border-b border-border last:border-0">
              <Link
                to="/requests/$processKey"
                params={{ processKey }}
                className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/50"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block font-semibold">{name}</span>
                  <span className="text-muted-foreground">{description}</span>
                </span>
                <CaretRight aria-hidden className="shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!forms && error && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm">{t("requests.loadFailed")}</p>
          <Button variant="outline" onClick={() => void refetch()}>
            {t("requests.retry")}
          </Button>
        </div>
      )}
      {!forms && !error && <Skeleton className="h-[160px] max-w-2xl rounded-xl" />}
    </section>
  );
}
