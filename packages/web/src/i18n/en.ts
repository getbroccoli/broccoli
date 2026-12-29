import { sharedEn } from "@getbroccoli/web-sdk/i18n";

import { actingAsEn } from "./en/actingAs";
import { appEn } from "./en/app";
import { appPagesEn } from "./en/appPages";
import { authEn } from "./en/auth";
import { bankDetailsEn } from "./en/bankDetails";
import { demoEn } from "./en/demo";
import { documentsEn } from "./en/documents";
import { externalAgentsEn } from "./en/externalAgents";
import { filtersEn } from "./en/filters";
import { holidaysEn } from "./en/holidays";
import { importsEn } from "./en/imports";
import { invitesEn } from "./en/invites";
import { labelsEn } from "./en/labels";
import { mcpAgentsEn } from "./en/mcpAgents";
import { navEn } from "./en/nav";
import { notFoundEn } from "./en/notFound";
import { peopleEn } from "./en/people";
import { permissionCheckEn } from "./en/permissionCheck";
import { permissionsEn } from "./en/permissions";
import { processBuilderEn } from "./en/processBuilder";
import { processesEn } from "./en/processes";
import { processPreviewEn } from "./en/processPreview";
import { processRunsEn } from "./en/processRuns";
import { publicProcessesEn } from "./en/publicProcesses";
import { recordsEn } from "./en/records";
import { requestsEn } from "./en/requests";
import { sandboxEn } from "./en/sandbox";
import { settingsEn } from "./en/settings";
import { settingsCustomFieldsEn } from "./en/settingsCustomFields";
import { settingsDocumentsEn } from "./en/settingsDocuments";
import { settingsModulesEn } from "./en/settingsModules";
import { settingsProcessesEn } from "./en/settingsProcesses";
import { setupEn } from "./en/setup";
import { setupWhoEn } from "./en/setupWho";
import { studioEn } from "./en/studio";
import { tasksEn } from "./en/tasks";
import { termsEn } from "./en/terms";
import { testPermissionsEn } from "./en/testPermissions";
import { todayEn } from "./en/today";
import { companyEn } from "./en/company";
import { workspaceEn } from "./en/workspace";

/** English copy: the web SDK's shared copy, and the app's own, one file per key prefix under `en/`. Every user-facing string is read through `t()`. */
export const en = {
  ...sharedEn,
  ...appEn,
  ...authEn,
  ...actingAsEn,
  ...setupEn,
  ...setupWhoEn,
  ...importsEn,
  ...externalAgentsEn,
  ...mcpAgentsEn,
  ...companyEn,
  ...workspaceEn,
  ...navEn,
  ...demoEn,
  ...sandboxEn,
  ...studioEn,
  ...peopleEn,
  ...bankDetailsEn,
  ...filtersEn,
  ...documentsEn,
  ...holidaysEn,
  ...invitesEn,
  ...labelsEn,
  ...recordsEn,
  ...tasksEn,
  ...notFoundEn,
  ...processesEn,
  ...processBuilderEn,
  ...processPreviewEn,
  ...processRunsEn,
  ...requestsEn,
  ...appPagesEn,
  ...publicProcessesEn,
  ...settingsEn,
  ...permissionCheckEn,
  ...settingsCustomFieldsEn,
  ...settingsDocumentsEn,
  ...settingsModulesEn,
  ...settingsProcessesEn,
  ...permissionsEn,
  ...testPermissionsEn,
  ...termsEn,
  ...todayEn,
} as const;
