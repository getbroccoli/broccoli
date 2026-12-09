import { GraphqlContext } from "@getbroccoli/sdk/graphql";
import type { SecurityContext } from "@getbroccoli/sdk/security";

/** A request's GraphQL context for `security`, reached at `http://localhost`. */
export function createGraphqlContext(security: SecurityContext | null): GraphqlContext {
  return new GraphqlContext(security, () => Promise.resolve("http://localhost"));
}
