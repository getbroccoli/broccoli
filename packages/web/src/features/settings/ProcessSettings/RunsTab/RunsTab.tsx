import { useState } from "react";

import { RunDetails } from "./RunDetails";
import { RunList } from "./RunList";

type Props = {
  processKey: string;
};

/** The process's runs, or the one picked. */
export function RunsTab({ processKey }: Props) {
  const [runId, setRunId] = useState<string | null>(null);
  return runId ? (
    <RunDetails runId={runId} onBack={() => setRunId(null)} />
  ) : (
    <RunList processKey={processKey} onOpen={setRunId} />
  );
}
