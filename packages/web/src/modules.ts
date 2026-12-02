import { registerTimeOff } from "@/features/timeOff";

// Every web module adds its parts once at page load, before the router reads them.
registerTimeOff();
