import assert from "node:assert/strict";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Jobs } from "@getbroccoli/sdk/jobs";

import { createLogger } from "../../src/core/logger";
import { createBankAccountService } from "../../src/modules/employees";
import { companyService, mailSettings } from "./services";
import { testTransactor } from "./testTransactor";

/** The bank account service on `orm` with test defaults; `sentJobs` records the email jobs it queues. */
export function bankAccountService(
  orm: Orm,
  options: NonNullable<Parameters<typeof mailSettings>[1]> = {},
) {
  const sentJobs: {
    name: "employees.emailBankDetailsChanged";
    payload: Jobs["employees.emailBankDetailsChanged"];
  }[] = [];
  const service = createBankAccountService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    mailSettings: mailSettings(orm, options),
    readCompany: companyService(orm).readStoredCompany,
    jobs: {
      send: (_tx, name, payload) => {
        assert.equal(name, "employees.emailBankDetailsChanged");
        assert("historyId" in payload && "removed" in payload);
        sentJobs.push({ name: "employees.emailBankDetailsChanged", payload });
        return Promise.resolve();
      },
    },
  });
  return { ...service, sentJobs };
}
