import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";

import { createSlackApi, createSlackRelay } from "../../integrations/slack";
import { createSlackConnectionService, type SlackConnectionService } from "./app";
import { createResolvers } from "./graphql";
import { slackRouter } from "./http";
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

/** The Slack connection service, built once and shared by the Slack module and the modules that read Slack. */
export function createSlack({
  slack,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger" | "secretBox"> & {
  slack: SlackUrls;
}): SlackConnectionService {
  return createSlackConnectionService({
    ...dependencies,
    slackAuthorization: createSlackRelay(slack.relayUrl),
    slackApi: createSlackApi(slack.apiUrl),
  });
}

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
