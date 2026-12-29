import { type ReactNode, useState } from "react";
import { useQuery } from "@getbroccoli/web-sdk/data";
import { notFound, useNavigate, useParams } from "@getbroccoli/web-sdk/router";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { BulkChangeDocument } from "../__generated__/graphql";
import type { BulkChange } from "../../src/domain";
import { t } from "../i18n";
import { assetIds } from "../labels";

import { ChangeForm } from "./ChangeForm";

const PATHS = {
  handOut: "/inventory/hand-out",
  takeBack: "/inventory/take-back",
  setLocation: "/inventory/set-location",
} as const satisfies Record<BulkChange, string>;

export function HandOutAssetsPage() {
  return <BulkChangePage change="handOut" />;
}

export function TakeBackAssetsPage() {
  return <BulkChangePage change="takeBack" />;
}

export function SetLocationPage() {
  return <BulkChangePage change="setLocation" />;
}

/** Makes one change to every asset the address names that can take it, then says what it did. */
function BulkChangePage({ change }: { change: BulkChange }) {
  const { assets }: { assets: string } = useParams({
    from: `/_authenticated${PATHS[change]}/$assets`,
  });
  const [result, setResult] = useState<string>();
  const { data, loading } = useQuery(BulkChangeDocument, {
    variables: { path: `${PATHS[change]}/${assets}`, ids: assetIds(assets) },
    // What can change depends on who holds each asset now.
    fetchPolicy: "network-only",
    skip: result !== undefined,
  });
  if (result !== undefined) return <Result change={change} message={result} />;
  if (!data) return loading ? <Skeleton className="h-96 rounded-xl" /> : <LoadFailed />;
  if (!data.appPage) throw notFound();
  return (
    <Frame change={change}>
      <ChangeForm
        change={change}
        assets={data.recordsByIds}
        locations={data.locations}
        onDone={setResult}
      />
    </Frame>
  );
}

function Result({ change, message }: { change: BulkChange; message: string }) {
  const navigate = useNavigate();
  return (
    <Frame change={change}>
      <div className="flex max-w-xl flex-col items-start gap-4">
        <p role="status" className="text-sm">
          {message}
        </p>
        <Button type="button" autoFocus onClick={() => void navigate({ href: "/inventory" })}>
          {t("bulk.backToAssets")}
        </Button>
      </div>
    </Frame>
  );
}

function Frame({ change, children }: { change: BulkChange; children: ReactNode }) {
  const title = t(`bulk.title.${change}`);
  return (
    <>
      <title>{`${title} · ${t("app.name")}`}</title>
      <h1
        tabIndex={-1}
        className="pb-6 text-[26px] leading-tight font-semibold tracking-tight outline-none"
      >
        {title}
      </h1>
      {children}
    </>
  );
}

function LoadFailed() {
  return <p className="text-sm text-muted-foreground">{t("bulk.loadFailed")}</p>;
}
