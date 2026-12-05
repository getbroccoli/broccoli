import { expect, it } from "vitest";
import { readUploadTicket, signUploadTicket } from "./uploadTicket";

const subject = { userId: "owner", clientId: "client", connectionId: "connection" };
const key = Buffer.alloc(32, 1).toString("base64url");
const now = new Date("2026-01-15T10:00:00Z");

it("reads the subject of a fresh ticket up to its ten-minute expiry", () => {
  const { ticket, expiresAt } = signUploadTicket(subject, key, now);
  expect(expiresAt).toEqual(new Date("2026-01-15T10:10:00Z"));
  expect(readUploadTicket(ticket, key, new Date(+expiresAt - 1))).toEqual({
    ...subject,
    expiresAt,
    jti: expect.stringMatching(/\S/) as string,
  });
});

it("refuses a ticket with one changed byte", () => {
  const { ticket } = signUploadTicket(subject, key, now);
  const middle = Math.floor(ticket.length / 2);
  const changed =
    ticket.slice(0, middle) + (ticket[middle] === "a" ? "b" : "a") + ticket.slice(middle + 1);
  expect(readUploadTicket(changed, key, now)).toBeNull();
});

it("refuses a ticket signed with another key", () => {
  const { ticket } = signUploadTicket(subject, key, now);
  expect(readUploadTicket(ticket, Buffer.alloc(32, 2).toString("base64url"), now)).toBeNull();
});

it("refuses a ticket at the instant it expires", () => {
  const { ticket, expiresAt } = signUploadTicket(subject, key, now);
  expect(readUploadTicket(ticket, key, expiresAt)).toBeNull();
});

it("refuses a signed ticket over 2048 characters", () => {
  const { ticket } = signUploadTicket({ ...subject, userId: "u".repeat(1600) }, key, now);
  expect(ticket.length).toBeGreaterThan(2048);
  expect(readUploadTicket(ticket, key, now)).toBeNull();
});
