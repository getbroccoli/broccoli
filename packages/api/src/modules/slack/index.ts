import { readFileSync } from "node:fs";
import { ApplicationError } from "@getbroccoli/sdk";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import {
  createSlackApi,
  createSlackRelay,
  type SlackApi,
  type SlackAuthorization,
} from "../../integrations/slack";
import { createSlackConnectionService, type SlackConnectionService } from "./app";
import { createResolvers } from "./graphql";
import { slackRouter } from "./http";
import type { Mode } from "../../core/env";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export { createSlackConnectionService } from "./app";

// Public types.
export type { SlackConnectionService, SlackPerson } from "./app";

/** Where Slack is reached: Broccoli's OAuth relay and Slack's Web API. */
export interface SlackUrls {
  relayUrl: string;
  apiUrl: string;
}

/**
 * The Slack connection service, built once and shared by the Slack module and the modules that
 * read Slack. Without URLs, as in a sandbox, every call to Slack is refused.
 */
export function createSlack({
  slack,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger" | "secretBox"> & {
  mode: Mode;
  slack: SlackUrls | null;
}): SlackConnectionService {
  return createSlackConnectionService({
    ...dependencies,
    ...(slack
      ? {
          slackAuthorization: createSlackRelay(slack.relayUrl),
          slackApi: createSlackApi(slack.apiUrl),
        }
      : SLACK_UNREACHED),
  });
}

const refuseSlack = (): never => {
  throw new ApplicationError("UNAVAILABLE", "A sandbox doesn't reach Slack.");
};

/** Slack for an instance that reaches no integration. */
const SLACK_UNREACHED: { slackAuthorization: SlackAuthorization; slackApi: SlackApi } = {
  slackAuthorization: { authorizeUrl: refuseSlack, exchange: refuseSlack },
  slackApi: { readGrant: refuseSlack, listMembers: refuseSlack, readPhoto: refuseSlack },
};

/** The connection to the company's Slack workspace: connecting it and reading it for other modules. */
export function slackModule(slackConnection: SlackConnectionService): BuiltInModuleManifest {
  return {
    name: "slack",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(slackConnection),
    router: (resolveSecurity, publicOrigin) =>
      slackRouter(slackConnection, resolveSecurity, publicOrigin),
  };
}
