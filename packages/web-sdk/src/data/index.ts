// What modules use from Apollo Client and GraphQL, so they never import them directly.
export type { ApolloCache } from "@apollo/client";
export { useQuery } from "@apollo/client/react";
export type { DocumentNode } from "graphql";

export { evictRecord } from "./evictRecord";
export { saveFile, saveResponseFile } from "./saveFile";
export { useCache } from "./useCache";
export { PayloadFailure, type RefetchQuery, usePayloadMutation } from "./usePayloadMutation";
export { useRefetchOnFocus } from "./useRefetchOnFocus";
export { TableRevisionProvider, useTablePages } from "./useTablePages";
