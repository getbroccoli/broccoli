import { z } from "zod";

/** Object storage that keeps a managed instance's release backups outside its pod. */
export interface ManagedReleaseBackupsEnv {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const optional = (schema: z.ZodType<string>) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    schema.optional(),
  );

export const managedBackupVariables = {
  MANAGED_BACKUP_S3_ENDPOINT: optional(z.url({ protocol: /^https?$/ })),
  MANAGED_BACKUP_S3_REGION: optional(z.string()),
  MANAGED_BACKUP_S3_BUCKET: optional(z.string()),
  MANAGED_BACKUP_S3_ACCESS_KEY_ID: optional(z.string()),
  MANAGED_BACKUP_S3_SECRET_ACCESS_KEY: optional(z.string()),
};
export const managedBackupVariableNames = Object.keys(
  managedBackupVariables,
) as (keyof typeof managedBackupVariables)[];

type Variables = z.output<z.ZodObject<typeof managedBackupVariables>>;

/** All five variables or none: half a configuration is a mistake, not a switch. */
export function checkManagedBackups(
  variables: Variables,
  refuse: (name: string, message: string) => void,
): void {
  if (managedBackupVariableNames.every((name) => variables[name] === undefined)) return;
  for (const name of managedBackupVariableNames) {
    if (variables[name] === undefined) refuse(name, "Required when release backup storage is set");
  }
}

export interface ManagedBackupsDeployment {
  /** Where release backups are kept; unset means this instance cannot release builds. */
  releaseBackups?: ManagedReleaseBackupsEnv;
}

/** `{ releaseBackups }` when all five are set, to spread into the deployment. */
export function managedBackupEnv(variables: Variables): ManagedBackupsDeployment {
  const { MANAGED_BACKUP_S3_ENDPOINT: endpoint, MANAGED_BACKUP_S3_REGION: region } = variables;
  const { MANAGED_BACKUP_S3_BUCKET: bucket } = variables;
  const accessKeyId = variables.MANAGED_BACKUP_S3_ACCESS_KEY_ID;
  const secretAccessKey = variables.MANAGED_BACKUP_S3_SECRET_ACCESS_KEY;
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) return {};
  return { releaseBackups: { endpoint, region, bucket, accessKeyId, secretAccessKey } };
}
