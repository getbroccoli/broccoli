import type { ListenOptions, Server } from "node:net";

/** Binds a slot listener and rejects startup if its address is unavailable. */
export function listenOnSlot(server: Server, target: ListenOptions): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(target, () => {
      server.off("error", reject);
      resolve();
    });
  });
}
