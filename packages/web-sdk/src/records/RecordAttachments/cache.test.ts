import { InMemoryCache } from "@apollo/client";
import { expect, it } from "vitest";

import {
  type RecordAttachmentsQuery,
  RecordAttachmentsDocument,
} from "../../__generated__/graphql";
import { forgetRecordAttachment } from "./cache";

const variables = { recordType: "acme.example.Item", recordId: "item-1" };

it("forgets a deleted attachment and keeps the record's later loaded pages", () => {
  const cache = new InMemoryCache();
  // eslint-disable-next-line no-restricted-properties -- Seed the cache as if the attachments query had returned.
  cache.writeQuery({
    query: RecordAttachmentsDocument,
    variables,
    data: castQuery({
      recordAttachments: {
        __typename: "RecordAttachments",
        canChange: true,
        keptReason: null,
        attachments: {
          __typename: "RecordAttachmentConnection",
          edges: ["first", "deleted", "later"].map((id, index) => ({
            __typename: "RecordAttachmentEdge",
            cursor: `cursor-${index}`,
            node: file(id),
          })),
          pageInfo: {
            __typename: "PageInfo",
            hasNextPage: true,
            endCursor: "cursor-2",
          },
        },
      },
    }),
  });

  forgetRecordAttachment(cache, "acme.example.Item", "item-1", "deleted");

  const data = cache.readQuery({ query: RecordAttachmentsDocument, variables });
  expect(data?.recordAttachments.attachments.edges.map(({ node }) => node.id)).toEqual([
    "first",
    "later",
  ]);
  expect(data?.recordAttachments.attachments.pageInfo).toMatchObject({
    hasNextPage: true,
    endCursor: "cursor-2",
  });
  expect(cache.extract()["RecordAttachment:deleted"]).toBeUndefined();
});

function castQuery(data: unknown): RecordAttachmentsQuery {
  return data as RecordAttachmentsQuery;
}

function file(id: string) {
  return {
    __typename: "RecordAttachment",
    id,
    name: `${id}.md`,
    sizeBytes: 10,
    mimeType: "text/markdown",
    opensInline: false,
    url: `/api/record-attachments/${id}`,
    addedBy: {
      __typename: "RecordAttachmentAuthor",
      kind: "PERSON",
      email: "ana@example.com",
      name: "Ana",
    },
    addedAt: "2026-12-15T10:00:00.000Z",
  };
}
