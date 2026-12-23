import { gql, InMemoryCache } from "@apollo/client";
import { expect, it } from "vitest";

import type { SetRecordLabelsMutation } from "@/__generated__/graphql";

import { writeRecordLabels } from "./cache";

const DOCUMENT_LABELS = gql`
  fragment DocumentLabels on Document {
    id
    labels {
      id
    }
  }
`;

it("shows a document's changed labels in the lists that hold the document", () => {
  const cache = new InMemoryCache();
  // eslint-disable-next-line no-restricted-properties -- Seed the cache as if a document list had loaded.
  cache.writeFragment({
    fragment: DOCUMENT_LABELS,
    data: { __typename: "Document", id: "contract", labels: [] },
  });
  const signed = {
    __typename: "Label" as const,
    id: "signed",
    name: "Signed",
    colour: "GREEN" as const,
    archived: false,
    description: null,
  };
  const data = {
    setRecordLabels: {
      __typename: "SetRecordLabelsPayload",
      recordLabels: { __typename: "RecordLabels", canChange: true, labels: [signed] },
      error: null,
    },
  } as SetRecordLabelsMutation;

  writeRecordLabels(
    cache,
    { data },
    {
      variables: { input: { recordType: "DOCUMENT", recordId: "contract", labelIds: ["signed"] } },
    },
  );

  const document = cache.readFragment({ id: "Document:contract", fragment: DOCUMENT_LABELS });
  expect(document).toMatchObject({ labels: [{ id: "signed" }] });
});
