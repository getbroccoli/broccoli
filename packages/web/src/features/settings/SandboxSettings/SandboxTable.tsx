import { Link } from "@tanstack/react-router";
import { Button } from "@broccoli/web-sdk/ui";

import type { SandboxSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { SandboxStateLabel } from "./SandboxStateLabel";
import { buildText, lastUsedText, sandboxState } from "./sandboxText";
import { useOpenSandbox } from "./useOpenSandbox";

type Props = {
  overview: SandboxSettingsQuery["sandboxes"];
};

/** Every sandbox with its build, starting data, slot, state and last use; Open on a running one. */
export function SandboxTable({ overview }: Props) {
  const { open, opening, error } = useOpenSandbox();
  const now = new Date();

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{t("sandboxes.yours")}</h3>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {overview.items.length === 0 ? (
        <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          {t("sandboxes.empty")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted text-left">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.sandbox")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.startingData")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.slot")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.state")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.lastUsed")}
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">{t("sandboxes.column.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {overview.items.map((sandbox) => {
                const state = sandboxState(sandbox.run);
                return (
                  <tr key={sandbox.id} className="border-t border-border">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link
                        to="/settings/sandboxes/$sandboxId"
                        params={{ sandboxId: sandbox.id }}
                        className="font-medium [overflow-wrap:anywhere] hover:underline"
                      >
                        {sandbox.name}
                      </Link>
                      <div className="text-muted-foreground">
                        {buildText(sandbox.release, overview.release)}
                      </div>
                    </th>
                    <td className="px-4 py-3">
                      {t(`sandboxes.startingData.${sandbox.startingData}`)}
                    </td>
                    <td className="px-4 py-3">{t(`sandboxes.slot.${sandbox.slot}`)}</td>
                    <td className="px-4 py-3">
                      <SandboxStateLabel state={state} />
                    </td>
                    <td className="px-4 py-3">
                      {lastUsedText(sandbox.lastUsedAt, now, state === "running")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {state === "running" && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={opening}
                          onClick={() => void open(sandbox.id)}
                        >
                          {t("sandboxes.open")}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
