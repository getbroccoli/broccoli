import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { onTestFinished } from "vitest";

/** Stands in for a runner's `ingress.sock`: every byte a connection sends comes back. */
export async function listenForEcho(socketPath: string) {
  const peers: Socket[] = [];
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    peers.push(socket);
    socket.pipe(socket, { end: false });
  });
  server.listen(socketPath);
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    for (const peer of peers) peer.destroy();
    await closed;
  });
}
