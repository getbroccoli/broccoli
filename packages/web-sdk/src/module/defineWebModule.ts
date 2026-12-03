import type { Icon } from "@phosphor-icons/react";
import type { LinkProps } from "@tanstack/react-router";

import type { AgentPart } from "../agents";
import type { PersonCachePart, PersonHistoryPart, PersonOverviewPart } from "../people";
import type { HistoryCausesPart } from "../records";
import type { SetupPart } from "../setup";
import type { EmploymentTermsPart, TermsSettingsPart } from "../terms";
import type { TodayCardsPart } from "../today";

/** Types a web module's definition, which the app's module list adds to the app's extension points. */
export function defineWebModule(definition: WebModuleDefinition): WebModuleDefinition {
  return definition;
}

/** A module's web part: what it adds to the app, by extension point. */
export interface WebModuleDefinition {
  /** The server module's id, as `enabledModules` names it. */
  id: string;
  parts: WebModuleParts;
}

/** A module's part of each extension point the app offers; each is optional. */
export interface WebModuleParts {
  /** Items in the app menu, after the built-in ones. */
  appMenu?: MenuItem[];
  /** Items in Settings' Areas menu, after Terms. */
  settingsMenu?: MenuItem[];
  personOverview?: PersonOverviewPart;
  personCache?: PersonCachePart;
  personHistory?: PersonHistoryPart;
  employmentTerms?: EmploymentTermsPart;
  termsSettings?: TermsSettingsPart;
  /** Read whether the build runs the module or not: what it wrote stays readable. */
  historyCauses?: HistoryCausesPart;
  today?: TodayCardsPart;
  setup?: SetupPart;
  agent?: AgentPart;
}

/** A module's item in a menu. */
export interface MenuItem {
  to: LinkProps["to"];
  label: string;
  icon?: Icon;
}
