import { Dialog, DialogContent } from "@getbroccoli/web-sdk/ui";

import { type CopiedLink, CopyLinks } from "@/features/invites";
import { t } from "@/i18n";

export type Links = { links: CopiedLink[]; done: () => void };

/** The invite links to copy as setup finishes, until the owner is done with them. */
export function LinksDialog({ links }: { links: Links | null }) {
  return (
    <Dialog open={links !== null} onOpenChange={(open) => !open && links?.done()}>
      <DialogContent className="sm:max-w-lg" closeLabel={t("invites.dialog.close")}>
        {links && <CopyLinks links={links.links} onDone={links.done} />}
      </DialogContent>
    </Dialog>
  );
}
