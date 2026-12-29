import {
  bankAccountService,
  employeeHistoryOf,
  expect,
  fakeMail,
  OWNER,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

test("a person saves their own bank details and reads the sort code back as six digits", async ({
  orm,
  seed,
}) => {
  const aisha = await joinedPerson(seed);
  const ctx = signedIn(orm, { employeeId: aisha.id, profiles: ["EMPLOYEE"] });
  const service = bankAccountService(orm);

  await service.setBankAccount(ctx, { id: aisha.id, account: AISHA_ACCOUNT });

  expect((await service.readBankDetails(ctx, [aisha.id])).get(aisha.id)).toEqual({
    account: {
      accountName: "Aisha Begum",
      sortCode: "201575",
      accountNumber: "31261234",
      rollNumber: null,
      changedAt: expect.any(Date) as unknown,
    },
    canChange: true,
  });
});

test("a save records a history line naming bank details without values, authored by the caller", async ({
  orm,
  seed,
}) => {
  const aisha = await joinedPerson(seed);
  const ctx = signedIn(orm, { employeeId: aisha.id, profiles: ["EMPLOYEE"] });

  const { historyLine } = await bankAccountService(orm).setBankAccount(ctx, {
    id: aisha.id,
    account: AISHA_ACCOUNT,
  });

  expect(historyLine).toMatchObject({
    recordType: "employee",
    recordId: aisha.id,
    operation: "UPDATED",
    author: { kind: "SIGNED_IN_USER", id: ctx.user!.userId },
    changes: [{ field: "bankDetails", oldValue: null, newValue: null }],
  });
  expect(await employeeHistoryOf(orm, aisha.id)).toEqual([historyLine]);
});

test("a person's own save emails them that they changed their bank details", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings({ linkOrigin: "https://saved.example.com" });
  const aisha = await joinedPerson(seed);
  const mail = fakeMail();
  const service = bankAccountService(orm, { mail });
  const ctx = signedIn(orm, { employeeId: aisha.id, profiles: ["EMPLOYEE"] });

  await service.setBankAccount(ctx, { id: aisha.id, account: AISHA_ACCOUNT });
  await runEmailJob(service);

  expect(mail.messages).toMatchObject([
    { to: "aisha@example.com", template: { name: "bankDetailsChanged" } },
  ]);
  const rendered = renderedText(mail.messages[0]!);
  expect(rendered).toContain("Your bank details changed");
  expect(rendered).toContain("You changed your bank details on");
  expect(rendered).toContain("If you didn't expect this, tell your HR team now.");
  expect(rendered).toContain(`https://saved.example.com/people/${aisha.id}`);
});

test("the email and its job carry none of the bank details", async ({ orm, seed }) => {
  await seed.mailSettings();
  const aisha = await joinedPerson(seed);
  const mail = fakeMail();
  const service = bankAccountService(orm, { mail });

  await service.setBankAccount(OWNER, { id: aisha.id, account: AISHA_ACCOUNT });
  await runEmailJob(service);

  const message = mail.messages[0]!;
  const sent = [
    renderedText(message),
    JSON.stringify(message.values),
    JSON.stringify(service.sentJobs[0]!.payload),
  ].join("\n");
  for (const detail of ["201575", "20-15-75", "31261234", "1234", "Aisha Begum"]) {
    expect(sent).not.toContain(detail);
  }
});

test("an admin's change names the admin in the email", async ({ orm, seed }) => {
  await seed.mailSettings();
  const robin = await seed.employee({ firstName: "Robin", lastName: "Reed" });
  const aisha = await joinedPerson(seed);
  const mail = fakeMail();
  const service = bankAccountService(orm, { mail });
  const admin = signedIn(orm, { employeeId: robin.id, profiles: ["EMPLOYEE", "ADMIN"] });

  await service.setBankAccount(admin, { id: aisha.id, account: AISHA_ACCOUNT });
  await runEmailJob(service);

  expect(renderedText(mail.messages[0]!)).toContain("Robin Reed changed your bank details on");
});

test("a change by a user with no employee is named as an admin's in the email", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const aisha = await joinedPerson(seed);
  const mail = fakeMail();
  const service = bankAccountService(orm, { mail });

  await service.setBankAccount(OWNER, { id: aisha.id, account: AISHA_ACCOUNT });
  await runEmailJob(service);

  expect(renderedText(mail.messages[0]!)).toContain("An admin changed your bank details on");
});

