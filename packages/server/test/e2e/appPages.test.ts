import { seedAsset, seedItem } from "@broccoli/module-example/testing";
import type { Browser } from "@broccoli/api/testing";
import { databaseFor, exampleTest, expect, signInEmployee, test } from "#test/support";

exampleTest("the menu has Assets, and the assets page opens by its address", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);

  expect(await appMenu(browser)).toEqual([
    { id: "/assets", path: "/assets", label: "Assets", position: 20 },
  ]);
  expect(await appPage(browser, "/assets")).toMatchObject({
    id: "/assets",
    moduleId: "acme.example",
    specJson: {
      root: "page",
      elements: { page: { props: { title: "Assets" } }, newAsset: { type: "Dialog" } },
    },
    stateJson: { route: {} },
  });
});

exampleTest("an asset page and an item page open with their record", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const orm = databaseFor(env);
  const asset = await seedAsset(orm, { name: "Truck-12" });
  const item = await seedItem(orm, { reference: "JOB-412", date: "2026-12-08", assetId: asset });

  expect(await appPage(ana.browser, "/assets/Truck-12")).toMatchObject({
    stateJson: { me: ana.id, route: { asset: { id: asset, title: "Truck-12" } } },
  });
  expect(await appPage(ana.browser, "/items/JOB-412")).toMatchObject({
    stateJson: { route: { item: { id: item, title: "JOB-412" } } },
  });
});

exampleTest(
  "/assets/new opens the page that adds an asset, even with an asset named new",
  async ({ env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    await seedAsset(databaseFor(env), { name: "new" });

    expect(await appPage(browser, "/assets/new")).toMatchObject({
      specJson: { elements: { page: { props: { title: "New asset" } } } },
      stateJson: { route: {} },
    });
  },
);

exampleTest(
  "an asset the viewer may not read, a missing asset and a shared reference open nothing",
  async ({ env }) => {
    await env.seed.owner();
    const sam = await signInEmployee(env, "Sam");
    const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    const orm = databaseFor(env);
    await seedAsset(orm, { name: "Truck-12" });
    await seedItem(orm, { reference: "JOB-7", date: "2026-12-08" });
    await seedItem(orm, { reference: "JOB-7", date: "2026-12-09" });

    expect(await appPage(sam.browser, "/assets/Truck-12")).toBeNull();
    expect(await appPage(sam.browser, "/assets/Truck-99")).toBeNull();
    expect(await appPage(ana.browser, "/items/JOB-7")).toBeNull();
  },
);

test("a Broccoli without the Example has no app pages", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  expect(await appMenu(browser)).toEqual([]);
  expect(await appPage(browser, "/assets")).toBeNull();
});

async function appMenu(browser: Browser) {
  const response = await browser.graphql("{ appMenu { id path label position } }");
  const body = (await response.json()) as { data: { appMenu: unknown[] } };
  expect(body).not.toHaveProperty("errors");
  return body.data.appMenu;
}

async function appPage(browser: Browser, path: string) {
  const response = await browser.graphql(
    "query($path: String!) { appPage(path: $path) { id moduleId specJson stateJson } }",
    { path },
  );
  const body = (await response.json()) as { data: { appPage: unknown } };
  expect(body).not.toHaveProperty("errors");
  return body.data.appPage;
}
