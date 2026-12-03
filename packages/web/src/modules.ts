import { addWebModules } from "@/addWebModules";
import { timeOffWebModule } from "@/features/timeOff";
import { mountModulePages } from "@/mountModulePages";

const webModules = [timeOffWebModule];

// Every web module adds its parts and pages once at page load, before the router reads them.
addWebModules(webModules);

export const routeTree = mountModulePages(webModules);

export const moduleCaches = webModules.flatMap(({ cache }) => cache ?? []);
