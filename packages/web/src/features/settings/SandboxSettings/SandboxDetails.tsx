import { useQuery } from "@apollo/client/react";
import { Cube } from "@phosphor-icons/react";
import { Button, SheetClose, SheetTitle } from "@getbroccoli/web-sdk/ui";

import { SandboxSettingsDocument, type StoredSandboxQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { PanelCloseButton } from "./PanelCloseButton";
import { type ApprovalReviewStatus, BuildApproval } from "./BuildApproval";
import { releaseMoment, shortDigest } from "./sandboxCardText";
import { SandboxActions } from "./SandboxActions";
import { SandboxStateLabel } from "./SandboxStateLabel";
import { creatorName, sameBroccoliImage, sandboxState } from "./sandboxText";
import { useOpenSandbox } from "./useOpenSandbox";
import { useSandboxChanges } from "./useSandboxChanges";

type Props = {
  sandbox: NonNullable<StoredSandboxQuery["storedSandbox"]>;
  onDeleted: () => void;
  reviewStatus: ApprovalReviewStatus;
  onRefresh: () => Promise<StoredSandboxQuery["storedSandbox"] | undefined>;
};

/** The panel's content for a sandbox: its header, build, and the actions its slot and state allow. */
export function SandboxDetails({ sandbox, onDeleted, reviewStatus, onRefresh }: Props) {
  const state = sandboxState(sandbox.run);
  const settings = useQuery(SandboxSettingsDocument, { fetchPolicy: "cache-first" }).data
    ?.sandboxes;
  const live = settings?.liveBuild;
  const image = sandbox.releaseIdentity;
  const { open, opening, error: openError } = useOpenSandbox();
  const changes = useSandboxChanges();
  const creator = creatorName(sandbox);
  const failed = openError ?? changes.error;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-6 py-5">
        <span className="flex size-10 items-center justify-center rounded-lg bg-muted">
          <Cube aria-hidden className="size-[18px]" />
        </span>
        <div className="min-w-[220px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="text-lg [overflow-wrap:anywhere]">{sandbox.name}</SheetTitle>
            <SandboxStateLabel state={state} pill />
          </div>
          <p className="text-sm text-muted-foreground">
            {t("sandboxes.panel.subtitle", {
              slot: t(`sandboxes.slot.${sandbox.slot}`),
              // The subtitle reads as one sentence: "People slot · demo data · created by …".
              startingData: t(`sandboxes.startingData.${sandbox.startingData}`).toLowerCase(),
              who: creator,
            })}
          </p>
        </div>
        {state === "running" && (
          <Button type="button" size="sm" disabled={opening} onClick={() => void open(sandbox.id)}>
            {t("sandboxes.open")}
          </Button>
        )}
        <PanelCloseButton />
      </header>
      <div className="flex flex-1 flex-col gap-7 overflow-y-auto p-6">
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {failed}
          </p>
        )}
        <section className="flex flex-col gap-3">
          <h3 className="text-base font-semibold">{t("sandboxes.panel.build")}</h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-border px-4 py-3.5">
              <div className="text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
                {t("sandboxes.panel.broccoli")}
              </div>
              <div className="mt-1 text-sm font-medium">{sandbox.release}</div>
              {sameBroccoliImage(sandbox, live) && (
                <div className="text-[12.5px] text-muted-foreground">
                  {t("sandboxes.panel.sameAsLive")}
                </div>
              )}
              {image && <div className="text-xs text-muted-foreground wrap-anywhere">{image}</div>}
            </div>
            {sandbox.packages.map((entry) => (
              <div key={entry.digest} className="rounded-xl border border-border px-4 py-3.5">
                <div className="text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
                  {t("sandboxes.panel.modulePackage")}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm font-medium">
                  {entry.module} {entry.version}
                  {live && !live.packages.some(({ digest }) => digest === entry.digest) && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      {t("sandboxes.panel.notOnLive")}
                    </span>
                  )}
                </div>
                <div className="text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">
                  {packageDetail(entry.digest, settings?.packages, new Date())}
                </div>
              </div>
            ))}
          </div>
        </section>
        <BuildApproval
          key={sandbox.id}
          sandbox={sandbox}
          reviewStatus={reviewStatus}
          onRefresh={onRefresh}
        />
      </div>
      <footer className="flex items-center justify-between gap-2 border-t border-border px-6 py-3">
        <SandboxActions sandbox={sandbox} state={state} changes={changes} onDeleted={onDeleted} />
        <SheetClose render={<Button type="button" variant="outline" />}>
          {t("sandboxes.close")}
        </SheetClose>
      </footer>
    </div>
  );
}

/** The package card's digest line, which adds when Settings still holds that package's upload. */
function packageDetail(
  digest: string,
  packages: { digest: string; submittedAt: string }[] | undefined,
  now: Date,
): string {
  const short = shortDigest(digest);
  const uploadedAt = packages?.find((entry) => entry.digest === digest)?.submittedAt;
  if (!uploadedAt) return short;
  return t("sandboxes.panel.digestUploaded", {
    digest: short,
    when: releaseMoment(uploadedAt, now, "short"),
  });
}
