// @module-tag slow
import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, onTestFinished, vi } from "vitest";
import { fileStorage as files } from "@getbroccoli/api/testing";

import {
  buildTemplatePackage,
  databaseFor,
  expect,
  generateWithPackedCodegen,
  signInEmployee,
  test,
  TestEnv,
  type Browser,
} from "#test/support";

let built: ReturnType<typeof buildTemplatePackage>;

beforeAll(() => {
  built = buildTemplatePackage();
}, 300_000);
afterAll(() => built?.[Symbol.dispose]());

test("runs the module that npm create scaffolds", async () => {
  const { env, orm } = await startParking();
  const sam = await signInEmployee(env, "Sam");
  const response = await sam.browser.graphql("{ recordTypes { recordType } appMenu { path } }");
  expect(await response.json()).toMatchObject({
    data: {
      recordTypes: expect.arrayContaining([
        { recordType: "acme.parking.Space" },
        { recordType: "acme.parking.Booking" },
        { recordType: "acme.parking.Rules" },
      ]) as unknown,
      appMenu: [{ path: "/spaces" }, { path: "/parking-rules" }, { path: "/my-inventory" }],
    },
  });
  const result = await orm.execute(
    sql`select count(*)::int as count from drizzle.__parking_migrations`,
  );
  expect(result.rows).toEqual([{ count: 1 }]);
});

test("generates typed documents and cache policies with the packed web SDK", () => {
  using generated = generateWithPackedCodegen(built.webSdkPack);

  expect(generated.documents).toContain("ItemsDocument");
  expect(generated.schemaTypes).toContain("export type Item");
  expect(generated.policies).toContain("ItemConnection");
  expect(generated.policies).toContain("Desk");
}, 180_000);

test("refuses a label change from an employee who may edit only the space's description", async () => {
  const { env, orm } = await startParking();
  const spaceId = await seedSpace(orm);
  const { browser } = await signInDescriptionEditor(env);

  const response = await callParking(browser, "acme.parking.updateSpace", { spaceId, label: "A2" });

  expect.soft(response).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
  expect(await spaceValues(browser, spaceId)).toEqual({
    label: "A1",
    description: "Near the lift",
  });
});

test("refuses to change whether holders confirm when the rules grant has no writable fields", async () => {
  const { env, orm } = await startParking();
  const profile = await env.seed.permissionProfile({
    label: "Parking rules editor",
    grants: [{ object: "acme.parking.rules", actions: ["update"], scope: "all", fields: [] }],
  });
  const { browser } = await signInEmployee(env, "Sam", [profile.key]);
  const readRules = sql`select id, name, ask_to_confirm from parking_rules`;
  const { rows } = await orm.execute<{ id: string; ask_to_confirm: boolean }>(readRules);
  const rules = rows[0]!;

  const response = await callParking(browser, "acme.parking.saveRules", {
    rulesId: rules.id,
    askToConfirm: !rules.ask_to_confirm,
  });

  expect.soft(response).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
  expect((await orm.execute(readRules)).rows).toEqual(rows);
});

test("refuses to assign a holder when the employee may edit only the space's description", async () => {
  const { env, orm } = await startParking();
  const spaceId = await seedSpace(orm);
  const { browser, id: holder } = await signInDescriptionEditor(env);

  const response = await saveSpaceField(browser, spaceId, "holder", holder);

  expect.soft(response).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
  const space = await orm.execute(sql`select holder_id from parking_spaces where id = ${spaceId}`);
  expect(space.rows).toEqual([{ holder_id: null }]);
  const tasks = await orm.execute(sql`select id from tasks where record_id = ${spaceId}`);
  expect(tasks.rows).toEqual([]);
});

test("saves a space's holder with who assigned it and asks them to confirm", async () => {
  const { env, orm } = await startParking();
  const spaceId = await seedSpace(orm);
  const sam = await signInEmployee(env, "Sam", ["ADMIN"]);
  const holder = await env.seed.employee();

  const response = await saveSpaceField(sam.browser, spaceId, "holder", holder.id);

  expect.soft(response).toMatchObject({ data: { records: { saveField: { error: null } } } });
  const space = await orm.execute(
    sql`select holder_id, assigned_by_id from parking_spaces where id = ${spaceId}`,
  );
  expect(space.rows).toEqual([{ holder_id: holder.id, assigned_by_id: sam.id }]);
  const tasks = await orm.execute(
    sql`select assignee_employee_id from tasks where record_id = ${spaceId}`,
  );
  expect(tasks.rows).toEqual([{ assignee_employee_id: holder.id }]);
});

test("lists spaces and groups them by holder on the packed module", async () => {
  const { env, orm } = await startParking();
  const sam = await signInEmployee(env, "Sam", ["ADMIN"]);
  const firstHolder = await env.seed.employee();
  const secondHolder = await env.seed.employee();
  await seedSpace(orm, "A1", firstHolder.id);
  await seedSpace(orm, "A2", secondHolder.id);

  const response = await sam.browser.graphql(
    `query {
      records(recordType: "acme.parking.Space") { edges { node { title } } }
      recordGroups(recordType: "acme.parking.Space", field: "holder") { valueJson count }
    }`,
  );
  const body = (await response.json()) as {
    data: {
      records: { edges: { node: { title: string } }[] };
      recordGroups: { valueJson: string | null; count: number }[];
    };
  };

  expect(body).not.toHaveProperty("errors");
  expect(body.data.records.edges.map(({ node }) => node.title).sort()).toEqual(["A1", "A2"]);
  expect(body.data.recordGroups).toHaveLength(2);
  expect(body.data.recordGroups).toEqual(
    expect.arrayContaining([
      { valueJson: firstHolder.id, count: 1 },
      { valueJson: secondHolder.id, count: 1 },
    ]),
  );
});

