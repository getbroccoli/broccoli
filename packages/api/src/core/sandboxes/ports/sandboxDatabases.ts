/**
 * The sandbox Postgres server, reached with its admin login on the maintenance database only. Each
 * sandbox has one database and one bounded role, both named after the sandbox id.
 */
export interface SandboxDatabases {
  /** Creates the role and its database unless they exist, with CONNECT only for that role. */
  create(sandboxId: string, password: string): Promise<void>;
  /** Lets the role log in again, with a fresh password. */
  allowLogin(sandboxId: string, password: string): Promise<void>;
  /** Stops the role logging in and ends its sessions; a missing role counts as done. */
  endLogin(sandboxId: string): Promise<void>;
  /** Drops the database, then the role; missing ones count as done. */
  drop(sandboxId: string): Promise<void>;
  /** Free bytes on the sandbox server's data volume. */
  freeBytes(): Promise<number>;
  /** The database's size in bytes, measured from the maintenance database; null when it is absent. */
  sizeBytes(sandboxId: string): Promise<number | null>;
  /** The role's connection URL on the sandbox server. */
  roleUrl(sandboxId: string, password: string): string;
}
