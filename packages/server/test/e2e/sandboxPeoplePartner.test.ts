// @module-tag slow
import { addDays, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import {
  expect,
  preparedSandboxTest as test,
  sandboxGraphql,
  sandboxHost,
  sandboxRows,
  sandboxSignIn,
  signSandboxTicket,
} from "#test/support";

const PEOPLE_PARTNER = "custom.0193f5e2-8a4b-7c3d-9e1f-2a3b4c5d6e70";

test("Nadia may book a day of Priya's leave straight away in a fresh demo preview", async ({
  live,
  prepared,
}) => {
  const host = await sandboxHost(live, prepared);
  const [nadia] = await sandboxRows<{ user_id: string | null }>(
    host.databaseUrl,
    "select user_id from employees where first_name='Nadia' and last_name='Hussain'",
  );
  const [priya] = await sandboxRows<{ id: string }>(
    host.databaseUrl,
    "select id from employees where first_name='Priya' and last_name='Shah'",
  );
  const [annualLeave] = await sandboxRows<{ id: string }>(
    host.databaseUrl,
    "select id from time_off_types where type_key='annual_leave'",
  );
  expect(nadia?.user_id).toEqual(expect.any(String));

  const ticket = signSandboxTicket(
    { ...prepared, userId: nadia!.user_id! },
    host.sandboxKey,
    new Date(),
  );
  const signIn = await sandboxSignIn(host.url, ticket);
  expect(signIn.status).toBe(303);
  const cookie = signIn.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

  const me = (
    (await sandboxGraphql(
      host.url,
      `{ me { permissionProfiles employee { id canCreate(recordType: "TIME_OFF") } } }`,
      cookie,
    )) as {
      data: {
        me: { permissionProfiles: string[]; employee: { id: string; canCreate: string } };
      };
    }
  ).data.me;
  expect(me.permissionProfiles).toEqual(expect.arrayContaining(["EMPLOYEE", PEOPLE_PARTNER]));
  expect(me.permissionProfiles).not.toContain("ADMIN");

  const from = todayInLondon();
  const until = addDays(from, 60);
  const calendar = (
    (await sandboxGraphql(
      host.url,
      `{
        employee(id: "${priya!.id}") {
          canCreate(recordType: "TIME_OFF")
          whosOut(from: "${from}", until: "${until}") { days { date kind } }
        }
      }`,
      cookie,
    )) as {
      data: {
        employee: {
          canCreate: string;
          whosOut: { days: { date: string; kind: string }[] };
        };
      };
    }
  ).data.employee;
  expect(calendar.canCreate).toBe("ALLOWED");
  expect(me.employee.canCreate).toBe("ALLOWED");
  const day = calendar.whosOut.days.find(({ kind }) => kind === "WORKING_DAY")!.date;

  const booked = (
    (await sandboxGraphql(
      host.url,
      `mutation {
        timeOff {
          bookTimeOff(input: {
            employeeId: "${priya!.id}",
            timeOffTypeId: "${annualLeave!.id}",
            startDate: "${day}",
            endDate: "${day}",
            halfDays: []
          }) {
            timeOff { id status days { date } }
            error { __typename ... on Error { message } }
          }
        }
      }`,
      cookie,
    )) as {
      data: {
        timeOff: {
          bookTimeOff: {
            timeOff: { id: string; status: string; days: { date: string }[] } | null;
            error: { __typename: string; message?: string } | null;
          };
        };
      };
    }
  ).data.timeOff.bookTimeOff;
  expect(booked.error).toBeNull();
  expect(booked.timeOff!.status).toBe("APPROVED");
  expect(booked.timeOff!.days).toEqual([{ date: day }]);

  const monthStart = parseCalendarDate(`${day.slice(0, 7)}-01`)!;
  const monthEnd = addDays(parseCalendarDate(`${addDays(monthStart, 32).slice(0, 7)}-01`)!, -1);
  const after = (
    (await sandboxGraphql(
      host.url,
      `{
        employee(id: "${priya!.id}") {
          whosOut(from: "${monthStart}", until: "${monthEnd}") {
            timeOff { status days { date } }
          }
        }
      }`,
      cookie,
    )) as {
      data: { employee: { whosOut: { timeOff: { status: string; days: { date: string }[] }[] } } };
    }
  ).data.employee.whosOut.timeOff;
  expect(after.flatMap(({ days }) => days.map(({ date }) => date))).toContain(day);
});

test("the sandbox's admin sample person is the Operations Manager, not the People Partner", async ({
  live,
  prepared,
}) => {
  const host = await sandboxHost(live, prepared);
  const laura = await sandboxRows<{ user_id: string | null }>(
    host.databaseUrl,
    "select user_id from employees where first_name='Laura' and last_name='Simmons'",
  );
  expect(laura).toHaveLength(1);
  expect(laura[0]?.user_id).toEqual(expect.any(String));

  const ticket = signSandboxTicket(
    { ...prepared, userId: laura[0]!.user_id! },
    host.sandboxKey,
    new Date(),
  );
  const signIn = await sandboxSignIn(host.url, ticket);
  expect(signIn.status).toBe(303);
  const cookie = signIn.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

  const me = (
    (await sandboxGraphql(host.url, "{ me { permissionProfiles } }", cookie)) as {
      data: { me: { permissionProfiles: string[] } };
    }
  ).data.me;
  expect(me.permissionProfiles).toEqual(expect.arrayContaining(["EMPLOYEE", "ADMIN"]));
});
