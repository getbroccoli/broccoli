import type { IncomingHttpHeaders } from "node:http";

import express from "express";
import type { Logger } from "@getbroccoli/sdk";
import type { DomainEvent, EventHandlers } from "@getbroccoli/sdk/events";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { requireSignedIn, type SecurityContext } from "@getbroccoli/sdk/security";

import { type DispatchListener, tabOf } from "../events";
import { type RecordChanged, readableChanges, registrationOf } from "../records";
import { sendApplicationError } from "../sendApplicationError";
import type { SecurityResolver } from "../security";

/** Often enough that proxies never close a quiet stream. */
const HEARTBEAT_MS = 25_000;
/** The messages a stream sends, each only telling the page what to read again. Never data. */
const AGENT_CONNECTION_CHANGED = recordsChanged([
  { type: "agent_connection" },
  { type: "ended_agent_connection" },
  { type: "agent_token" },
]);
/** A call is the person's own row, so its type alone tells their streams what to read again. */
const AGENT_ACTIVITY_RECORDED = recordsChanged([{ type: "agent_activity" }]);
const SESSION_CHANGED = nudge("session.changed");
/** Above this many changed records, a message names their types only. */
const RECORDS_CAP = 100;

/**
 * `GET /api/live`: a server-sent events stream per signed-in browser tab that tells the page when
 * to read again, so the page shows a change at once without the stream carrying any data. Streams
 * live in this process; one API process serves an instance.
 */
export interface LiveNudges {
  router: express.Router;
  /** Nudges a person's open streams after their agent connection changes or their agent calls a tool. */
  events: EventHandlers;
  /**
   * After each dispatch that changed records, sends each stream one message naming the changed
   * records its user may read, except to the tab that changed them; or, when what the user may
   * do changed, one telling the page to read the session again.
   */
  dispatches: DispatchListener;
  /** Ends every open stream, so the server can stop without waiting for them. */
  close(): void;
}

/** One open stream: its tab's request headers, read again on each change, and what the session allowed then. */
interface Stream {
  response: express.Response;
  headers: IncomingHttpHeaders;
  tab: string | null;
  session: string;
}

/** Reads who opens a stream, renewing their session, or answers why they may not. */
async function signInStream(
  resolveSecurity: SecurityResolver,
  request: express.Request,
  response: express.Response,
): Promise<{ userId: string; session: string } | null> {
  try {
    const { security, renewedCookies } = await resolveSecurity(request.headers);
    const signedIn = requireSignedIn(security);
    if (!signedIn.user) {
      response.sendStatus(401);
      return null;
    }
    if (renewedCookies.length > 0) response.set("Set-Cookie", renewedCookies);
    return { userId: signedIn.user.userId, session: sessionOf(signedIn) };
  } catch (error) {
    sendApplicationError(error, response);
    return null;
  }
}

export function createLiveNudges(
  resolveSecurity: SecurityResolver,
  recordTypes: () => RecordTypeRegistry,
  logger: Logger,
): LiveNudges {
  const streams = new Map<string, Set<Stream>>();
  let closed = false;

  const router = express.Router().get("/live", async (request, response) => {
    const signedIn = await signInStream(resolveSecurity, request, response);
    if (!signedIn) return;
    const { userId, session } = signedIn;
    // The tab may have gone, or the server begun stopping, while the session was read.
    if (closed || response.destroyed) {
      response.end();
      return;
    }
    openEventStream(response);
    const stream = { response, headers: request.headers, tab: tabOf(request.query.tab), session };
    const own = streams.get(userId) ?? new Set();
    streams.set(userId, own.add(stream));
    const heartbeat = setInterval(() => response.write(": heartbeat\n\n"), HEARTBEAT_MS);
    response.on("close", () => {
      clearInterval(heartbeat);
      own.delete(stream);
      if (own.size === 0) streams.delete(userId);
    });
  });

  const send = (userId: string, message: string) => {
    for (const { response } of streams.get(userId) ?? []) response.write(message);
    return Promise.resolve();
  };

  const nudgeRecords = recordNudges(resolveSecurity, recordTypes, logger);
  // One dispatch at a time, so a burst of saves reads each stream's session one save after another.
  let nudging = Promise.resolve();

  return {
    router,
    events: {
      // Sent only to the person's own streams, which is their whole read reach for these rows.
      "agentAccess.connection_changed": ({ userId }) => send(userId, AGENT_CONNECTION_CHANGED),
      "agentAccess.activity_recorded": ({ userId }) => send(userId, AGENT_ACTIVITY_RECORDED),
    },
    dispatches(events, originTab) {
      const changes = events.flatMap(recordChangeOf);
      // Not awaited: a save answers without waiting for the streams.
      if (changes.length > 0) {
        const open = [...streams.values()].flatMap((own) => [...own]);
        nudging = nudging.then(() => nudgeRecords(open, changes, originTab));
      }
      return Promise.resolve();
    },
    close() {
      closed = true;
      for (const { response } of [...streams.values()].flatMap((own) => [...own])) response.end();
    },
  };
}

