import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { expect, onTestFinished } from "vitest";
import { fileStorage as files, TestEnv, type Browser } from "@getbroccoli/api/testing";

import { databaseFor } from "./manualProcessBrowser";
import { signInEmployee } from "./timeOffRequestBrowser";

export interface ParkingRulesCheck {
  read: {
    query: string;
    variables: Record<string, unknown>;
    allowed: { person: string; body: unknown };
    denied: { person: string; body: ParkingRulesErrorBody };
  };
  write: {
    query: string;
    variables: Record<string, unknown>;
    denied: { person: string; body: ParkingRulesErrorBody };
  };
}

export interface ParkingRulesErrorBody {
  data: null;
  errors: Record<string, unknown>[];
}

/** Starts the packed parking module and returns the server and its database. */
export async function startParking(built: { path: string; digest: string }) {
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

export async function seedSpace(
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

export async function signInDescriptionEditor(env: TestEnv) {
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

export async function callParking(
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

export async function saveSpaceField(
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

export async function spaceValues(browser: Browser, id: string) {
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

export function signInFixturePerson(
  env: TestEnv,
  person: string,
  permissionProfiles: string[] = [],
) {
  const space = person.indexOf(" ");
  return signInEmployee(env, person.slice(0, space), permissionProfiles, person.slice(space + 1));
}

export async function callCheck(
  browser: Browser,
  check: { query: string; variables: Record<string, unknown> },
) {
  const response = await browser.graphql(check.query, check.variables);
  return response.json();
}

export async function expectCheckDenied(
  browser: Browser,
  check: { query: string; variables: Record<string, unknown> },
  expected: ParkingRulesErrorBody,
) {
  const body = (await callCheck(browser, check)) as {
    data: unknown;
    errors?: Record<string, unknown>[];
  };
  expect(body.data).toBeNull();
  expect(body.errors).toHaveLength(1);
  expect(body.errors?.[0]).toMatchObject(expected.errors[0]!);
}

function templateManifest(): { version: string } {
  const file = new URL("../../../create-module/template/broccoli-module.json", import.meta.url);
  return JSON.parse(readFileSync(file, "utf8")) as { version: string };
}
