import { Check, Copy } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { SandboxBuildContentsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

import { shortDigest } from "./sandboxCardText";

export function BuildContents({
  build,
  showAdditions,
}: {
  build: SandboxBuildContentsFragment;
  showAdditions?: boolean;
}) {
  return (
    <dl className="divide-y rounded-xl border border-border">
      <BuildDigest
        label={t("sandboxes.release", { release: build.release })}
        digest={build.releaseIdentity}
      />
      {build.packages.map(({ module, version, digest }) => (
        <BuildDigest
          key={digest}
          label={`${module} ${version}`}
          digest={digest}
          isNew={showAdditions}
        />
      ))}
    </dl>
  );
}

function BuildDigest({
  label,
  digest,
  isNew,
}: {
  label: string;
  digest?: string | null;
  isNew?: boolean;
}) {
  const { copied, copyFailed, copy } = useCopyToClipboard();
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
      <dt className="wrap-anywhere font-medium">
        {label}{" "}
        {isNew && (
          <span className="font-normal text-muted-foreground">{t("sandboxes.approval.new")}</span>
        )}
      </dt>
      {digest && (
        <dd className="flex shrink-0 items-center gap-1">
          <code title={digest} className="text-[12.5px] text-muted-foreground">
            {shortDigest(digest)}
          </code>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("sandboxes.approval.copyDigest", { label })}
            onClick={() => void copy(digest)}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
          <span className="sr-only" role="status">
            {copied
              ? t("sandboxes.approval.copied")
              : copyFailed
                ? t("sandboxes.actionFailed")
                : ""}
          </span>
        </dd>
      )}
    </div>
  );
}
