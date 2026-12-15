// Public values.
export { authDatabase, createBetterAuth } from "./createBetterAuth";
export { authHandler, fixedAuth } from "./authSource";
export { passwordRateLimit } from "./passwordRateLimit";
export { passwordChangeLogPlugin } from "./passwordChangeLogPlugin";
export { CREDENTIAL_PROVIDER_ID, MANAGED_PROVIDER_ID } from "./accountProviders";
export { passwordAccountCondition, readUserHasPassword } from "./userHasPassword";
export { browserSessionRepository } from "./browserSessionRepository";
export { managedTicket, managedTicketRepository } from "./db";
export {
  account,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  oauthResource,
  session,
  user,
} from "./schema";

// Public types.
export type { Auth, AuthConfig } from "./createBetterAuth";
export type { AuthSource } from "./authSource";
export type { DeploymentServer } from "./deploymentServer";
