import { eq } from "drizzle-orm";
import { expect, sandboxRuns, sandboxSettingsTest as test, SYSTEM } from "#test/support";

const error = "error { __typename ... on Error { message } }";
const open = `mutation($id: ID!) { sandboxes { openSandbox(id: $id) { url ${error} } } }`;
test("opening a ready sandbox uses the current run's dedicated site", async ({ browser, live }) => {
  const first = await live.start();
  await live.prepare(first.runId);
  const claim = await live.control.claim(SYSTEM, "AGENT");
  await live.control.reportRunState(SYSTEM, claim!.credential, { state: "READY" });
  const result = (await (await browser.graphql(open, { id: first.sandboxId })).json()) as {
    data: { sandboxes: { openSandbox: { url: string; error: unknown } } };
  };
  const payload = result.data.sandboxes.openSandbox;
  expect(payload.error).toBeNull();
  const link = new URL(payload.url);
  expect(link.origin + link.pathname).toBe(`https://${first.runId}.pages.dev/sign-in`);
  expect(link.hash.length).toBeGreaterThan(1);
});

test("Act as blocks opening a sandbox", async ({ browser, env, live }) => {
  const ids = await live.start();
  const employee = await env.seed.employee();
  expect((await browser.post("/api/auth/act-as", { employeeId: employee.id })).status).toBe(200);
  expect(await (await browser.graphql(open, { id: ids.sandboxId })).json()).toMatchObject({
    errors: [
      { message: "Stop acting as someone else to do this.", extensions: { code: "FORBIDDEN" } },
    ],
  });
});

test("opening a preparing sandbox returns a conflict", async ({ browser, live }) => {
  const { sandboxId: id } = await live.start();
  expect(await (await browser.graphql(open, { id })).json()).toEqual(
    openConflict("The sandbox isn't running yet."),
  );
});

test("opening a ready sandbox built by another Broccoli image returns a conflict", async ({
  browser,
  live,
}) => {
  const { sandboxId: id, runId } = await live.start();
  await live.prepare(runId);
  const claim = await live.control.claim(SYSTEM, "AGENT");
  await live.control.reportRunState(SYSTEM, claim!.credential, { state: "READY" });
  const { orm, release } = live.dependencies;
  const build = { release, releaseIdentity: "sha256:" + "2".repeat(64), packages: [] };
  await orm.update(sandboxRuns).set({ build }).where(eq(sandboxRuns.id, runId));

  expect(await (await browser.graphql(open, { id })).json()).toEqual(
    openConflict("Broccoli has changed. Start the sandbox again."),
  );
});

function openConflict(message: string) {
  return {
    data: {
      sandboxes: {
        openSandbox: { url: null, error: { __typename: "ConflictError", message } },
      },
    },
  };
}
