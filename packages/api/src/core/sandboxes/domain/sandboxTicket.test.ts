import { expect, it } from "vitest";
import { readSandboxTicket, signSandboxTicket } from "../domain";

const subject = {
  sandboxId: "a0023842-25ff-4ad0-b39c-f393a7ab378b",
  runId: "bbaf6155-ccc6-4954-aaca-fc864ca164c8",
  userId: "owner",
};
const key = Buffer.alloc(32, 1).toString("base64url");
const now = new Date("2026-01-01T10:00:00Z");

it("reads the sign-in subject and its two-minute expiry", () => {
  const ticket = signSandboxTicket(subject, key, now);
  const claims = readSandboxTicket(ticket, key);
  expect(claims?.jti).toMatch(/^[\w-]{22}$/);
  expect(claims).toEqual({
    ...subject,
    jti: claims?.jti,
    expiresAt: new Date("2026-01-01T10:02:00Z"),
  });
});

it("caps the signed ticket expiry at an earlier review deadline", () => {
  const deadline = new Date("2026-01-01T10:00:45Z");
  const ticket = signSandboxTicket(subject, key, now, deadline);
  expect(readSandboxTicket(ticket, key)?.expiresAt).toEqual(deadline);
});

it("refuses a ticket signed with a different sandbox key", () => {
  const ticket = signSandboxTicket(subject, Buffer.alloc(32, 2).toString("base64url"), now);
  expect(readSandboxTicket(ticket, key)).toBeNull();
});

it("refuses an oversized signed ticket", () => {
  const ticket = signSandboxTicket({ ...subject, userId: "u".repeat(1600) }, key, now);
  expect(ticket.length).toBeGreaterThan(2048);
  expect(readSandboxTicket(ticket, key)).toBeNull();
});
