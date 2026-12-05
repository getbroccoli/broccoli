import { connect, createServer, type Socket } from "node:net";

export interface SlotIngress {
  /** Lets browser connections through to the runner's ingress socket. */
  open(): void;
  /** Destroys every browser connection now and refuses new ones until `open()`. */
  close(): void;
  /** Stops listening. */
  stop(): Promise<void>;
}

/**
 * Live's side of a slot's ingress: while open, each browser connection on `port` is piped,
 * unparsed, to the runner's `ingress.sock`. It starts closed, so a browser connection closes
 * without a byte until live has a ready run in the slot.
 */
export async function startSlotIngress({
  port,
  host,
  socketPath,
}: {
  port: number;
  host?: string;
  socketPath: string;
}): Promise<SlotIngress & { port: number }> {
  let isOpen = false;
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
    open: () => {
      isOpen = true;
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
