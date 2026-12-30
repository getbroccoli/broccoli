import { sql } from "drizzle-orm";
import {
  actingAs,
  drivingDistances,
  EMPLOYEE,
  expect,
  GOOGLE_FOUND,
  googleRefusal,
  MANAGED_INSTANCE_CREDENTIAL,
  OWNER,
  SETUP_HOLDER,
  startFakeGoogleMaps,
  test,
} from "#test/support";

const ROUTE = { from: "12 King Street, Manchester", to: "4 Park Lane, Leeds" };
const KEY = "example-google-maps-key";

test("looks nothing up until an admin saves a key", async ({ orm }) => {
  const google = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { url: google.url });

  expect(await service.available(EMPLOYEE)).toBe(false);
  expect(await service.between(EMPLOYEE, ROUTE)).toEqual({ status: "unavailable" });
  expect(google.requests).toEqual([]);
});

test("checks a key with a sample route, saves it encrypted, then asks Google with it", async ({
  orm,
}) => {
  const google = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { url: google.url });

  await service.saveGoogleMapsKey(OWNER, ` ${KEY} `);

  expect(await service.readGoogleMaps(OWNER)).toEqual({ hasKey: true });
  expect(await service.available(EMPLOYEE)).toBe(true);
  expect(await service.between(EMPLOYEE, ROUTE)).toEqual({
    status: "found",
    metres: 68_076,
    approximate: false,
  });
  expect(google.requests).toMatchObject([
    { body: { origin: { address: "London, UK" }, destination: { address: "Oxford, UK" } } },
    {
      path: "/directions/v2:computeRoutes",
      headers: { "x-goog-api-key": KEY },
      body: {
        origin: { address: ROUTE.from },
        destination: { address: ROUTE.to },
        travelMode: "DRIVE",
      },
    },
  ]);
  const { rows } = await orm.execute(sql`select encrypted_google_maps_key as key from instance`);
  expect(JSON.stringify(rows)).not.toContain(KEY);
});

test.for([
  ["rejected", googleRefusal(400, "API_KEY_INVALID")],
  ["routes_api_off", googleRefusal(403, "SERVICE_DISABLED")],
  ["billing_off", googleRefusal(403, "BILLING_DISABLED")],
  ["restricted", googleRefusal(403, "API_KEY_IP_ADDRESS_BLOCKED")],
] as const)("says a key is %s and keeps the saved one", async ([code, answer], { orm }) => {
  const google = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { url: google.url });
  await service.saveGoogleMapsKey(OWNER, KEY);
  google.answer = answer;

  await expect(service.saveGoogleMapsKey(OWNER, "another-key")).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "key", code }],
  });

  google.answer = { status: 200, body: GOOGLE_FOUND };
  await service.between(EMPLOYEE, ROUTE);
  expect(google.requests.at(-1)?.headers["x-goog-api-key"]).toBe(KEY);
});

test("saves no key while Google gives no answer", async ({ orm }) => {
  const google = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { url: google.url });
  google.answer = { status: 503, body: {} };

  await expect(service.saveGoogleMapsKey(OWNER, KEY)).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  expect(await service.readGoogleMaps(OWNER)).toEqual({ hasKey: false });
});

test("saves no key when the sample route has no distance", async ({ orm }) => {
  const google = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { url: google.url });
  google.answer = { status: 200, body: { geocodingResults: { origin: {}, destination: {} } } };

  await expect(service.saveGoogleMapsKey(OWNER, KEY)).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  expect(await service.readGoogleMaps(OWNER)).toEqual({ hasKey: false });
});

test("asks Google at most 500 times a day for one person", async ({ orm }) => {
  const google = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { url: google.url });
  await service.saveGoogleMapsKey(OWNER, KEY);
  google.requests.length = 0;

  await Promise.all(Array.from({ length: 500 }, () => service.between(EMPLOYEE, ROUTE)));

  expect(await service.between(EMPLOYEE, ROUTE)).toEqual({ status: "unavailable" });
  expect(google.requests).toHaveLength(500);
  expect(await service.between(OWNER, ROUTE)).toMatchObject({ status: "found" });
});

