import type { ApolloClient } from "@apollo/client";

import { DocumentSetupDocument, type DocumentSetupStateFragment } from "@/__generated__/graphql";

/** Whether documents are set up, from the cache once they are. */
export async function readDocumentSetup(client: ApolloClient): Promise<DocumentSetupStateFragment> {
  const cached = client.readQuery({ query: DocumentSetupDocument })?.documentSetup;
  if (cached?.isSetUp) return cached;
  const { data } = await client.query({
    query: DocumentSetupDocument,
    // Someone else may set documents up at any time, so a cached "not yet" is asked again.
    fetchPolicy: "network-only",
  });
  if (!data) throw new Error("The document setup could not be read");
  return data.documentSetup;
}
