import { connect, createServer, type Server, type Socket } from "node:net";

/** Browser traffic moves a sandbox's last use at most this often. */
export const ACTIVITY_THROTTLE_MS = 60_000;

/** Browser connections a slot relays at once, so one slot can't spend live's descriptors. */
export const MAX_BROWSER_CONNECTIONS = 256;

export interface SlotIngress {
  /**
   * Opens or closes to match `isReady()`, closing when it fails; a `close()` while it reads wins,
   * so a stale read never reopens.
   */
  refresh(signal?: AbortSignal): Promise<void>;
  /** Destroys every browser connection now and refuses new ones until a later refresh finds the run ready. */
  close(): void;
  /** Stops listening. */
  stop(): Promise<void>;
}

/**
 * Live's side of a slot's ingress: while open, each browser connection on `port` is piped,
 * unparsed, to the runner's ingress. It starts closed, so a browser connection closes
 * without a byte until a refresh finds a ready run in the slot.
 */
export async function startSlotIngress({
  port,
  host,
  socketPath,
  target,
  isReady,
  onActivity = () => Promise.resolve(),
  onConnectionReplaced = () => {},
  maxConnections = MAX_BROWSER_CONNECTIONS,
}: {
  port: number;
  host?: string;
  /** Whether live has the slot's run as ready, read from its database. */
  isReady: (signal?: AbortSignal) => Promise<boolean>;
  /** Called on a new browser connection and on its data, at most once a minute; must not reject. */
  onActivity?: () => Promise<void>;
  /** Called when a new connection replaces the least recently active one, at most once a minute. */
  onConnectionReplaced?: () => void;
  /**
   * Past it, a new connection replaces the least recently active one, as a proxy's idle keep-alive
   * connections would otherwise hold every place; tests pass a small one.
   */
  maxConnections?: number;
} & (
  | { socketPath: string; target?: never }
  | { socketPath?: never; target: { host: string; port: number } }
)): Promise<SlotIngress & { port: number }> {
  let isOpen = false;
  let lastActivity = -Infinity;
  const noteActivity = () => {
    if (Date.now() - lastActivity < ACTIVITY_THROTTLE_MS) return;
    lastActivity = Date.now();
    void onActivity();
  };
  /** Bumped by every close and refresh, so a read that a later one overtook never decides. */
  let generation = 0;
  const browsers = browserConnections(maxConnections, onConnectionReplaced);
  const server = createServer((browser) => {
    if (!isOpen) {
      browser.destroy();
      return;
    }
    browsers.add(browser);
    pipeBothWays(browser, target ? connect(target) : connect(socketPath));
    noteActivity();
    browser.on("data", noteActivity);
  });
  const close = () => {
    generation++;
    isOpen = false;
    browsers.destroyAll();
  };
  const listenerPort = await listenOn(server, port, host);
  return {
    port: listenerPort,
    refresh: async (signal) => {
      const read = ++generation;
      const ready = await isReady(signal).catch((error: unknown) => {
        // A failed read closes, so live never forwards on a decision it could not recheck.
        if (read === generation) close();
        throw error;
      });
      if (read !== generation) return;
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

/**
 * A slot's open browser connections, the least recently active first, as data moves one to the
 * end; past `max`, a new one replaces the first, reported at most once a minute.
 */
function browserConnections(max: number, onReplaced: () => void) {
  const browsers = new Set<Socket>();
  let lastReplaced = -Infinity;
  const moveToEnd = (browser: Socket) => {
    browsers.delete(browser);
    browsers.add(browser);
  };
  const replaceLeastRecentlyActive = () => {
    const [stalest] = browsers;
    browsers.delete(stalest!);
    stalest!.destroy();
    if (Date.now() - lastReplaced < ACTIVITY_THROTTLE_MS) return;
    lastReplaced = Date.now();
    onReplaced();
  };
  return {
    add: (browser: Socket) => {
      if (browsers.size >= max) replaceLeastRecentlyActive();
      browsers.add(browser);
      browser.on("data", () => moveToEnd(browser));
      browser.on("close", () => browsers.delete(browser));
    },
    destroyAll: () => {
      for (const browser of browsers) browser.destroy();
    },
  };
}

/** Binds the server, rejecting if the port is taken. */
function listenOn(server: Server, port: number, host: string | undefined): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    server.once("error", reject).listen(port, host, () => {
      server.off("error", reject);
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : port);
    });
  });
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