/**
 * Tells each stream of the changed records its user may read, or to read the session again when
 * what the user may do changed. Each stream's user is read again, so a changed manager already counts.
 */
function recordNudges(
  resolveSecurity: SecurityResolver,
  recordTypes: () => RecordTypeRegistry,
  logger: Logger,
) {
  const nudgeStream = async (
    stream: Stream,
    changes: RecordChanged[],
    originTab: string | null,
  ) => {
    if (stream.response.writableEnded) return;
    // A stream cannot send a renewed cookie, so it leaves renewal to the tab's own requests.
    const { security } = await resolveSecurity(stream.headers, { renew: false });
    const user = security?.user;
    if (!security || !user) {
      // Signed out or removed: the page finds out when it reconnects.
      stream.response.end();
      return;
    }
    const session = sessionOf(security);
    const profileChanged = changes.some(
      ({ recordType, recordId }) =>
        recordType === "permission_profile" && user.permissionProfiles.includes(recordId),
    );
    if (session !== stream.session || profileChanged) {
      stream.session = session;
      stream.response.write(SESSION_CHANGED);
      return;
    }
    if (stream.tab !== null && stream.tab === originTab) return;
    const registry = recordTypes();
    const readable = await readableChanges(security, registry, changes);
    // A type nobody registered has no reading rule to check: everyone hears of it, without ids.
    const unregistered = changes.filter(({ recordType }) => !registrationOf(registry, recordType));
    const message = recordsMessage(readable, unregistered);
    if (message) stream.response.write(message);
  };
  return async (open: readonly Stream[], changes: RecordChanged[], originTab: string | null) => {
    await Promise.all(
      open.map((stream) =>
        nudgeStream(stream, changes, originTab).catch((error: unknown) => {
          // The stream stays open: the next change tries again.
          logger.error({ err: error }, "Live record nudge failed");
        }),
      ),
    );
  };
}

function recordChangeOf(event: DomainEvent): RecordChanged[] {
  return event.type === "records.changed" ? [event.payload] : [];
}

/** What the session allows: whom it acts as and with which profiles. */
function sessionOf({ user, actor }: SecurityContext): string {
  return JSON.stringify([user, actor]);
}

/** The message naming the changed records, without fields or values; null for none. */
function recordsMessage(readable: RecordChanged[], unregistered: RecordChanged[]): string | null {
  const records = new Map<string, { type: string; id?: string; operation?: string }>();
  for (const { recordType: type, recordId: id, operation } of readable) {
    records.set(`${type}:${id}:${operation}`, { type, id, operation });
  }
  for (const { recordType, operation, fields } of unregistered) {
    const type =
      recordType === "company" &&
      operation === "UPDATED" &&
      fields.length === 1 &&
      fields[0] === "currency"
        ? "company.currency"
        : recordType;
    records.set(type, { type });
  }
  if (records.size === 0) return null;
  const named =
    records.size > RECORDS_CAP
      ? [...new Set([...records.values()].map(({ type }) => type))].map((type) => ({ type }))
      : [...records.values()];
  return `data: ${JSON.stringify({ type: "records.changed", records: named })}\n\n`;
}

function openEventStream(response: express.Response): void {
  response
    .status(200)
    .set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      // Tells a buffering proxy to pass each message on at once.
      "X-Accel-Buffering": "no",
    })
    // A proxy may hold the headers back until the first bytes, so the stream opens with a comment.
    .write(": open\n\n");
}

function nudge(type: string): string {
  return `data: ${JSON.stringify({ type })}\n\n`;
}

/** A records.changed message naming only types, for rows no reach check filters. */
function recordsChanged(records: readonly { type: string }[]): string {
  return `data: ${JSON.stringify({ type: "records.changed", records })}\n\n`;
}
