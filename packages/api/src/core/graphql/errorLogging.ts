import type { ApolloServerPlugin } from "@apollo/server";
import { unwrapResolverError } from "@apollo/server/errors";
import type { Logger } from "@getbroccoli/sdk";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";

import { databaseFailureOf } from "../db";
import { applicationErrorOf, isRequestError, withoutInputValues } from "./errors";

/**
 * Logs unexpected failures with safe database identifiers, refusals at info with permission profiles,
 * and other rejected requests only at debug level.
 */
export function errorLoggingPlugin(logger: Logger): ApolloServerPlugin<GraphqlContext> {
  return {
    requestDidStart: () =>
      Promise.resolve({
        didEncounterErrors: ({ errors, contextValue }) => {
          for (const error of errors) {
            const rejected = applicationErrorOf(error);
            if (isRequestError(error)) {
              logger.debug(
                { reason: withoutInputValues(error.message), code: error.extensions.code },
                "GraphQL request rejected",
              );
            } else if (rejected?.code === "FORBIDDEN") {
              logger.info(
                {
                  path: error.path,
                  code: rejected.code,
                  permissionProfiles: contextValue.security?.user?.permissionProfiles ?? null,
                },
                "GraphQL request refused",
              );
            } else if (rejected) {
              logger.debug(
                {
                  path: error.path,
                  code: rejected.code,
                  fieldCodes: rejected.fieldErrors.map(({ code }) => code),
                },
                "GraphQL request rejected",
              );
            } else {
              logger.error(
                {
                  path: error.path,
                  code: "INTERNAL_SERVER_ERROR",
                  ...databaseFailureOf(unwrapResolverError(error)),
                },
                "GraphQL request failed",
              );
            }
          }
          return Promise.resolve();
        },
      }),
  };
}
