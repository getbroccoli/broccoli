import { RunDetails } from "./RunDetails";
import { RunList } from "./RunList";

type Props = {
  processKey: string;
  /** The run picked; empty for the list. */
  runId: string;
  onOpen: (runId: string) => void;
};

/** The process's runs, or the one picked. */
export function RunsTab({ processKey, runId, onOpen }: Props) {
  return runId ? (
    <RunDetails runId={runId} onBack={() => onOpen("")} />
  ) : (
    <RunList processKey={processKey} onOpen={onOpen} />
  );
}
