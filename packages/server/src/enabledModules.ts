import type { EnabledModules } from "@broccoli/api";

// shortcut: switch a module off only on a fresh database; its runs, tasks and job schedules from earlier stay behind. Handle them when modules switch at runtime.
export const ENABLED_MODULES: EnabledModules = { timeOff: true };
