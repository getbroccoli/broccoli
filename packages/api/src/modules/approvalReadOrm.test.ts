import { Transaction, type Orm, type OrmTransaction } from "@getbroccoli/sdk/db";
import { expect, test } from "vitest";

import { createApprovalReadOrm } from "./approvalReadOrm";

test("routes captured ORM methods through overlapping scopes and restores the outer scope after an error", async () => {
  const { orm: scopedOrm, readIn } = createApprovalReadOrm(driver("pool") as unknown as Orm);
  const orm = scopedOrm as unknown as ReturnType<typeof driver>;
  const root = orm.select;
  const expectReads = (label: string) => {
    expect([orm.select(), root()]).toEqual([label, label]);
  };

  const firstEntered = Promise.withResolvers<void>();
  const secondEntered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const marker = new Error("nested read failed");
  expectReads("pool");

  await Promise.all([
    readIn(transaction("first"), async () => {
      firstEntered.resolve();
      expectReads("first");
      await release.promise;
      expectReads("first");
      await expect(
        readIn(transaction("nested"), async () => {
          await Promise.resolve();
          expectReads("nested");
          throw marker;
        }),
      ).rejects.toBe(marker);
      expectReads("first");
    }),
    readIn(transaction("second"), async () => {
      secondEntered.resolve();
      expectReads("second");
      await release.promise;
      expectReads("second");
    }),
    (async () => {
      await Promise.all([firstEntered.promise, secondEntered.promise]);
      try {
        expectReads("pool");
      } finally {
        release.resolve();
      }
    })(),
  ]);

  expectReads("pool");
});

function driver(label: string): { select: () => string } {
  const db = {
    select() {
      expect(this).toBe(db);
      return label;
    },
  };
  return db;
}

function transaction(label: string): Transaction {
  return new Transaction(driver(label) as unknown as OrmTransaction, 0);
}
