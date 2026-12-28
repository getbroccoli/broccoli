import { toast } from "sonner";

import { t } from "../../copy";
import { saveResponseFile } from "../../data";

/**
 * Saves the file an export route makes for `body`, which may still be read, and returns how many
 * records of the export it had to leave out. Null when it failed, which a toast then says, or when
 * `body` comes back null: its reader found nothing to post and has said why.
 */
export async function downloadExport(
  path: string,
  body: object | Promise<object | null> = {},
): Promise<number | null> {
  try {
    const request = await body;
    if (request === null) return null;
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
    if (!response.ok) {
      toast.error(refusalTextOf((await response.json().catch(() => null)) as Refusal | null));
      return null;
    }
    await saveResponseFile(response, "export.csv");
    return Number(response.headers.get("x-missing-records") ?? 0);
  } catch {
    toast.error(t("exports.failed"));
    return null;
  }
}

type Refusal = { code?: unknown; error?: unknown };

/** The route's own sentence when it says what to change, else what the viewer can always do. */
export function refusalTextOf(body: Refusal | null): string {
  const says = ["blocked", "not_found", "too_many_rows"].includes(String(body?.code));
  return says && typeof body?.error === "string" ? body.error : t("exports.failed");
}
