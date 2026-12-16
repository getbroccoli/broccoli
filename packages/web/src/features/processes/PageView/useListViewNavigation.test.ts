import { expect, it } from "vitest";

import { clearedListSearch } from "./listViewBrowser";
import type { ListSearch } from "./listQueryOf";
import { useListViewNavigation } from "./useListViewNavigation";

it("cancels a pending chip save before resetting the view", async () => {
  const pendingSave = Promise.withResolvers<void>();
  let cleared = false;
  const navigations: ListSearch[] = [];
  const navigation = useListViewNavigation({
    enabled: true,
    userId: "user-1",
    listId: "jobs",
    openSlug: "planned-jobs",
    search: {},
    viewsPending: false,
    viewsFailed: false,
    browser: {
      writeLayout: () => {},
      writeFolded: () => {},
      clearFolded: () => {},
      clear: () => {
        cleared = true;
      },
    },
    navigate: (patch) => navigations.push(patch),
    cancelPendingSaves: () => pendingSave.promise,
  });

  const resetting = navigation.resetView();

  expect(navigations).toEqual([]);
  expect(cleared).toBe(false);
  pendingSave.resolve();
  await resetting;

  expect(navigations).toEqual([clearedListSearch()]);
  expect(cleared).toBe(true);
});
