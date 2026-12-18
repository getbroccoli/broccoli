import { type Decisions } from "@getbroccoli/sdk/ai";

import { urlUnder } from "../../utils";

import {
  BROCCOLI_CLIENT_HEADERS,
  createBroccoliAiSession,
  type BroccoliAiSession,
  type BroccoliAiTokenStore,
} from "./broccoliAiSession";
import { createDecisions, UnauthorizedDecisionsError } from "./decisions";
import { createOriginalFileReader, type OriginalFileRead } from "./originalFileRead";

/**
 * Where AI decisions go: OpenRouter with the install's key, Broccoli AI with a free token, or
 * Broccoli AI with the credential a managed instance's init carried.
 */
export type DecisionsSource =
  | { kind: "openrouter"; url: string; key: string }
  | { kind: "broccoli_ai"; url: string }
  | { kind: "broccoli_ai_instance"; url: string; credential: string };

/** Decisions whose source is picked per request, and the Broccoli AI token they use. */
export interface ResolvedDecisions extends Decisions {
  /** Reads a whole file through `source`, the one chosen when the owner allowed it. */
  readOriginalFile(source: DecisionsSource, request: OriginalFileRead): Promise<unknown>;
  /** Makes sure the install holds a Broccoli AI token, issuing one when it has none. */
  prepareBroccoliAi(url: string): Promise<void>;
}

/**
 * Decisions and reads that pick their source on every request through `readSource`, so a source
 * the owner chooses later applies at once. Broccoli AI gets a token on first use and a new one
 * once when the relay no longer knows it.
 */
export function createResolvedDecisions({
  readSource,
  ...authentication
}: {
  readSource: () => Promise<DecisionsSource>;
} & ({ session: BroccoliAiSession } | { tokens: BroccoliAiTokenStore })): ResolvedDecisions {
  const session =
    "session" in authentication
      ? authentication.session
      : createBroccoliAiSession(authentication.tokens);
  /** Sends one request to the source of the moment, with a new Broccoli AI token once if needed. */
  const askSource = async <T>(
    source: DecisionsSource,
    ask: (connection: SourceConnection) => Promise<T>,
  ): Promise<T> => {
    if (source.kind === "openrouter") {
      return ask({ ...OPENROUTER_PATHS, url: source.url, credential: source.key, headers: {} });
    }
    if (source.kind === "broccoli_ai_instance") {
      // Orchestration issued the credential; there is no other one to try.
      return ask({
        ...RELAY_PATHS,
        url: source.url,
        credential: source.credential,
        headers: BROCCOLI_CLIENT_HEADERS,
      });
    }
    return session.send(
      source.url,
      (token) =>
        ask({
          ...RELAY_PATHS,
          url: source.url,
          credential: token,
          headers: BROCCOLI_CLIENT_HEADERS,
        }),
      (error) => error instanceof UnauthorizedDecisionsError,
    );
  };
  return {
    decide: async (state, questions, options) =>
      askSource(await readSource(), ({ url, decisionsPath, credential, headers }) =>
        createDecisions({
          endpoint: urlUnder(url, decisionsPath).href,
          credential,
          headers,
        }).decide(state, questions, options),
      ),
    readOriginalFile: (source, request) =>
      askSource(source, ({ url, chatCompletionsPath, credential, headers }) =>
        createOriginalFileReader({
          endpoint: urlUnder(url, chatCompletionsPath).href,
          credential,
          headers,
        }).readOriginalFile(request),
      ),
    prepareBroccoliAi: async (url) => {
      await session.current(url);
    },
  };
}

/** Where one request goes, as whom. */
interface SourceConnection {
  url: string;
  decisionsPath: string;
  chatCompletionsPath: string;
  credential: string;
  headers: Record<string, string>;
}

/** The relay speaks OpenRouter's contracts, with decisions under its own path. */
const OPENROUTER_PATHS = {
  decisionsPath: "alpha/decisions",
  chatCompletionsPath: "v1/chat/completions",
};
const RELAY_PATHS = { decisionsPath: "v1/decisions", chatCompletionsPath: "v1/chat/completions" };
