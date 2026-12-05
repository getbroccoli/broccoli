import { connect, createServer, type Socket } from "node:net";

export interface SlotIngress {
  /** Opens or closes to match `isReady()`; a `close()` while it reads wins, so a stale read never reopens. */
  refresh(): Promise<void>;
  /** Destroys every browser connection now and refuses new ones until a later refresh finds the run ready. */
  close(): void;
  /** Stops listening. */
  stop(): Promise<void>;
}

/**
 * Live's side of a slot's ingress: while open, each browser connection on `port` is piped,
 * unparsed, to the runner's `ingress.sock`. It starts closed, so a browser connection closes
 * without a byte until a refresh finds a ready run in the slot.
 */
export async function startSlotIngress({
  port,
  host,
  socketPath,
  isReady,
}: {
  port: number;
  host?: string;
  socketPath: string;
  /** Whether live has the slot's run as ready, read from its database. */
  isReady: () => Promise<boolean>;
}): Promise<SlotIngress & { port: number }> {
  let isOpen = false;
  /** Bumped by every close, so a refresh that read before it never opens. */
  let closes = 0;
  const browsers = new Set<Socket>();
  const server = createServer((browser) => {
    if (!isOpen) {
      browser.destroy();
      return;
    }
    pipeBothWays(browser, connect(socketPath));
    browsers.add(browser);
    browser.on("close", () => browsers.delete(browser));
  });
  const close = () => {
    closes++;
    isOpen = false;
    for (const browser of browsers) browser.destroy();
  };
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  return {
    port: typeof address === "object" && address ? address.port : port,
    refresh: async () => {
      const closesBefore = closes;
      const ready = await isReady();
      if (closes !== closesBefore) return;
      if (ready) isOpen = true;
      else close();
    },
    close,
    stop: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        close();
      }),
  };
}

/** Pipes `a` and `b` into each other; an error or close on either side destroys both. */
function pipeBothWays(a: Socket, b: Socket): void {
  a.pipe(b).pipe(a);
  for (const [one, other] of [
    [a, b],
    [b, a],
  ] as const) {
    one.on("error", () => other.destroy());
    one.on("close", () => other.destroy());
  }
}
