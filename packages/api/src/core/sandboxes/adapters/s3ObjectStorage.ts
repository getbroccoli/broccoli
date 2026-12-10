import { createReadStream, createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import type { Readable } from "node:stream";

/** A bucket and the credentials that reach it. */
export interface S3Location {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** Objects of one instance, named without the instance's prefix. */
export interface ObjectStorage {
  put(name: string, file: string, signal?: AbortSignal): Promise<void>;
  /** Writes the object to `file`; false when there is none. */
  get(name: string, file: string, signal?: AbortSignal): Promise<boolean>;
  has(name: string, signal?: AbortSignal): Promise<boolean>;
  delete(name: string, signal?: AbortSignal): Promise<void>;
  /** Whether the bucket answers these credentials. */
  reachable(signal?: AbortSignal): Promise<boolean>;
}

export function createS3ObjectStorage(config: S3Location, prefix: string): ObjectStorage {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  const Bucket = config.bucket;
  const missing = (error: unknown) =>
    error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404;
  return {
    async put(name, file, signal) {
      const upload = new Upload({
        client,
        params: { Bucket, Key: prefix + name, Body: createReadStream(file) },
      });
      signal?.addEventListener("abort", () => void upload.abort(), { once: true });
      await upload.done();
    },
    async get(name, file, signal) {
      try {
        const { Body } = await client.send(new GetObjectCommand({ Bucket, Key: prefix + name }), {
          abortSignal: signal,
        });
        await pipeline(Body as Readable, createWriteStream(file, { flags: "wx", mode: 0o600 }));
        return true;
      } catch (error) {
        if (missing(error)) return false;
        throw error;
      }
    },
    async has(name, signal) {
      const { KeyCount } = await client.send(
        new ListObjectsV2Command({ Bucket, Prefix: prefix + name, MaxKeys: 1 }),
        { abortSignal: signal },
      );
      return (KeyCount ?? 0) > 0;
    },
    async delete(name, signal) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: prefix + name }), {
        abortSignal: signal,
      });
    },
    async reachable(signal) {
      try {
        await client.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, MaxKeys: 1 }), {
          abortSignal: signal,
        });
        return true;
      } catch {
        return false;
      }
    },
  };
}
