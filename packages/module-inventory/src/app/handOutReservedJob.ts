import type { Logger } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { Location } from "@getbroccoli/sdk/employees";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { assetRepository } from "../db";
import { assign, type HoldingActionDependencies } from "./handOut";
import { namesById } from "./namesOf";
import { HOLDING_RECORD_TYPE } from "./names";
import { HANDED_OUT_EMAIL } from "./holdingEmails";
import { BACK_IN_STOCK } from "./reservation";
import { changeAssets } from "./changeAssets";

type Dependencies = HoldingActionDependencies & {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  today?: () => CalendarDate;
};

/**
 * Every day at 06:00 London time, hands over the assets reserved until today, and puts back in
 * stock those whose person was removed or has left. A failed asset is logged and left for the next
 * run, and a day no run reached is caught up by the next one.
 */
export function handOutReservedJob(dependencies: Dependencies): JobHandlers {
  const { orm, transact, logger, employees, today = todayInLondon } = dependencies;
  return {
    "inventory.handOutReserved": {
      schedule: { cron: "0 6 * * *", timeZone: "Europe/London", payload: {} },
      expireInSeconds: 60 * 60,
      run: async () => {
        const day = today();
        const totals = { handedOut: 0, freed: 0, skipped: 0, failed: 0 };
        const due = await assetRepository(orm).dueReservations(day);
        const places = await employees.readLocations(
          PrincipalSecurityContext.system(),
          due.flatMap(({ locationId }) => locationId ?? []),
        );
        for (const { id: assetId } of due) {
          try {
            const outcome = await transact((tx) =>
              endReservation(dependencies, tx, { assetId, day, places }),
            );
            totals[outcome] += 1;
            logger.info({ assetId, outcome }, "Due reservation processed");
          } catch (error) {
            totals.failed += 1;
            logger.error(
              { assetId, kind: (error as Error | undefined)?.constructor?.name },
              "Reserved asset not handed out",
            );
          }
        }
        logger.info(totals, "Reserved assets handed out");
      },
      onFailed: () => {
        logger.error("Reserved assets not handed out: the daily run failed every attempt");
        return Promise.resolve();
      },
    },
  };
}

/** Hands one due asset over, or frees it when its person is no longer here. */
async function endReservation(
  { records, employees, notifications }: Dependencies,
  tx: Tx,
  {
    assetId,
    day,
    places,
  }: { assetId: string; day: CalendarDate; places: ReadonlyMap<string, Location> },
): Promise<"handedOut" | "freed" | "skipped"> {
  const system = PrincipalSecurityContext.system();
  const [asset] = await assetRepository(tx).lock([assetId]);
  // Cancelled, moved or handed out since the run listed it.
  if (asset?.status !== "RESERVED") return "skipped";
  const { reservedForId: holder, reservedFrom: since } = asset;
  if (holder && since && since > day) return "skipped";
  const people = holder ? [holder] : [];
  const names = namesById(await employees.trusted(tx).read(people), places);
  const periods = await employees.trusted(tx).readEmploymentPeriods(people);
  const leavingOn = holder && periods.get(holder)?.at(-1)?.endDate;
  if (!holder || !since || !names.has(holder) || (leavingOn && leavingOn < day)) {
    await changeAssets(records, system, tx, [asset], names, {
      cause: "inventory.reservation_cancelled",
      reason: "Reservation cancelled: the person is no longer here",
      next: BACK_IN_STOCK,
    });
    return "freed";
  }
  const [holding] = await assign(records, system, tx, [asset], names, {
    holder,
    since,
    returnBy: asset.returnBy,
    conditionOut: asset.condition,
  });
  await notifications?.trusted(tx).notify({
    recipientEmployeeId: holder,
    byEmployeeId: null,
    emailTemplateKey: HANDED_OUT_EMAIL,
    record: { recordType: HOLDING_RECORD_TYPE, recordId: holding!.id },
    key: `${HANDED_OUT_EMAIL}:${holding!.id}`,
  });
  return "handedOut";
}
