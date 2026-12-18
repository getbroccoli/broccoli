import {
  aiSettings,
  DEFAULT_RECEIPT_READING,
  expect,
  OWNER,
  PNG,
  startFakeReceiptService,
  test,
  TEST_SECRET_BOX,
} from "#test/support";

test("shares one Broccoli AI token between decisions and receipt reading after a failed token save", async ({
  orm,
}) => {
  const fake = await startFakeReceiptService();
  let refuseTokenSave = true;
  const settings = aiSettings(orm, {
    url: fake.url,
    secretBox: {
      encrypt: (plaintext) => {
        if (refuseTokenSave) {
          refuseTokenSave = false;
          throw new Error("Token save failed");
        }
        return TEST_SECRET_BOX.encrypt(plaintext);
      },
      decrypt: (encrypted) => TEST_SECRET_BOX.decrypt(encrypted),
    },
  });
  await settings.setReceiptReading(OWNER, true);

  await expect(settings.save(OWNER, { source: "broccoli_ai" })).rejects.toThrow(
    "Token save failed",
  );

  const result = await settings.receiptReader.readReceipt({ bytes: PNG, categoryNames: [] });

  expect(result).toEqual({ status: "read", reading: DEFAULT_RECEIPT_READING });
  expect(fake.tokenRequests()).toHaveLength(1);
  const [token] = fake.issuedTokens();
  expect(fake.receiptRequests()).toMatchObject([{ headers: { authorization: `Bearer ${token}` } }]);
});
