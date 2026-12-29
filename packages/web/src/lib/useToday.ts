import { useEffect, useState } from "react";
import { companyToday } from "@getbroccoli/web-sdk/terms";

import { onNewDay } from "@/lib/onNewDay";

/** Today's date in London, which moves on in a page left open past midnight. */
export function useToday(): string {
  const [today, setToday] = useState(companyToday);
  useEffect(() => onNewDay(() => setToday(companyToday())), []);
  return today;
}
