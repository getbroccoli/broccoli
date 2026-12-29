import { ownerEmailSchema } from "./ownerEmailSchema";

/** Whether the owner form accepts this as an email and it is Gmail's, whose second domain is `googlemail.com`. */
export function isGmailAddress(email: string): boolean {
  const { data: ownerEmail } = ownerEmailSchema.safeParse(email);
  return ownerEmail !== undefined && /@(?:gmail|googlemail)\.com$/i.test(ownerEmail);
}
