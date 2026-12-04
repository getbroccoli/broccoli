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
    { input: { id } },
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
