import type { IResolvers } from "@graphql-tools/utils";

import { requireSignedIn, type SecurityContext } from "../security";

/**
 * What every resolver receives as its context. A class, so `getActor` lives on the
 * prototype: Apollo Server copies the context's own properties for each operation.
 */
export class GraphqlContext {
  constructor(
    /** The request's security context, such as a user's or the setup holder's, or null. */
    readonly security: SecurityContext | null,
    /** The origin browsers reach this instance at, as the request shows it. */
    readonly publicOrigin: () => Promise<string>,
  ) {}

  /**
   * The security context to pass to a use case; throws `UNAUTHENTICATED` without one. It may
   * have no signed-in user, as the setup holder's has not. Root fields outside `@public` call it
   * before their resolver runs.
   */
  getActor(): SecurityContext {
    return requireSignedIn(this.security);
  }
}

/** A module's resolvers by GraphQL type and field; every field resolver gets the `GraphqlContext`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each type's resolvers take their own parent.
export type Resolvers = IResolvers<any, GraphqlContext>;

/**
 * One lazy value per GraphQL request, such as a module's DataLoaders: the API passes its
 * implementation in. Create each accessor once and pass it to every resolver file.
 */
export type PerRequest = <T extends object>(
  create: (context: GraphqlContext) => T,
) => (context: GraphqlContext) => T;
