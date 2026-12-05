import { connect, createServer, type Socket } from "node:net";

/**
 * Live's side of a slot's ingress: each browser connection on `port` is piped, unparsed, to the
 * runner's `ingress.sock`. A refused socket closes the browser's connection.
 */
export async function startSlotIngress({
  port,
  socketPath,
}: {
  port: number;
  socketPath: string;
}): Promise<{ close(): Promise<void> }> {
  const open = new Set<Socket>();
  const server = createServer((browser) => {
    const runner = connect(socketPath);
    pipeBothWays(browser, runner);
    open.add(browser);
    browser.on("close", () => open.delete(browser));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, () => {
      server.off("error", reject);
      resolve();
    });
  });
  return {
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        for (const socket of open) socket.destroy();
      }),
  };
}

/** Pipes `a` and `b` into each other; an error or close on either side destroys both. */
export function pipeBothWays(a: Socket, b: Socket): void {
  a.pipe(b).pipe(a);
  for (const [one, other] of [
    [a, b],
    [b, a],
  ] as const) {
    one.on("error", () => other.destroy());
    one.on("close", () => other.destroy());
  }
}
