import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";

const execFileAsync = promisify(execFile);
const REPOSITORY_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const COMPOSE_PROJECT = "broccoli-test";
const START_COMMAND = `docker compose -p ${COMPOSE_PROJECT} up -d --wait s3-test`;

/** A fresh bucket on TEST_S3_ENDPOINT, or else this checkout's throwaway S3 server, with the credentials that reach it. */
export async function createTestBucket() {
  const endpoint = process.env.TEST_S3_ENDPOINT?.trim() || `http://${await composeAddress()}`;
  const config = {
    endpoint,
    region: "us-east-1",
    bucket: `test-${randomUUID()}`,
    accessKeyId: "test-key",
    secretAccessKey: "test-secret",
  };
  await new S3Client({
    endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  }).send(new CreateBucketCommand({ Bucket: config.bucket }));
  return config;
}

async function composeAddress(): Promise<string> {
  const notRunning = `S3 storage for tests is not running. Start it with \`${START_COMMAND}\` or set TEST_S3_ENDPOINT.`;
  try {
    const { stdout } = await execFileAsync(
      "docker",
      ["compose", "-p", COMPOSE_PROJECT, "--profile", "test", "port", "s3-test", "8000"],
      { cwd: REPOSITORY_ROOT },
    );
    const address = stdout.trim();
    if (!address) throw new Error(notRunning);
    return address;
  } catch (error) {
    throw new Error(notRunning, { cause: error });
  }
}
