import {
  WEB_SDK_VERSION,
  type WebModuleDefinition,
  type WebModuleParts,
} from "@getbroccoli/web-sdk/module";
import { satisfies } from "semver";

import {
  employmentTermsParts,
  personCacheParts,
  personHistoryParts,
  personOverviewParts,
} from "@/features/employees";
import { agentParts } from "@/features/mcpAgents";
import { historyCauses } from "@/features/records";
import { termsSettingsParts } from "@/features/settings";
import { setupParts } from "@/features/setup";
import { todayCards } from "@/features/today";
import { appMenuItems, settingsMenuItems } from "@/shell";

/**
 * Adds each definition's parts to the app's extension points, in the definitions' order; two
 * definitions with one id, or one built for another web SDK, are refused before any part is added.
 */
export function addWebModules(definitions: readonly WebModuleDefinition[]): void {
  const ids = definitions.map(({ id }) => id);
  const duplicate = ids.find((id, index) => ids.indexOf(id) !== index);
  if (duplicate !== undefined) {
    throw new Error(`The web module ${duplicate} is defined twice`);
  }
  const incompatible = definitions.find(
    ({ webSdkRange }) => !satisfies(WEB_SDK_VERSION, webSdkRange),
  );
  if (incompatible !== undefined) {
    throw new Error(
      `The web module ${incompatible.id} was built for web SDK ${incompatible.webSdkRange}, but this app has web SDK ${WEB_SDK_VERSION}.`,
    );
  }
  for (const { id, parts } of definitions) {
    for (const key of Object.keys(EXTENSION_POINTS) as (keyof Parts)[]) {
      const part = parts[key];
      if (part !== undefined) addPart(key, id, part);
    }
  }
}

type Parts = Required<WebModuleParts>;

/** The extension point each part goes to, typed by the part it takes. */
const EXTENSION_POINTS: {
  [Key in keyof Parts]: { add: (moduleId: string, part: Parts[Key]) => void };
} = {
  appMenu: appMenuItems,
  settingsMenu: settingsMenuItems,
  personOverview: personOverviewParts,
  personCache: personCacheParts,
  personHistory: personHistoryParts,
  employmentTerms: employmentTermsParts,
  termsSettings: termsSettingsParts,
  historyCauses,
  today: todayCards,
  setup: setupParts,
  agent: agentParts,
};

function addPart<Key extends keyof Parts>(key: Key, moduleId: string, part: Parts[Key]): void {
  EXTENSION_POINTS[key].add(moduleId, part);
}
