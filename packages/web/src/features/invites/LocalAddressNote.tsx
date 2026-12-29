import { Info } from "@phosphor-icons/react";

import { t } from "@/i18n";
import { isLoopbackHost, SETUP_GUIDE_URL } from "@/lib/selfHosting";

type Props = {
  /** An address invite links open at, or an invite link; null until known. */
  url: string | null | undefined;
};

/** Warns when invites open only on this computer; nothing at any other address. */
export function LocalAddressNote({ url }: Props) {
  if (!url) return null;
  const { host, hostname } = new URL(url);
  if (!isLoopbackHost(hostname)) return null;
  return (
    <p
      role="note"
      className="flex items-start gap-2.5 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-900"
    >
      <Info size={18} aria-hidden className="mt-0.5 shrink-0" />
      <span className="min-w-0 break-words">
        {t("invites.localAddress", { host })}{" "}
        <a
          href={SETUP_GUIDE_URL}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {t("invites.localAddress.guide")}
        </a>
      </span>
    </p>
  );
}
