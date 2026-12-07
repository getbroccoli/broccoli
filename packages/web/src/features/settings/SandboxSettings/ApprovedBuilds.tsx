import { Button } from "@broccoli/web-sdk/ui";

import type { SandboxApprovalsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuildContents } from "./BuildContents";
import { buildText } from "./sandboxText";

const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function ApprovedBuilds({
  approvals,
  onMore,
}: {
  approvals?: SandboxApprovalsQuery["sandboxes"]["approvedBuilds"];
  onMore: (after: string) => void;
}) {
  if (!approvals?.edges.length) return null;
  const { endCursor, hasNextPage } = approvals.pageInfo;
  return (
    <section aria-labelledby="approved-builds-title" className="flex flex-col gap-3">
      <h3 id="approved-builds-title" className="font-medium">
        {t("sandboxes.approval.history")}
      </h3>
      {approvals.edges.map(({ node }) => (
        <details key={node.id} className="rounded-xl border border-border px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium wrap-anywhere">
            {buildText(node.build.release, node.build.packages)}
          </summary>
          <p className="my-2 text-sm text-muted-foreground wrap-anywhere">
            {t("sandboxes.approval.approvedTested", {
              who: node.approvedBy,
              when: WHEN.format(new Date(node.approvedAt)),
              sandbox: node.sandboxName,
            })}
          </p>
          <BuildContents build={node.build} />
        </details>
      ))}
      {hasNextPage && endCursor && (
        <Button
          className="self-start"
          type="button"
          variant="outline"
          onClick={() => onMore(endCursor)}
        >
          {t("sandboxes.approval.more")}
        </Button>
      )}
    </section>
  );
}
