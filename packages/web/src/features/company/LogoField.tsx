import { Camera, CircleNotch, ImageSquare, X } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { cn } from "@getbroccoli/web-sdk/ui";

import { RemoveCompanyLogoDocument } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import { uploadLogo, type UploadLogoResult } from "./logoApi";

// The API's limit; larger files are refused here without a request.
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

const UPLOAD_FAILURES: Record<Exclude<UploadLogoResult, "ok">, MessageKey> = {
  invalidImage: "company.logoInvalid",
  tooLarge: "company.logoInvalid",
  failed: "company.logoFailed",
};

type Props = {
  companyId: string;
  logoUrl: string | null;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onSaved?: (change: "changed" | "removed") => void;
};

/** The company logo: saved as soon as someone chooses or removes it. */
export function LogoField({ companyId, logoUrl, disabled = false, onBusyChange, onSaved }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cache = useCache();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<MessageKey | null>(null);
  const [removeLogo] = usePayloadMutation(RemoveCompanyLogoDocument);

  const run = async (change: () => Promise<MessageKey | null>) => {
    setFailure(null);
    setBusy(true);
    onBusyChange?.(true);
    try {
      setFailure(await change());
    } catch {
      // An unexpected failure stays visible on the field instead of escaping the event handler.
      setFailure("company.logoFailed");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const upload = (file: File) =>
    run(async () => {
      if (file.size > MAX_LOGO_BYTES) {
        return "company.logoInvalid";
      }
      const result = await uploadLogo(file, cache, companyId);
      if (result !== "ok") {
        return UPLOAD_FAILURES[result];
      }
      onSaved?.("changed");
      return null;
    });

  const remove = () =>
    run(async () => {
      try {
        await removeLogo();
      } catch {
        return "company.removeFailed";
      }
      onSaved?.("removed");
      return null;
    });

  const locked = disabled || busy;

  return (
    <div className="flex shrink-0 flex-col gap-3">
      <span className="text-sm leading-none font-medium">{t("company.logo")}</span>
      <div className="relative size-24">
        <button
          type="button"
          disabled={locked}
          aria-busy={busy}
          aria-label={t(logoUrl ? "company.changeLogo" : "company.uploadLogo")}
          aria-describedby={failure ? "company-logo-hint company-logo-error" : "company-logo-hint"}
          onClick={() => fileInput.current?.click()}
          className="group/logo relative flex size-full items-center justify-center overflow-hidden rounded-[28%] bg-muted/40 ring-1 ring-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed"
        >
          {logoUrl ? (
            <>
              <img
                src={logoUrl}
                alt={t("company.logo")}
                className={cn("size-full bg-card object-contain", busy && "opacity-50")}
              />
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-foreground/60 text-xs font-medium text-background opacity-0 transition-opacity group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100 group-disabled/logo:opacity-0">
                <Camera size={20} aria-hidden />
                {t("company.logoChange")}
              </span>
            </>
          ) : (
            <ImageSquare
              size={28}
              aria-hidden
              className={cn("text-muted-foreground", busy && "opacity-50")}
            />
          )}
          {busy && (
            <CircleNotch
              size={24}
              aria-hidden
              className="absolute text-foreground motion-safe:animate-spin"
            />
          )}
        </button>
        {logoUrl && (
          <button
            type="button"
            disabled={locked}
            aria-label={t("company.removeLogo")}
            onClick={() => void remove()}
            className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
          >
            <X size={12} weight="bold" aria-hidden />
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared so choosing the same file again still triggers a change.
            event.target.value = "";
            if (file) {
              void upload(file);
            }
          }}
        />
      </div>
      <p id="company-logo-hint" className="sm:max-w-40 text-xs text-muted-foreground">
        {t("company.logoHint")}
      </p>
      {failure && (
        <p id="company-logo-error" role="alert" className="max-w-40 text-xs text-destructive">
          {t(failure)}
        </p>
      )}
    </div>
  );
}
