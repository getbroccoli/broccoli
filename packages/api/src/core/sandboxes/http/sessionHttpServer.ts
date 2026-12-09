import { createServer, type RequestListener, type Server } from "node:http";

/** An HTTP parser serving authenticated sockets handed in by the slot session transport. */
export function sessionHttpServer(handler: RequestListener): {
  server: Server;
  close: () => Promise<void>;
} {
  const server = createServer(
    {
      headersTimeout: 10_000,
      requestTimeout: 10_000,
      keepAliveTimeout: 65_000,
      connectionsCheckingInterval: 250,
    },
    handler,
  );
  server.on("connect", (_request, socket) => socket.destroy());
  server.on("upgrade", (_request, socket) => socket.destroy());
  // The HTTP server has no listening socket of its own. Start its request-timeout tracking.
  server.emit("listening");
  return {
    server,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
