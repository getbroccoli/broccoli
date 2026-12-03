import type { IResolvers } from "@graphql-tools/utils";

import { requireSignedIn, type SecurityContext } from "../security";

/**
 * What every resolver receives as its context. A class, so `getActor` lives on the
 * prototype: Apollo Server copies the context's own properties for each operation.
 */
export class GraphqlContext {
  constructor(
    /** The signed-in user's security context, or null without a session. */
    readonly security: SecurityContext | null,
    /** The origin browsers reach this instance at, as the request shows it. */
    readonly publicOrigin: () => Promise<string>,
  ) {}

  /**
   * The security context to pass to a use case; throws `UNAUTHENTICATED` without a
   * session. Root fields outside `@public` call it before their resolver runs.
   */
  getActor(): SecurityContext {
    return requireSignedIn(this.security);
  }
}

/** A module's resolvers by GraphQL type and field; every field resolver gets the `GraphqlContext`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each type's resolvers take their own parent.
export type Resolvers = IResolvers<any, GraphqlContext>;
