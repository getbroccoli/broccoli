import { useQuery } from "@getbroccoli/web-sdk/data";
import { notFound, useParams } from "@getbroccoli/web-sdk/router";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { LabelsDocument } from "../__generated__/graphql";
import { assetIds, assetLabels } from "../labels";

import { LabelsView } from "./LabelsView";
import { LoadFailed } from "./LoadFailed";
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
