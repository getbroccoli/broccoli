import { timeOffWebModule } from "@/features/timeOff";
import { registerWebModule } from "@/lib/modules";

// Every web module, registered once at page load, before the router reads them.
registerWebModule(timeOffWebModule);
