import { z } from "zod";

/** Why a valid sign-in link's sample name reached nobody: nobody has it, or more than one person does. */
export const NAME_REFUSALS = ["UNKNOWN_PERSON", "AMBIGUOUS_PERSON"] as const;
export type NameRefusal = (typeof NAME_REFUSALS)[number];

/** What a sign-in link came to: a session, a link that may not sign in, or a name that reached nobody. */
export type SignInOutcome =
  | { outcome: "signedIn" }
  | { outcome: "linkRefused" }
  | { outcome: "nameRefused"; reason: NameRefusal; personName: string };

/** Signs in with a sandbox link's one-time ticket, and says what the sandbox answered. */
export async function signInWithTicket(ticket: string): Promise<SignInOutcome> {
  try {
    // The API answers a 303 to the app; following it here would only fetch the page.
    const response = await fetch("/api/auth/sandbox/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticket }),
      redirect: "manual",
    });
    if (response.type === "opaqueredirect") return { outcome: "signedIn" };
    const refusal = response.status === 422 ? nameRefusalOf(await response.json()) : null;
    return refusal ? { outcome: "nameRefused", ...refusal } : { outcome: "linkRefused" };
  } catch {
    return { outcome: "linkRefused" };
  }
}

const nameRefusal = z.object({ reason: z.enum(NAME_REFUSALS), personName: z.string().min(1) });

/** The name and reason in the sandbox's refusal of a valid ticket, when its answer carries them. */
export function nameRefusalOf(body: unknown): { reason: NameRefusal; personName: string } | null {
  const parsed = nameRefusal.safeParse(body);
  return parsed.success ? { reason: parsed.data.reason, personName: parsed.data.personName } : null;
}
