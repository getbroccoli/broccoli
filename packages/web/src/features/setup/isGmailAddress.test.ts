import { expect, it } from "vitest";

import { isGmailAddress } from "./isGmailAddress";

it.each(["qa_owner@gmail.com", "QA_Owner@GMail.COM", "qa_owner@googlemail.com"])(
  "recognises %s as a Gmail address",
  (email) => {
    expect(isGmailAddress(email)).toBe(true);
  },
);

it.each([
  "qa..owner@gmail.com",
  "avery@gmail.com.acme-corp.example",
  "qa_owner@notgmail.com",
  "qa_owner@mail.gmail.com",
  "qa_owner@gmail.co",
  "gmail.com@acme-corp.example",
  "",
  "gmail.com",
  "@gmail.com",
  "avery@gmail",
  "avery@acme-corp.example",
])("does not recognise %j as a Gmail address", (email) => {
  expect(isGmailAddress(email)).toBe(false);
});
