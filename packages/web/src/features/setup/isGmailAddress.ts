import { z } from "zod";

/** Whether the owner form accepts this as an email and it is Gmail's, whose second domain is `googlemail.com`. */
export function isGmailAddress(email: string): boolean {
  return z.email().safeParse(email).success && /@(?:gmail|googlemail)\.com$/i.test(email);
}
