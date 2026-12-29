import { useQuery } from "@getbroccoli/web-sdk/data";
import { notFound } from "@getbroccoli/web-sdk/router";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { InventorySetupDocument, type InventorySetupQuery } from "../__generated__/graphql";
import { t } from "../i18n";

import { SetupWizard } from "./SetupWizard";

/** Inventory's setup, for whoever may add models; the app's not-found view for anyone else. */
export function SetupPage() {
  const { data, previousData, loading, refetch, fetchMore } = useQuery(InventorySetupDocument, {
    // Setup data: another admin may have added models or finished since this was last read.
    fetchPolicy: "network-only",
  });
  // A save drops the records read here, and the wizard keeps its place while they are read again.
  const setup = data ?? previousData;
  if (!setup) {
    return loading ? (
      <Skeleton className="h-96 rounded-xl" />
    ) : (
      <p className="text-sm text-muted-foreground">{t("inventorySetup.loadFailed")}</p>
    );
  }
  if (!setup.recordTypes.some((type) => type.recordType === "inventory.Model" && type.canCreate))
    throw notFound();

  /** Reads the models after the first page, so each one the company has shows as added. */
  const readAllModels = async () => {
    let { pageInfo } = setup.models;
    while (pageInfo.hasNextPage) {
      const { data: next } = await fetchMore({
        variables: { after: pageInfo.endCursor },
        updateQuery: withMoreModels,
      });
      if (!next) return;
      ({ pageInfo } = next.models);
    }
  };
  return (
    <SetupWizard
      setup={setup}
      onPick={() => void readAllModels().catch(() => undefined)}
      onImported={() => void refetch().catch(() => undefined)}
    />
  );
}

function withMoreModels(
  previous: InventorySetupQuery,
  { fetchMoreResult }: { fetchMoreResult: InventorySetupQuery },
): InventorySetupQuery {
  const { models } = fetchMoreResult;
  return {
    ...previous,
    models: { ...models, edges: [...previous.models.edges, ...models.edges] },
  };
}
