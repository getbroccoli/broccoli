import { useReactiveVar } from "@apollo/client/react";
import { TableRevisionProvider } from "@getbroccoli/web-sdk/data";
import type { ReactNode } from "react";

import { recordListsRevision } from "./liveRecords";

export function LiveTables({ children }: { children: ReactNode }) {
  const revision = useReactiveVar(recordListsRevision);
  return <TableRevisionProvider value={revision}>{children}</TableRevisionProvider>;
}
