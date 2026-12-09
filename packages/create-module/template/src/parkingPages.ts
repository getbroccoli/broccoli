import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { PARKING_SPACE_TYPE } from "./parkingRecordType";

const CATALOG = "^0.1.7";

/** The parking spaces, opened from the app menu; a row opens its space. */
const spacesPage: AppPageDeclaration = {
  path: "/spaces",
  frame: "app",
  menu: { label: "Spaces", position: 31 },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Parking spaces" }, children: ["spaces"] },
      spaces: {
        type: "RecordList",
        props: {
          recordType: PARKING_SPACE_TYPE,
          columns: ["label", "holder"],
          order: { field: "label", direction: "ASC" },
          selection: { $bindState: "/selected/space" },
          selectionField: "label",
        },
        on: {
          select: {
            action: "navigate",
            params: { page: "/spaces/:space", params: { space: { $state: "/selected/space" } } },
          },
        },
        children: [],
      },
    },
  },
};

/** One space, found by its label, with its holder in a form that saves each change at once. */
const spacePage: AppPageDeclaration = {
  path: "/spaces/:space",
  frame: "app",
  params: { space: { recordType: PARKING_SPACE_TYPE, field: "label" } },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: { $state: "/route/space/title" }, subtitle: "Parking space" },
        children: ["holder"],
      },
      holder: {
        type: "RecordForm",
        props: {
          recordType: PARKING_SPACE_TYPE,
          recordId: { $state: "/route/space/id" },
          fields: ["holder"],
          state: { $bindState: "/edit/holder" },
        },
        on: {
          change: {
            action: "call",
            params: {
              name: "acme.parking.assignSpace",
              values: {
                spaceId: { $state: "/route/space/id" },
                holder: { $state: "/edit/holder/holder" },
              },
            },
          },
        },
        children: [],
      },
    },
  },
};

export const parkingPages = [spacesPage, spacePage];