test.for([
  ["", "required"],
  ["key with spaces", "rejected"],
])("refuses the key %j without asking Google", async ([key, code], { orm }) => {
  const google = await startFakeGoogleMaps();

  await expect(
    drivingDistances(orm, { url: google.url }).saveGoogleMapsKey(OWNER, key!),
  ).rejects.toMatchObject({ fieldErrors: [{ field: "key", code }] });
  expect(google.requests).toEqual([]);
});

test("stops looking up once the key is removed", async ({ orm }) => {
  const google = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { url: google.url });
  await service.saveGoogleMapsKey(OWNER, KEY);

  await service.removeGoogleMapsKey(OWNER);

  expect(await service.readGoogleMaps(OWNER)).toEqual({ hasKey: false });
  expect(await service.available(EMPLOYEE)).toBe(false);
});

test("only an admin as themselves sees or changes the key", async ({ orm, seed }) => {
  const service = drivingDistances(orm, { url: "http://127.0.0.1:9" });
  const employee = await seed.employee();
  const acting = actingAs(orm, { actor: OWNER, employeeId: employee.id });

  await expect(service.readGoogleMaps(EMPLOYEE)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(service.saveGoogleMapsKey(EMPLOYEE, KEY)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(service.removeGoogleMapsKey(acting)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(service.between(SETUP_HOLDER, ROUTE)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test.for([
  [
    "names an address Google can't place",
    {
      status: 200,
      body: { geocodingResults: { origin: {}, destination: { geocoderStatus: { code: 5 } } } },
    },
    { status: "address_not_found", address: "to" },
  ],
  [
    "names an address Google refuses",
    {
      status: 400,
      body: { error: { details: [{ fieldViolations: [{ field: "origin.address" }] }] } },
    },
    { status: "address_not_found", address: "from" },
  ],
  [
    "says there is no drive between the addresses",
    { status: 200, body: { geocodingResults: { origin: {}, destination: {} } } },
    { status: "no_route" },
  ],
  [
    "marks a route to an address matched only in part",
    {
      status: 200,
      body: {
        ...GOOGLE_FOUND,
        geocodingResults: { origin: { partialMatch: true }, destination: {} },
      },
    },
    { status: "found", metres: 68_076, approximate: true },
  ],
  ["gives no distance over Google's limit", { status: 429, body: {} }, { status: "unavailable" }],
  [
    "gives no distance for an answer it can't read",
    { status: 200, body: [] },
    { status: "unavailable" },
  ],
] as const)("%s", async ([, answer, distance], { orm }) => {
  const google = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { url: google.url });
  await service.saveGoogleMapsKey(OWNER, KEY);
  google.answer = answer;

  expect(await service.between(EMPLOYEE, ROUTE)).toEqual(distance);
});

test("a managed instance asks Broccoli's relay with its own credential", async ({ orm, seed }) => {
  const relay = await startFakeGoogleMaps();
  const service = drivingDistances(orm, { mode: "managed", url: relay.url });
  expect(await service.available(EMPLOYEE)).toBe(false);
  await seed.assignment({ instanceCredential: MANAGED_INSTANCE_CREDENTIAL });
  relay.answer = { status: 200, body: { status: "found", metres: 68_076, approximate: false } };

  expect(await service.available(EMPLOYEE)).toBe(true);
  expect(await service.between(EMPLOYEE, ROUTE)).toEqual(relay.answer.body);
  expect(relay.requests).toMatchObject([
    {
      path: "/distance/v1/lookup",
      headers: { authorization: `Bearer ${MANAGED_INSTANCE_CREDENTIAL}` },
      body: ROUTE,
    },
  ]);

  relay.answer = { status: 429, body: { error: "quota_exceeded" } };
  expect(await service.between(EMPLOYEE, ROUTE)).toEqual({ status: "unavailable" });
});

test.for(["managed", "sandbox"] as const)("a %s instance has no key", async (mode, { orm }) => {
  const service = drivingDistances(orm, { mode, url: "http://127.0.0.1:9" });

  expect(await service.readGoogleMaps(OWNER)).toBeNull();
  expect(await service.available(EMPLOYEE)).toBe(false);
  await expect(service.saveGoogleMapsKey(OWNER, KEY)).rejects.toMatchObject({ code: "CONFLICT" });
});
