import { describe, expect, it } from "vitest";

import { renderClaimPaid } from "./claimPaid.email";

describe("renderClaimPaid", () => {
  it("lists each claim, the method and the reference", () => {
    const email = renderClaimPaid({
      paidOn: "Wed 16 Dec",
      method: "bank_transfer",
      reference: "ACME-EXP-16DEC",
      claims: [
        { title: "Leeds client visit", total: "£186.40" },
        { title: "Pret A Manger", total: "£4.20" },
      ],
    });
    expect(email.subject).toBe("Your expense claims were paid");
    expect(email.blocks.map(({ text }) => text)).toEqual([
      "Finance marked these claims paid on Wed 16 Dec by bank transfer. Reference ACME-EXP-16DEC.",
      "Leeds client visit · £186.40",
      "Pret A Manger · £4.20",
    ]);
  });

  it("omits the reference when there is none", () => {
    const email = renderClaimPaid({
      paidOn: "Tue 8 Dec",
      method: "payroll",
      reference: null,
      claims: [{ title: "Team lunch", total: "£86.00" }],
    });
    expect(email.subject).toBe("Your expense claim was paid");
    expect(email.blocks[0]).toMatchObject({
      text: "Finance marked this claim paid on Tue 8 Dec through payroll.",
    });
  });

  it("leaves out the method when it is another one", () => {
    const email = renderClaimPaid({
      paidOn: "Tue 8 Dec",
      method: "other",
      reference: null,
      claims: [{ title: "Team lunch", total: "£86.00" }],
    });
    expect(email.blocks[0]).toMatchObject({
      text: "Finance marked this claim paid on Tue 8 Dec.",
    });
  });
});
