import { z } from "zod";
import { DecisionsError } from "@getbroccoli/sdk/ai";

import { urlUnder } from "../../utils";
import { parseJson, postJson, readBody, refusal } from "./decisions";

/** Lets the relay tell Broccoli from scanners; not a secret. */
// shortcut: Broccoli has no release version yet; send it here once releases carry one.
export const BROCCOLI_CLIENT_HEADERS = { "x-broccoli-client": "broccoli/0.0.0" };

/** Where the install keeps its Broccoli AI token; null until the first one is issued. */
export interface BroccoliAiTokenStore {
  read(): Promise<string | null>;
  save(token: string): Promise<void>;
}

/** Sends requests with the install's free Broccoli AI token, replacing it once when the relay refuses it. */
export interface BroccoliAiSession {
  /** The install's free token, issued when it has none. */
  current(url: string): Promise<string>;
  send<Answer>(
    url: string,
    send: (token: string) => Promise<Answer>,
    unauthorized: (error: unknown) => boolean,
  ): Promise<Answer>;
}

const ISSUE_TIMEOUT_MS = 30_000;

const issuedTokenSchema = z.object({ token: z.string().min(1) });

/**
 * The stored token, issued when missing. One caller at a time reads, issues and saves, and an
 * issued token stays in memory until it is saved, since the relay gives an address only one
 * free token.
 */
export function createBroccoliAiSession(tokens: BroccoliAiTokenStore): BroccoliAiSession {
  let unsaved: string | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const tokenOtherThan = async (url: string, rejected: string | null): Promise<string> => {
    if (unsaved !== null) {
      await tokens.save(unsaved);
      unsaved = null;
    }
    const stored = await tokens.read();
    if (stored !== null && stored !== rejected) {
      return stored;
    }
    unsaved = await issueToken(url);
    await tokens.save(unsaved);
    const token = unsaved;
    unsaved = null;
    return token;
  };
  const oneAtATime = (url: string, rejected: string | null): Promise<string> => {
    const next = queue.then(() => tokenOtherThan(url, rejected));
    queue = next.catch(() => undefined);
    return next;
  };
  const current = (url: string) => oneAtATime(url, null);
  /** A new token unless another request already replaced `rejected`. */
  const replace = (url: string, rejected: string) => oneAtATime(url, rejected);
  return {
    current,
    send: async (url, send, unauthorized) => {
      const token = await current(url);
      try {
        return await send(token);
      } catch (error) {
        if (!unauthorized(error)) {
          throw error;
        }
        return send(await replace(url, token));
      }
    },
  };
}

async function issueToken(url: string): Promise<string> {
  const response = await postJson(
    urlUnder(url, "v1/tokens").href,
    BROCCOLI_CLIENT_HEADERS,
    ISSUE_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw await refusal(response);
  }
  const parsed = issuedTokenSchema.safeParse(parseJson(await readBody(response)));
  if (!parsed.success) {
    throw new DecisionsError("Broccoli AI issued an unreadable token", false);
  }
  return parsed.data.token;
}