test("a removal deletes the bank details and emails that they were removed", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const aisha = await joinedPerson(seed);
  const mail = fakeMail();
  const service = bankAccountService(orm, { mail });
  await service.setBankAccount(OWNER, { id: aisha.id, account: AISHA_ACCOUNT });

  await service.setBankAccount(OWNER, { id: aisha.id, account: null });
  await service.jobs["employees.emailBankDetailsChanged"]!.run(service.sentJobs[1]!.payload);

  expect((await service.readBankDetails(OWNER, [aisha.id])).get(aisha.id)).toEqual({
    account: null,
    canChange: true,
  });
  expect(service.sentJobs[1]!.payload.removed).toBe(true);
  expect(renderedText(mail.messages[0]!)).toContain("An admin removed your bank details on");
});

test("removing bank details that were never saved changes nothing", async ({ orm, seed }) => {
  const aisha = await joinedPerson(seed);
  const service = bankAccountService(orm);

  const result = await service.setBankAccount(OWNER, { id: aisha.id, account: null });

  expect(result).toMatchObject({ employee: { id: aisha.id }, historyLine: null });
  expect(service.sentJobs).toEqual([]);
  expect(await employeeHistoryOf(orm, aisha.id)).toEqual([]);
});

test("a person who has not joined gets their bank details saved and no email", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const aisha = await seed.employee();
  const mail = fakeMail();
  const service = bankAccountService(orm, { mail });

  await service.setBankAccount(OWNER, { id: aisha.id, account: AISHA_ACCOUNT });
  await runEmailJob(service);

  expect((await service.readBankDetails(OWNER, [aisha.id])).get(aisha.id)?.account).toMatchObject({
    sortCode: "201575",
  });
  expect(mail.messages).toEqual([]);
});

test.for([
  { field: "account.sortCode", code: "invalid", account: { sortCode: "20-15-7" } },
  { field: "account.sortCode", code: "invalid", account: { sortCode: "20-AB-75" } },
  { field: "account.sortCode", code: "required", account: { sortCode: " - " } },
  { field: "account.accountNumber", code: "invalid", account: { accountNumber: "3126123" } },
  { field: "account.accountName", code: "required", account: { accountName: "  " } },
  { field: "account.accountName", code: "too_long", account: { accountName: "A".repeat(141) } },
  { field: "account.rollNumber", code: "too_long", account: { rollNumber: "R".repeat(19) } },
])(
  "refuses $field as $code and stores nothing",
  async ({ field, code, account }, { orm, seed }) => {
    const aisha = await joinedPerson(seed);
    const service = bankAccountService(orm);

    await expect(
      service.setBankAccount(OWNER, { id: aisha.id, account: { ...AISHA_ACCOUNT, ...account } }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT", fieldErrors: [{ field, code }] });
    expect((await service.readBankDetails(OWNER, [aisha.id])).get(aisha.id)?.account).toBeNull();
    expect(await employeeHistoryOf(orm, aisha.id)).toEqual([]);
    expect(service.sentJobs).toEqual([]);
  },
);

test("a refusal never repeats the input", async ({ orm, seed }) => {
  const aisha = await joinedPerson(seed);
  const invalid = {
    accountName: "B".repeat(141),
    sortCode: "20-15-7Q",
    accountNumber: "3126123Z",
    rollNumber: "ROLL-NUMBER-TOO-LONG",
  };

  const error = (await bankAccountService(orm)
    .setBankAccount(OWNER, { id: aisha.id, account: invalid })
    .catch((refusal: unknown) => refusal)) as { message: string; fieldErrors: unknown[] };

  expect(error.fieldErrors).toHaveLength(4);
  const said = JSON.stringify([error.message, error.fieldErrors]);
  for (const value of Object.values(invalid)) expect(said).not.toContain(value);
});

test("refuses an unknown person as not found", async ({ orm }) => {
  await expect(
    bankAccountService(orm).setBankAccount(OWNER, {
      id: "00000000-0000-4000-8000-000000000000",
      account: AISHA_ACCOUNT,
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

const AISHA_ACCOUNT = {
  accountName: "Aisha Begum",
  sortCode: "20-15-75",
  accountNumber: "31261234",
};

async function joinedPerson(seed: TestSeed) {
  const user = await seed.user({ email: "aisha@example.com" });
  return seed.employee({ email: "aisha@example.com", userId: user.id });
}

async function runEmailJob(service: ReturnType<typeof bankAccountService>) {
  const [job] = service.sentJobs;
  await service.jobs["employees.emailBankDetailsChanged"]!.run(job!.payload);
}

function renderedText(message: {
  template: { render: (values: never) => unknown };
  values: unknown;
}): string {
  return JSON.stringify(message.template.render(message.values as never));
}
