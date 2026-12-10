import { expect, it } from "vitest";

import { loadEnv } from "./env";

const MANAGED = {
  DATABASE_URL: "postgres://broccoli@localhost/broccoli",
  BROCCOLI_MODE: "managed",
  MANAGED_INSTANCE_ID: "slot-1",
};
const storage = {
  MANAGED_BACKUP_S3_ENDPOINT: "https://objects.example.com",
  MANAGED_BACKUP_S3_REGION: "eu-1",
  MANAGED_BACKUP_S3_BUCKET: "backups",
  MANAGED_BACKUP_S3_ACCESS_KEY_ID: "key-id",
  MANAGED_BACKUP_S3_SECRET_ACCESS_KEY: "secret",
};

it("reads the release backup storage of a managed instance", () => {
  expect(loadEnv({ ...MANAGED, ...storage }).deployment).toMatchObject({
    releaseBackups: {
      endpoint: "https://objects.example.com",
      region: "eu-1",
      bucket: "backups",
      accessKeyId: "key-id",
      secretAccessKey: "secret",
    },
  });
});

it("has no release backup storage unless it is set", () => {
  expect(loadEnv(MANAGED).deployment).not.toHaveProperty("releaseBackups");
});

it("refuses half-set release backup storage", () => {
  expect(() => loadEnv({ ...MANAGED, ...storage, MANAGED_BACKUP_S3_BUCKET: "" })).toThrow(
    /MANAGED_BACKUP_S3_BUCKET/,
  );
});

it("refuses release backup storage outside managed mode", () => {
  expect(() => loadEnv({ DATABASE_URL: MANAGED.DATABASE_URL, ...storage })).toThrow(
    /Only for BROCCOLI_MODE=managed/,
  );
});
