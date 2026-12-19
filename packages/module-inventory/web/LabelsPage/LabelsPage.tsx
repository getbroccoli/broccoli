import { useQuery } from "@getbroccoli/web-sdk/data";
import { notFound, useNavigate, useParams } from "@getbroccoli/web-sdk/router";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { Printer } from "@phosphor-icons/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { LabelsDocument } from "../__generated__/graphql";
import { t } from "../i18n";
import { assetIds, assetLabels, type AssetLabel } from "../labels";

import { LabelOptions } from "./LabelOptions";
import { LabelPreview } from "./LabelPreview";
import { LabelSheets, type SheetProps } from "./LabelSheets";
import "./labels.css";

/** Prints one QR label per asset the address names, or the app's not-found view when one cannot be read. */
export function LabelsPage() {
  const { assets }: { assets: string } = useParams({
    from: "/_authenticated/inventory/labels/$assets",
  });
  const ids = assetIds(assets);
  const { data, loading } = useQuery(LabelsDocument, {
    variables: { path: `/inventory/labels/${assets}`, ids },
  });
  if (!data) return loading ? <Skeleton className="h-96 rounded-xl" /> : <LoadFailed />;
  if (!data.appPage) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
    throw notFound();
  }
  const labels = assetLabels(data.recordsByIds, ids, window.location.origin);
  return <LabelsView labels={labels} company={data.company.name ?? ""} />;
}

function LoadFailed() {
  return <p className="text-sm text-muted-foreground">{t("labels.loadFailed")}</p>;
}

function LabelsView({ labels, company }: { labels: AssetLabel[]; company: string }) {
  const [startAt, setStartAt] = useState(1);
  const [showCompany, setShowCompany] = useState(true);
  const [showModel, setShowModel] = useState(true);
  const sheets: SheetProps = { labels, startAt, company, showCompany, showModel };
  return (
    <>
      <LabelsHeader count={labels.length} />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <LabelPreview {...sheets} />
        <LabelOptions
          startAt={startAt}
          showCompany={showCompany}
          showModel={showModel}
          onStart={setStartAt}
          onCompany={setShowCompany}
          onModel={setShowModel}
        />
      </div>
      <PrintPortal>
        <LabelSheets {...sheets} />
      </PrintPortal>
    </>
  );
}

function LabelsHeader({ count }: { count: number }) {
  const title = count === 1 ? t("labels.title.one") : t("labels.title", { count: String(count) });
  const back = useBack();
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pb-6">
      <div>
        <title>{`${title} · ${t("app.name")}`}</title>
        <h1
          tabIndex={-1}
          className="text-[26px] leading-tight font-semibold tracking-tight outline-none"
        >
          {title}
        </h1>
        <p className="pt-1 text-sm text-muted-foreground">{t("labels.subtitle")}</p>
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="secondary" onClick={back}>
          {t("labels.back")}
        </Button>
        <Button type="button" onClick={() => window.print()}>
          <Printer aria-hidden />
          {t("labels.print")}
        </Button>
      </div>
    </header>
  );
}

/** Back to the page that opened the labels, or to the catalogue when this address was opened alone. */
function useBack() {
  const navigate = useNavigate();
  return () => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ href: "/inventory" });
  };
}

/** The sheets printed, outside the app shell, and only while this page is open. */
function PrintPortal({ children }: { children: ReactNode }) {
  const node = useMemo(() => {
    const element = document.createElement("div");
    element.className = "labels-print";
    return element;
  }, []);
  useEffect(() => {
    document.body.append(node);
    document.body.classList.add("labels-printing");
    return () => {
      node.remove();
      document.body.classList.remove("labels-printing");
    };
  }, [node]);
  return createPortal(children, node);
}