test("clears a space's description for both blank and null values", async () => {
  const { env, orm } = await startParking();
  const { browser } = await signInDescriptionEditor(env);

  for (const [label, value] of [
    ["A1", ""],
    ["A2", null],
  ] as const) {
    const spaceId = await seedSpace(orm, label);
    const response = await saveSpaceField(browser, spaceId, "description", value);

    expect.soft(response).toMatchObject({
      data: { records: { saveField: { error: null, record: { id: spaceId } } } },
    });
    expect.soft(await spaceValues(browser, spaceId)).toEqual({ label, description: null });
  }
});

test("refuses a space description longer than 4,000 characters", async () => {
  const { env, orm } = await startParking();
  const spaceId = await seedSpace(orm);
  const { browser } = await signInEmployee(env, "Sam", ["ADMIN"]);

  const response = await saveSpaceField(browser, spaceId, "description", "a".repeat(4001));

  expect.soft(response).toMatchObject({
    data: {
      records: {
        saveField: {
          record: null,
          error: { fields: [{ field: "description", code: "refused" }] },
        },
      },
    },
  });
  expect(await spaceValues(browser, spaceId)).toMatchObject({ description: "Near the lift" });
});

test("keeps a space's updated description when the next save renames it", async () => {
  const { env, orm } = await startParking();
  const spaceId = await seedSpace(orm);
  const { browser } = await signInEmployee(env, "Sam", ["ADMIN"]);

  const descriptionSave = await callParking(browser, "acme.parking.updateSpace", {
    spaceId,
    description: "Near the stairs",
  });
  const labelSave = await callParking(browser, "acme.parking.updateSpace", {
    spaceId,
    label: "A2",
  });

  expect(descriptionSave).toEqual({ data: { appPages: { call: { error: null } } } });
  expect(labelSave).toEqual({ data: { appPages: { call: { error: null } } } });
  expect(await spaceValues(browser, spaceId)).toEqual({
    label: "A2",
    description: "Near the stairs",
  });
});

test("booking a space a second time today returns a conflict naming the space", async () => {
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const { env, orm } = await startParking();
  const spaceId = await seedSpace(orm);
  const { browser } = await signInEmployee(env, "Sam");
  expect(await callParking(browser, "acme.parking.bookSpace", { spaceId })).toEqual({
    data: { appPages: { call: { error: null } } },
  });

  const response = await callParking(browser, "acme.parking.bookSpace", { spaceId });

  expect(response).toEqual({
    data: {
      appPages: {
        call: {
          error: {
            __typename: "ConflictError",
            message: "Space “A1” is already booked for today.",
          },
        },
      },
    },
  });
});

async function startParking() {
  const env = await TestEnv.start();
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const orm = databaseFor(env);
  const content = readFileSync(built.path);
  const fileId = await files.storeFile(orm, { content, mimeType: "application/gzip" });
  const { version } = templateManifest();

  await env.restart({
    modulePackages: [{ moduleId: "acme.parking", version, digest: built.digest, fileId }],
  });
  return { env, orm };
}

async function seedSpace(
  orm: ReturnType<typeof databaseFor>,
  label = "A1",
  holderId: string | null = null,
): Promise<string> {
  const { rows } = await orm.execute<{ id: string }>(
    sql`insert into parking_spaces (label, description, holder_id)
      values (${label}, 'Near the lift', ${holderId}) returning id`,
  );
  return rows[0]!.id;
}

async function signInDescriptionEditor(env: TestEnv) {
  const profile = await env.seed.permissionProfile({
    label: "Parking description editor",
    grants: [
      { object: "acme.parking.space", actions: ["read"], scope: "all" },
      {
        object: "acme.parking.space",
        actions: ["update"],
        scope: "all",
        fields: ["description"],
      },
    ],
  });
  return signInEmployee(env, "Sam", [profile.key]);
}

async function callParking(
  browser: Browser,
  action: string,
  valuesJson: Record<string, string | boolean>,
) {
  const response = await browser.graphql(
    `mutation($input: AppPageCallInput!) {
      appPages { call(input: $input) { error { __typename ... on Error { message } } } }
    }`,
    { input: { action, valuesJson } },
  );
  return response.json();
}

async function saveSpaceField(
  browser: Browser,
  recordId: string,
  field: string,
  valueJson: unknown,
) {
  const response = await browser.graphql(
    `mutation($input: RecordSaveFieldInput!) {
      records {
        saveField(input: $input) {
          record { id valuesJson }
          error {
            __typename
            ... on Error { message }
            ... on InvalidInputError { fields { field code message } }
          }
        }
      }
    }`,
    { input: { recordType: "acme.parking.Space", recordId, field, valueJson } },
  );
  return response.json();
}

async function spaceValues(browser: Browser, id: string) {
  const response = await browser.graphql(
    `query($id: ID!) {
      recordsByIds(recordType: "acme.parking.Space", ids: [$id], fields: ["label", "description"]) {
        valuesJson
      }
    }`,
    { id },
  );
  const body = (await response.json()) as {
    data: { recordsByIds: { valuesJson: unknown }[] };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.recordsByIds[0]?.valuesJson;
}

function templateManifest(): { version: string } {
  const file = new URL("../../../create-module/template/broccoli-module.json", import.meta.url);
  return JSON.parse(readFileSync(file, "utf8")) as { version: string };
}
