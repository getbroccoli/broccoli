import { applicationErrorOf } from "@/apollo";

/** Whether Broccoli refused the caller itself, rather than the change it asked for. */
export function isAuthorityRefusal(error: unknown): boolean {
  const code = applicationErrorOf(error)?.code;
  return code === "FORBIDDEN" || code === "UNAUTHENTICATED";
}
