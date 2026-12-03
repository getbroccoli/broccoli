import { addWebModules } from "@/addWebModules";
import { timeOffWebModule } from "@/features/timeOff";

// Every web module adds its parts once at page load, before the router reads them.
addWebModules([timeOffWebModule]);
