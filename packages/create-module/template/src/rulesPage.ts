import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { RULES_ID } from "./parkingRules";
import { PARKING_RULES_TYPE } from "./parkingRulesRecordType";

const CATALOG = "^0.1.7";

/** The module's one settings row, saved with a button because saving it changes what the module does. */
export const rulesPage: AppPageDeclaration = {
  path: "/parking-rules",
  frame: "app",
  menu: { label: "Parking rules", position: 32 },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Parking rules" }, children: ["rules"] },
      rules: {
        type: "RecordForm",
        props: {
          recordType: PARKING_RULES_TYPE,
          recordId: RULES_ID,
          fields: ["askToConfirm"],
          state: { $bindState: "/edit/rules" },
          save: "on_button",
          hints: {
            askToConfirm: "When on, the new holder gets a task to confirm the space.",
          },
        },
        on: {
          save: {
            action: "call",
            params: {
              name: "acme.parking.saveRules",
              values: {
                rulesId: RULES_ID,
                askToConfirm: { $state: "/edit/rules/askToConfirm" },
              },
            },
          },
        },
        children: [],
      },
    },
  },
};
