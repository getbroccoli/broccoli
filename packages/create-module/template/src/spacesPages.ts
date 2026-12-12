import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { PARKING_BOOKING_TYPE } from "./parkingBookingRecordType";
import { PARKING_SPACE_TYPE } from "./parkingRecordType";

const CATALOG = "^0.1.22";

/**
 * The spaces, narrowed by a view, each row opening its space; "New space" adds one in a dialog and
 * opens it.
 */
const spacesPage: AppPageDeclaration = {
  path: "/spaces",
  frame: "app",
  menu: { label: "Spaces", position: 31 },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Parking spaces" },
        children: ["spaces", "newSpaceDialog"],
      },
      spaces: {
        type: "RecordList",
        props: {
          recordType: PARKING_SPACE_TYPE,
          columns: ["label", "holder"],
          order: { field: "label", direction: "ASC" },
          empty: "No parking spaces to show.",
          views: [
            { name: "All spaces" },
            { name: "Mine", filter: [{ field: "holder", isMe: true }] },
          ],
          toolbar: true,
          optionalColumns: ["assignedBy"],
          selection: { $bindState: "/selected/space" },
          selectionField: "label",
        },
        slots: { actions: ["newSpace"] },
        on: {
          select: {
            action: "navigate",
            params: { page: "/spaces/:space", params: { space: { $state: "/selected/space" } } },
          },
        },
        children: [],
      },
      newSpace: {
        type: "Button",
        props: { label: "New space", variant: "primary" },
        on: {
          press: { action: "setState", params: { statePath: "/newSpace/open", value: true } },
        },
        children: [],
      },
      newSpaceDialog: {
        type: "Dialog",
        props: {
          title: "New space",
          open: { $bindState: "/newSpace/open" },
          form: { $bindState: "/newSpace/form" },
        },
        slots: { actions: ["addSpace"] },
        children: ["newSpaceInputs"],
      },
      newSpaceInputs: {
        type: "InputForm",
        props: {
          state: { $bindState: "/newSpace/form" },
          inputs: [
            {
              name: "label",
              label: "Name",
              kind: "text",
              hint: "As on the sign, such as A1.",
            },
          ],
        },
        children: [],
      },
      addSpace: {
        type: "Button",
        props: { label: "Add space", variant: "primary" },
        on: {
          press: {
            action: "call",
            params: {
              name: "acme.parking.addSpace",
              values: { label: { $state: "/newSpace/form/label" } },
              then: {
                navigate: { page: "/spaces/:space", params: { space: { $result: "label" } } },
              },
            },
          },
        },
        children: [],
      },
    },
  },
};

/**
 * One space: its label as the title, its description above tabs of who assigned it, its bookings and
 * its history, its holder in the side column, and one action that books it for today.
 */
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
        props: {
          title: { $state: "/route/space/title" },
          titleField: "label",
        },
        slots: { actions: ["book"], side: ["holder"] },
        children: ["title", "description", "details"],
      },
      book: {
        type: "Button",
        props: { label: "Book for today", variant: "primary" },
        on: {
          press: {
            action: "call",
            params: {
              name: "acme.parking.bookSpace",
              values: { spaceId: { $state: "/route/space/id" } },
            },
          },
        },
        children: [],
      },
      title: {
        type: "RecordForm",
        props: {
          recordType: PARKING_SPACE_TYPE,
          recordId: { $state: "/route/space/id" },
          fields: ["label"],
          state: { $bindState: "/edit/title" },
        },
        on: {
          change: {
            action: "call",
            params: {
              name: "acme.parking.updateSpace",
              values: {
                spaceId: { $state: "/route/space/id" },
                label: { $state: "/edit/title/label" },
              },
              then: {
                navigate: { page: "/spaces/:space", params: { space: { $result: "label" } } },
              },
            },
          },
        },
        children: [],
      },
      description: {
        type: "RecordForm",
        props: {
          recordType: PARKING_SPACE_TYPE,
          recordId: { $state: "/route/space/id" },
          fields: ["description"],
          state: { $bindState: "/edit/description" },
          save: "on_button",
        },
        on: {
          save: {
            action: "call",
            params: {
              name: "acme.parking.updateSpace",
              values: {
                spaceId: { $state: "/route/space/id" },
                description: { $state: "/edit/description/description" },
              },
            },
          },
        },
        children: [],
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
      details: { type: "Tabs", props: {}, children: ["overview", "bookings", "history"] },
      overview: { type: "Tab", props: { label: "Overview" }, children: ["facts"] },
      facts: {
        type: "RecordDetail",
        props: {
          recordType: PARKING_SPACE_TYPE,
          recordId: { $state: "/route/space/id" },
          fields: ["assignedBy"],
        },
        children: [],
      },
      bookings: {
        type: "Tab",
        props: { label: "Bookings", count: true },
        children: ["bookingRows"],
      },
      bookingRows: {
        type: "RecordList",
        props: {
          recordType: PARKING_BOOKING_TYPE,
          columns: ["day", "booker"],
          filter: [{ field: "space", equals: { $state: "/route/space/id" } }],
          order: { field: "day", direction: "DESC" },
          empty: "No bookings yet.",
        },
        children: [],
      },
      history: { type: "Tab", props: { label: "History" }, children: ["spaceHistory"] },
      spaceHistory: {
        type: "History",
        props: { recordType: PARKING_SPACE_TYPE, recordId: { $state: "/route/space/id" } },
        children: [],
      },
    },
  },
};

export const spacesPages = [spacesPage, spacePage];
