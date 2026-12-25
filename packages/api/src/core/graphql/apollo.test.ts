import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { setImmediate } from "node:timers/promises";
import express from "express";
import { parse } from "graphql";
import { expect, it, onTestFinished } from "vitest";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";

import { createLogger, OWNER } from "#test/support";
import { createSchema, type GraphqlApi, startGraphqlApi, stopAfterResponse } from "./apollo";

const release = { buildId: "approved-build", releaseId: "release-attempt" };

it("hands off the committed release once after sending the GraphQL response", async () => {
  const http = await postMutation((context) => {
    stopAfterResponse(context, release);
    return true;
  });

  expect(await (await http.response).json()).toEqual({ data: { handoff: true } });
  await http.closed;
  expect(http.stops).toEqual([{ request: release, completed: true }]);
});

it("completes the release response when the stop callback throws synchronously", async () => {
  const http = await postMutation(
    (context) => {
      stopAfterResponse(context, release);
      return true;
    },
    {
      onStop: () => {
        throw new Error("Stop failed");
      },
    },
  );

  const response = await http.response;
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: { handoff: true } });
  await http.closed;
  expect(http.stops).toEqual([{ request: release, completed: true }]);
});

it.each(["before", "after"] as const)(
  "hands off once when the client disconnects %s the resolver registers the release",
  async (timing) => {
    const entered = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const resolved = Promise.withResolvers<void>();
    const http = await postMutation(async (context) => {
      entered.resolve();
      try {
        if (timing === "after") stopAfterResponse(context, release);
        await resume.promise;
        if (timing === "before") stopAfterResponse(context, release);
        return true;
      } finally {
        resolved.resolve();
      }
    });

    try {
      await entered.promise;
      expect(http.stops).toEqual([]);
      http.abort();
      await expect(http.response).rejects.toMatchObject({ name: "AbortError" });
      await http.closed;
      if (timing === "before") expect(http.stops).toEqual([]);
      resume.resolve();
      await resolved.promise;
      expect(http.stops).toEqual([{ request: release, completed: true }]);
    } finally {
      resume.resolve();
    }
  },
);

it("hands off after the response of the agent call that ran the mutation", async () => {
  const http = await postMutation(
    (context) => {
      stopAfterResponse(context, release);
      return true;
    },
    { through: "agent" },
  );

  expect(await (await http.response).json()).toMatchObject({ data: { handoff: true } });
  await http.closed;
  expect(http.stops).toEqual([{ request: release, completed: true }]);
});

async function postMutation(
  handoff: (context: GraphqlContext) => boolean | Promise<boolean>,
  { onStop, through = "web app" }: { onStop?: () => void; through?: "web app" | "agent" } = {},
) {
  const app = express();
  const server = createServer(app);
  const closed = Promise.withResolvers<void>();
  const stops: { request: unknown; completed: boolean }[] = [];
  let completed = false;
  app.use((_req, res, next) => {
    res.once("finish", () => {
      completed = true;
    });
    res.once("close", () => {
      completed = true;
      closed.resolve();
    });
    next();
  });
  const api = await startGraphqlApi(
    createSchema([
      {
        name: "fixture",
        typeDefs: "type Query { fixture: Boolean } type Mutation { handoff: Boolean! }",
        resolvers: {
          Mutation: {
            handoff: (_root: unknown, _args: unknown, context: GraphqlContext) => handoff(context),
          },
        },
      },
    ]),
    server,
    createLogger("silent"),
    () => Promise.resolve({ security: OWNER, renewedCookies: [] }),
    () => Promise.resolve("http://localhost"),
    (request: unknown) => {
      stops.push({ request, completed });
      onStop?.();
    },
  );
  onTestFinished(() => api.stop());
  app.use(through === "agent" ? agentCall(api) : api.router);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const controller = new AbortController();
  const response = fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/graphql`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "mutation { handoff }" }),
    signal: controller.signal,
  });
  return { response, closed: closed.promise, stops, abort: () => controller.abort() };
}

/** Answers with what the mutation returned, the way the agents' endpoint does. */
function agentCall({ execute }: GraphqlApi): express.RequestHandler {
  return async (_request, response) => {
    const answer = await execute({
      document: parse("mutation { handoff }"),
      variables: {},
      security: OWNER,
      publicOrigin: "http://localhost",
      response,
    });
    // Time for a stop that didn't wait for the response to show.
    await setImmediate();
    response.json(answer);
  };
}
