import type { GraphqlDeadline, SandboxSlot } from "../domain";

/** How live reaches a slot runner's readouts: a Unix socket on self-hosted, its own on managed. */
export interface ReadoutTransport {
  /** The runner's answer; rejects when the runner can't be reached, is late or answers too much. */
  get(path: string, signal?: AbortSignal): Promise<{ status: number; body: unknown }>;
  /** The agent slot can also relay one GraphQL operation through its current child. */
  postGraphql?(
    runId: string,
    payload: string,
    deadline: GraphqlDeadline,
  ): Promise<{ status: number; body: unknown }>;
}

/** The slots whose runner live can read from; a slot without one has nothing to read. */
export interface SlotReadouts {
  transportFor(slot: SandboxSlot): ReadoutTransport | null;
}
