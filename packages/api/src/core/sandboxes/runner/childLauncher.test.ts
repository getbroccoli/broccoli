import { expect, it } from "vitest";
import type { ClaimedRun } from "../app";
import { childEnvironment } from "./childLauncher";

const run: ClaimedRun = {
  id: "run",
  sandboxId: "sandbox",
  name: "Demo",
  build: { release: "1.0", packages: [] },
  credential: "synthetic",
  slot: "PEOPLE",
  origin: "https://people.example.com",
};
const options = { databaseUrl: "postgres://localhost/demo", folder: "/runs/demo", childPort: 8080 };

it("gives the child its slot and configured public origin", () => {
  expect(childEnvironment(run, options)).toMatchObject({
    SANDBOX_SLOT: "PEOPLE",
    SANDBOX_PUBLIC_URL: run.origin,
  });
});

it("omits the public URL when the claim has no origin", () => {
  const env = childEnvironment({ ...run, slot: "AGENT", origin: null }, options);
  expect(env.SANDBOX_SLOT).toBe("AGENT");
  expect(env).not.toHaveProperty("SANDBOX_PUBLIC_URL");
});
