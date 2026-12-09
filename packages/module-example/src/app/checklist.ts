import type { ManualProcessDeclaration, PageDeclaration } from "@getbroccoli/sdk/processes";

/** An asset's items as a checklist, opened at the asset's address; no menu entry. */
export const checklistProcess: ManualProcessDeclaration = {
  key: "checklist",
  trigger: { kind: "manual", visibility: ["in_app"] },
  subject: { recordType: "acme.example.Asset" },
  steps: [{ key: "checklist", kind: "page", page: "checklist" }],
};

const ASSET = { $state: "/run/subject" };

const ITEMS = {
  recordType: "acme.example.Item",
  columns: ["reference", "points", "assignee"],
  checkField: "done",
};

/** The asset's points done, its open items, its done ones folded, and its items newest first. */
export const checklistPage: PageDeclaration = {
  id: "checklist",
  title: "Checklist",
  catalog: "^0.1.7",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Checklist" },
        children: ["progress", "open", "done", "latest"],
      },
      progress: {
        type: "Progress",
        props: {
          recordType: "acme.example.Asset",
          recordId: ASSET,
          done: "pointsDone",
          total: "pointsTotal",
        },
        children: [],
      },
      open: { type: "Section", props: { title: "Items" }, children: ["openList"] },
      openList: {
        type: "RecordList",
        props: {
          ...ITEMS,
          filter: [
            { field: "asset", equals: ASSET },
            { field: "status", in: ["planned", "active"] },
          ],
        },
        children: [],
      },
      done: {
        type: "RecordList",
        props: {
          ...ITEMS,
          filter: [
            { field: "asset", equals: ASSET },
            { field: "status", equals: "done" },
          ],
          fold: { title: "Done" },
        },
        children: [],
      },
      latest: { type: "Section", props: { title: "Latest items" }, children: ["latestList"] },
      latestList: {
        type: "RecordList",
        props: {
          recordType: "acme.example.Item",
          columns: ["reference", "date", "status"],
          filter: [{ field: "asset", equals: ASSET }],
          order: { field: "date", direction: "DESC" },
        },
        children: [],
      },
    },
  },
};
