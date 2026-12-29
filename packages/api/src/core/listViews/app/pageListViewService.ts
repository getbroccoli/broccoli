import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { PageArgs } from "@getbroccoli/sdk/db";
import { publicRecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  fieldFilterOf,
  fieldsLeftOpen,
  hasFilterBar,
  listQueryOf,
  pageListWithViews,
  portFilterOf,
  recordFilterFields,
  resolveListViewTabs,
  savedViewListId,
} from "@getbroccoli/web-sdk/pages";

import type { AppPageService } from "../../appPages";
import type { ReadLabels, RecordListPage, RecordPortService } from "../../records";
import { userIdOf } from "./listViewProblems";
import type { ListViewService } from "./listViewService";

export interface PageListViewService {
  /** The caller's visible saved view names in tab order, without browser-local changes. */
  names: (ctx: SecurityContext, path: string) => Promise<string[]>;
  /** Reads a page of records only when one visible tab matches the name. */
  recordsInView: (
    ctx: SecurityContext,
    path: string,
    name: string,
    args: PageArgs & { fields?: readonly string[] | null },
  ) => Promise<RecordListPage>;
}

export interface PageListViewDependencies {
  listViews: ListViewService;
  pages: AppPageService;
  records: RecordPortService;
  readLabels: ReadLabels;
  logger: Logger;
}

export function createPageListViewService(
  dependencies: PageListViewDependencies,
): PageListViewService {
  const { records, logger } = dependencies;
  return {
    async names(ctx, path) {
      const page = await open(dependencies, ctx, path);
      return page?.tabs.map(({ name }) => name) ?? [];
    },
    async recordsInView(ctx, path, name, args) {
      const page = await open(dependencies, ctx, path);
      const wanted = name.trim().toLowerCase();
      const matches = page?.tabs.filter((tab) => tab.name.trim().toLowerCase() === wanted) ?? [];
      const [tab] = matches;
      if (!page || !tab || matches.length > 1) {
        const error =
          matches.length > 1
            ? new ApplicationError(
                "CONFLICT",
                "More than one visible view has this name. Rename one on the page.",
              )
            : new ApplicationError(
                "NOT_FOUND",
                "No visible view with this name. Check pageListViews for this path.",
              );
        logger.warn(
          { userId: userIdOf(ctx), recordType: page?.recordType, code: error.code },
          "List view lookup refused",
        );
        throw error;
      }
      const query = listQueryOf(
        { view: tab.slug, sort: tab.row?.layout?.sort },
        page.list,
        page.fields,
        page.chipFields,
        { tabs: page.tabs },
      );
      const filter = [
        ...query.filter.map(portFilterOf),
        ...query.searchFilters.flatMap((chip) => fieldFilterOf(chip) ?? []),
      ];
      return records.listRecords(ctx, page.recordType, { ...args, filter, order: query.order });
    },
  };
}

async function open(
  { listViews, pages, records, readLabels, logger }: PageListViewDependencies,
  ctx: SecurityContext,
  path: string,
) {
  const userId = userIdOf(ctx);
  const page = await pages.open(ctx, path);
  const list = page && pageListWithViews(page.spec, page.state);
  if (!page || !list) return null;
  const types = await records.listRecordTypes(ctx);
  const type = types.find(({ recordType }) => publicRecordType(recordType) === list.recordType);
  if (!type) return null;

  const rows = await listViews.list(ctx, savedViewListId(page, page.address, list.recordType));
  const fields = type.fields.map((field) => ({
    ...field,
    kind: field.kind.toUpperCase(),
    sortable: field.sortable ?? false,
  }));
  const openFields = fieldsLeftOpen(fields, list.filter);
  const labels = openFields.some(({ kind }) => kind === "LABELS")
    ? await readLabels(ctx, { includeArchived: true })
    : [];
  const chipFields = recordFilterFields(
    openFields,
    labels.map(({ id, name }) => ({ id, label: name })),
    () => [],
  );
  const tabs = resolveListViewTabs(list.views ?? [], rows, chipFields, hasFilterBar(list));
  logger.debug(
    { userId, recordType: list.recordType, viewCount: tabs.length },
    "Page list views resolved",
  );
  return { list, recordType: type.recordType, fields, chipFields, tabs };
}
