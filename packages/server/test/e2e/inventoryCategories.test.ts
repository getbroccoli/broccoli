import { expect, signInEmployee, test } from "#test/support";

const CALL = `mutation($input:AppPageCallInput!){
  appPages { call(input:$input) { resultJson error { __typename ...on Error { message } } } }
}`;

test("an admin adds a category and a manager is refused", async ({ env }) => {
  const { browser: admin } = await env.signInAsOwner();
  const manager = await signInEmployee(env, "Ida", ["inventory.MANAGER"]);
  const input = { action: "inventory.addCategory", valuesJson: { name: "Lab equipment" } };

  const refused = await manager.browser.graphql(CALL, { input });
  expect(await refused.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });

  const added = await admin.graphql(CALL, { input });
  const body = (await added.json()) as {
    data: { appPages: { call: { error: unknown; resultJson: { categoryId?: unknown } } } };
  };
  expect(body.data.appPages.call.error).toBeNull();
  expect(typeof body.data.appPages.call.resultJson.categoryId).toBe("string");
});
