import { expect, it } from "vitest";
import { z } from "zod";

import { createUploadTicketSigner } from "./uploadTicket";

const schema = z.object({
  userId: z.string(),
  clientId: z.string(),
  connectionId: z.string(),
  recordType: z.string(),
  recordId: z.string(),
  fileName: z.string(),
});
const subject = {
  userId: "owner",
  clientId: "client",
  connectionId: "connection",
  recordType: "acme.example.Item",
  recordId: "I-1",
  fileName: "plan.pdf",
};
const key = Buffer.alloc(32, 1).toString("base64url");
const now = new Date("2026-01-15T10:00:00Z");
const attachment = createUploadTicketSigner("broccoli record attachment upload", schema);
// Both readers accept the same claims, so the purpose alone must separate the signatures.
const modulePackage = createUploadTicketSigner("broccoli module package upload", schema);

it("reads the record and file name bound to a fresh attachment ticket", () => {
  const { ticket, expiresAt } = attachment.signUploadTicket(subject, key, now);
  expect(expiresAt).toEqual(new Date("2026-01-15T10:10:00Z"));
  expect(attachment.readUploadTicket(ticket, key, now)).toEqual({
    ...subject,
    expiresAt,
    jti: expect.stringMatching(/\S/) as string,
  });
});

it.each([
  ["attachment", attachment, modulePackage],
  ["module package", modulePackage, attachment],
] as const)("refuses a %s ticket under the other signing purpose", (_name, issuer, reader) => {
  const { ticket } = issuer.signUploadTicket(subject, key, now);
  expect(reader.readUploadTicket(ticket, key, now)).toBeNull();
});

it("refuses an attachment ticket with a changed signature", () => {
  const { ticket } = attachment.signUploadTicket(subject, key, now);
  const [claims, signature] = ticket.split(".") as [string, string];
  const changed = (signature[0] === "a" ? "b" : "a") + signature.slice(1);
  expect(attachment.readUploadTicket(claims + "." + changed, key, now)).toBeNull();
});

it("refuses an attachment ticket at its expiry", () => {
  const { ticket, expiresAt } = attachment.signUploadTicket(subject, key, now);
  expect(attachment.readUploadTicket(ticket, key, expiresAt)).toBeNull();
});

it("reads an otherwise valid attachment ticket just under 6000 characters", () => {
  const recordId = "x".repeat(4277);
  const { ticket, expiresAt } = attachment.signUploadTicket({ ...subject, recordId }, key, now);

  expect(ticket).toHaveLength(5999);
  expect(attachment.readUploadTicket(ticket, key, now)).toEqual({
    ...subject,
    recordId,
    expiresAt,
    jti: expect.stringMatching(/\S/) as string,
  });
});

it("refuses an otherwise valid attachment ticket longer than 6000 characters", () => {
  const { ticket } = attachment.signUploadTicket(
    { ...subject, recordId: "x".repeat(4279) },
    key,
    now,
  );

  expect(ticket.length).toBeGreaterThan(6000);
  expect(attachment.readUploadTicket(ticket, key, now)).toBeNull();
});
