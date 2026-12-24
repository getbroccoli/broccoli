import { createContext } from "react";

import type { Crumb } from "@/shell";

/** The pages above the open module page, outermost first; none by default. */
export const PageTrail = createContext<Crumb[]>([]);
