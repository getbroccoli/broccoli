import { expect, fleetTest, openDispatch } from "#test/support";

fleetTest("the starter can resume an open Dispatch page through GraphQL", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const id = await openDispatch(browser);
  const response = await browser.graphql(
    `mutation($input: ScreenRunResumeInput!) {
    processes { resumeScreenRun(input: $input) {
      screenRun { id page { visit stepKey } }
      waiting nextTaskId endedScreenRunId
      error { __typename ... on NotFoundError { message } }
    } }
  }`,
    { input: { moduleId: "acme.fleet", processKey: "dispatch", id } },
  );
  expect(await response.json()).toEqual({
    data: {
      processes: {
        resumeScreenRun: {
          screenRun: { id, page: { visit: 1, stepKey: "board" } },
          waiting: false,
          nextTaskId: null,
          endedScreenRunId: null,
          error: null,
        },
      },
    },
  });
});

fleetTest("resuming an unknown run returns a NotFoundError and null waiting", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const response = await browser.graphql(
    `mutation($input: ScreenRunResumeInput!) {
      processes { resumeScreenRun(input: $input) { waiting error { __typename } } }
    }`,
    {
      input: {
        moduleId: "acme.fleet",
        processKey: "dispatch",
        id: "00000000-0000-4000-8000-000000000001",
      },
    },
  );
  expect(await response.json()).toEqual({
    data: {
      processes: { resumeScreenRun: { waiting: null, error: { __typename: "NotFoundError" } } },
    },
  });
});
