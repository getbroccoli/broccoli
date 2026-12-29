import {
  EXAMPLE_MODULES,
  expect,
  RESEND_CHOICE,
  SAVE_MAIL_SETTINGS,
  signInEmployee,
  startMailTestEnv,
  test,
} from "#test/support";

test("a person saves their bank details, is emailed without them, and only Finance reads them", async () => {
  const { env, owner, resend } = await startMailTestEnv({ modules: EXAMPLE_MODULES });
  expect(
    await (await owner.graphql(SAVE_MAIL_SETTINGS, { input: RESEND_CHOICE })).json(),
  ).toMatchObject({ data: { system: { saveMailSettings: { error: null } } } });
  const aisha = await signInEmployee(env, "Aisha");
  const finance = await signInEmployee(env, "Lena", ["acme.example.FINANCE"]);
  const manager = await signInEmployee(env, "Tom");
  await env.seed.manager(aisha.id, manager.id);

  const saved = await aisha.browser.graphql(SET_BANK_ACCOUNT, {
    id: aisha.id,
    account: { accountName: "Aisha Begum", sortCode: "20-15-75", accountNumber: "31261234" },
  });

  expect(await saved.json()).toEqual({
    data: {
      employees: {
        setBankAccount: {
          employee: {
            id: aisha.id,
            bankDetails: {
              canChange: true,
              account: {
                sortCode: "201575",
                accountNumber: "31261234",
                accountName: "Aisha Begum",
                rollNumber: null,
                changedAt: expect.any(String) as unknown,
              },
            },
          },
          historyLine: { id: expect.any(String) as unknown },
          error: null,
        },
      },
    },
  });
  await expect.poll(() => resend.emails.length, { timeout: 15_000 }).toBe(1);
  const email = resend.emails[0]!.body;
  expect(email.to).toEqual([await emailOf(aisha.browser, aisha.id)]);
  const sent = JSON.stringify(email);
  for (const secret of ["201575", "20-15-75", "31261234"]) expect(sent).not.toContain(secret);
  expect(await readBankDetails(finance.browser, aisha.id)).toEqual({
    account: { accountNumber: "31261234" },
    canChange: false,
  });
  expect(await readBankDetails(manager.browser, aisha.id)).toBeNull();
});

type Browser = Awaited<ReturnType<typeof signInEmployee>>["browser"];

const SET_BANK_ACCOUNT = `mutation SetBankAccount($id: ID!, $account: BankAccountInput) {
  employees {
    setBankAccount(input: { id: $id, account: $account }) {
      employee { id bankDetails { canChange account { sortCode accountNumber accountName rollNumber changedAt } } }
      historyLine { id }
      error { __typename ... on InvalidInputError { fields { field code } } }
    }
  }
}`;

async function emailOf(browser: Browser, id: string) {
  const response = await browser.graphql("query ($id: ID!) { employee(id: $id) { email } }", {
    id,
  });
  return ((await response.json()) as { data: { employee: { email: string } } }).data.employee.email;
}

async function readBankDetails(browser: Browser, id: string) {
  const response = await browser.graphql(
    "query ($id: ID!) { employee(id: $id) { bankDetails { account { accountNumber } canChange } } }",
    { id },
  );
  const body = (await response.json()) as {
    data: { employee: { bankDetails: unknown } | null };
  };
  return body.data.employee?.bankDetails;
}
