import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { expect, it, onTestFinished } from "vitest";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";

import { EXAMPLE_JOB } from "#test/support";
import { currentJobs, currentRouter } from "./composeServer";

it("serves a request with the composition current when it arrived", async () => {
  const b = { router: express.Router().get("/hello", (_request, response) => response.send("b")) };
  let composition = { router: express.Router() };
  composition.router.use((_request, _response, next) => {
    composition = b;
    next();
  });
  const url = await listen(express().use(currentRouter(() => composition)));

  const first = await fetch(`${url}/hello`);
  const second = await fetch(`${url}/hello`);

  expect(first.status).toBe(404);
  expect(await second.text()).toBe("b");
});

it("runs each job attempt with the current composition's handler", async () => {
  const ran: string[] = [];
  let manifests = [{ name: "first", jobs: exampleJob(ran, "first") }];
  const [registered] = currentJobs(() => manifests);

  manifests = [{ name: "second", jobs: exampleJob(ran, "second") }];
  await registered?.jobs["example.ran"]?.run(EXAMPLE_JOB);

  expect(ran).toEqual(["second"]);
});

it("fails a job attempt when the current composition has no handler for it", async () => {
  let manifests: { name: string; jobs?: JobHandlers }[] = [
    { name: "first", jobs: exampleJob([], "first") },
  ];
  const [registered] = currentJobs(() => manifests);

  manifests = [{ name: "second" }];

  await expect(registered?.jobs["example.ran"]?.run(EXAMPLE_JOB)).rejects.toThrow(
    "No handler for job example.ran.",
  );
});

function exampleJob(ran: string[], name: string): JobHandlers {
  return {
    "example.ran": {
      run: () => {
        ran.push(name);
        return Promise.resolve();
      },
      onFailed: () => Promise.resolve(),
    },
  };
}

async function listen(app: express.Express) {
  const server = createServer(app);
  onTestFinished(() => {
    server.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
