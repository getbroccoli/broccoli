import {
  WEB_SDK_VERSION,
  type WebModuleDefinition,
  type WebModuleParts,
} from "@getbroccoli/web-sdk/module";
import { satisfies } from "semver";

import {
  CORE_PERSON_TAB_IDS,
  employmentTermsParts,
  personCacheParts,
  personHistoryParts,
  personRemovalParts,
  personTabs,
} from "@/features/employees";
import { agentParts } from "@/features/mcpAgents";
import { historyCauses } from "@/features/records";
import { termsSettingsParts } from "@/features/settings";
import { setupParts } from "@/features/setup";
import { approvalPreviews } from "@/features/tasks";
import { todayCards } from "@/features/today";
import { appMenuItems, settingsMenuItems } from "@/shell";

/**
 * Adds each definition's parts to the app's extension points, in the definitions' order, once
 * `checkWebModules` passes them all.
 */
export function addWebModules(definitions: readonly WebModuleDefinition[]): void {
  checkWebModules(definitions);
  for (const { id, parts } of definitions) {
    for (const key of Object.keys(EXTENSION_POINTS) as (keyof Parts)[]) {
      const part = parts[key];
      if (part !== undefined) addPart(key, id, part);
    }
  }
}

/**
 * Refuses two definitions with one id, a person tab the panel already has, or one built for
 * another web SDK.
 */
export function checkWebModules(definitions: readonly WebModuleDefinition[]): void {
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
  checkNoLegacyPersonOverview(definitions);
  checkPersonTabIds(definitions);
}

/**
 * Refuses a module built against an older web SDK that still adds a person's overview: this app
 * would otherwise run it without that part, which reads as a missing screen rather than a refusal.
 */
function checkNoLegacyPersonOverview(definitions: readonly WebModuleDefinition[]): void {
  const legacy = definitions.find(({ parts }) => "personOverview" in parts);
  if (legacy !== undefined) {
    throw new Error(
      `The web module ${legacy.id} adds a person overview, which this web SDK no longer takes; it adds person tabs instead`,
    );
  }
}

/** Refuses a module's tab whose id the panel already has, a core tab's or another module's. */
function checkPersonTabIds(definitions: readonly WebModuleDefinition[]): void {
  const taken = new Set<string>(CORE_PERSON_TAB_IDS);
  for (const { id, parts } of definitions) {
    for (const tab of parts.personTabs ?? []) {
      if (taken.has(tab.id)) {
        throw new Error(
          `The web module ${id} adds the person tab ${tab.id}, which the panel already has`,
        );
      }
      taken.add(tab.id);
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
  personTabs,
  personRemoval: personRemovalParts,
  personCache: personCacheParts,
  personHistory: personHistoryParts,
  employmentTerms: employmentTermsParts,
  termsSettings: termsSettingsParts,
  historyCauses,
  today: todayCards,
  setup: setupParts,
  agent: agentParts,
  approvalPreviews,
};

function addPart<Key extends keyof Parts>(key: Key, moduleId: string, part: Parts[Key]): void {
  EXTENSION_POINTS[key].add(moduleId, part);
}
