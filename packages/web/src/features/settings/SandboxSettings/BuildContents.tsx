import { Check, Copy } from "@phosphor-icons/react";
import { Button } from "@broccoli/web-sdk/ui";

import type { SandboxBuildContentsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

export function BuildContents({
  build,
  live,
}: {
  build: SandboxBuildContentsFragment;
  live?: SandboxBuildContentsFragment;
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
          isNew={live !== undefined && !live.packages.some((entry) => entry.digest === digest)}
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
    <div className="flex min-w-0 flex-col gap-1 px-3 py-2 text-sm">
      <dt className="wrap-anywhere font-medium">
        {label}{" "}
        {isNew && (
          <span className="font-normal text-muted-foreground">{t("sandboxes.approval.new")}</span>
        )}
      </dt>
      {digest && (
        <dd className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <code className="min-w-0 flex-1 wrap-anywhere">{digest}</code>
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
