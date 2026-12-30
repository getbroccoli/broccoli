import { wordsOfId } from "@/lib/sentenceCase";

import { moduleOfId } from "./idWords";

/** The words for the module that declared a profile: its id's last segment in sentence case. */
export function moduleNameOfProfile(profileKey: string): string {
  return wordsOfId(moduleOfId(profileKey) ?? profileKey);
}
