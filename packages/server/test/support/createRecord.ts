import type { Browser } from "./index";

/** Creates a module record as the signed-in person, and returns its id; throws on a refusal. */
export async function createRecord(
  browser: Browser,
  recordType: string,
  valuesJson: Record<string, unknown>,
): Promise<string> {
  const response = await browser.graphql(
    `mutation($input: RecordCreateInput!) {
      records { create(input: $input) {
        record { id }
        error { __typename ... on Error { message } }
      } }
    }`,
    { input: { recordType, valuesJson } },
  );
  const body = (await response.json()) as {
    data?: { records: { create: { record: { id: string } | null } } };
  };
  const id = body.data?.records.create.record?.id;
  if (!id) throw new Error(`No ${recordType} was created: ${JSON.stringify(body)}`);
  return id;
}
