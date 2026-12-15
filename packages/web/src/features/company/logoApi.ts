import type { ApolloCache } from "@apollo/client";

import { rememberCompanyLogo } from "./cache";

/** How an attempt to upload the company logo ended, as the logo field reports it. */
export type UploadLogoResult = "ok" | "invalidImage" | "tooLarge" | "failed";

const UPLOAD_LOGO_FAILURES: Partial<Record<number, "invalidImage" | "tooLarge">> = {
  400: "invalidImage",
  413: "tooLarge",
};

/** Replaces the company logo with `file`, and shows its URL on the cached company. */
export async function uploadLogo(
  file: File,
  cache: ApolloCache,
  companyId: string,
): Promise<UploadLogoResult> {
  try {
    const response = await fetch("/api/company/logo", { method: "PUT", body: file });
    if (response.status === 200) {
      const { logoUrl } = (await response.json()) as { logoUrl: string | null };
      rememberCompanyLogo(cache, companyId, logoUrl);
      return "ok";
    }
    return UPLOAD_LOGO_FAILURES[response.status] ?? "failed";
  } catch {
    return "failed";
  }
}
