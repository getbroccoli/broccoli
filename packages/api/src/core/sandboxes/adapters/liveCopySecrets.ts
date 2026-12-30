/**
 * What a live copy must not carry into a preview. The copy deletes these rows and nulls these
 * columns before the preview's server starts, then refuses to finish while any other
 * secret-looking column holds a value. A guard test fails when a table gains a column that
 * matches `SECRET_COLUMN` and none of the three lists accounts for.
 */
export const LIVE_COPY_SECRETS = {
  /** Emptied entirely: sign-in state, agent access, integrations, links that decide things, and sandboxes. */
  deleteRows: [
    // Sessions, password hashes, sign-in accounts and one-time codes.
    "session",
    "account",
    // Named although its column `value` escapes the pattern: it holds one-time sign-in codes.
    "verification",
    // Agent connections end with their OAuth clients; these tables hold the clients, tokens and consents.
    "oauth_client",
    "oauth_access_token",
    "oauth_refresh_token",
    "oauth_consent",
    "oauth_client_assertion",
    "oauth_client_resource",
    "oauth_resource",
    "agent_connection_endings",
    // References agent_tokens; emptying one requires emptying the other.
    "agent_activity",
    "agent_tokens",
    "external_agent_codes",
    "external_agent_sessions",
    "slack_connection",
    "task_decision_tokens",
    "employee_invites",
    "managed_ticket",
    // Live's own sandboxes: their secrets, and a preview holds no previews.
    "sandbox_runs",
    "sandboxes",
  ],
  /** The singleton instance row stays; these columns are cleared. All are nullable. */
  nullColumns: [
    // Cleared together with the hash: the table's check wants both or neither.
    "instance.setup_expires_at",
    "instance.setup_token_hash",
    "instance.encrypted_instance_credential",
    "instance.encrypted_broccoli_ai_token",
    "instance.encrypted_openrouter_key",
    "instance.encrypted_mail_secret",
    "instance.encrypted_google_maps_key",
  ],
  /** Columns that match the pattern but hold no secret, each with its reason. */
  allowed: {} as Record<string, string>,
} as const;

/** Column names the final scan and the guard test treat as secret-looking. */
export const SECRET_COLUMN = /token|secret|password|credential/i;
