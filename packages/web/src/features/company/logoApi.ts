/** How an attempt to upload the company logo ended, as the logo field reports it. */
export type UploadLogoResult =
  { outcome: "ok"; logoUrl: string | null } | { outcome: "invalidImage" | "tooLarge" | "failed" };

const UPLOAD_LOGO_FAILURES: Partial<Record<number, "invalidImage" | "tooLarge">> = {
  400: "invalidImage",
  413: "tooLarge",
};

/** Replaces the company logo with `file`; the API checks its format and size. */
export async function uploadLogo(file: File): Promise<UploadLogoResult> {
  try {
    const response = await fetch("/api/company/logo", { method: "PUT", body: file });
    if (response.status === 200) {
      const { logoUrl } = (await response.json()) as { logoUrl: string | null };
      return { outcome: "ok", logoUrl };
    }
    return { outcome: UPLOAD_LOGO_FAILURES[response.status] ?? "failed" };
  } catch {
    return { outcome: "failed" };
  }
}
