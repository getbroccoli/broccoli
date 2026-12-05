const live = "https://live.example";

export const runUrlProblems = [
  ["invalid", live, "Must be a URL such as https://*.acme-sandbox.example"],
  ["http://*.pages.dev", live, "Must be https"],
  ["https://*.pages.dev/path", live, "Must have no user, path, query or fragment"],
  ["https://pages.dev", live, "Must start with *. followed by a name without *"],
  [
    `https://*.${("a".repeat(55) + ".").repeat(4)}test`,
    live,
    "The name after *. is too long for a run host",
  ],
  [
    "https://*.example.com",
    live,
    "example.com isn't a private public suffix, so runs would share one site",
  ],
  ["https://*.pages.dev", undefined, "Needs SELF_HOSTED_PUBLIC_URL"],
  ["https://*.pages.dev", "https://live.pages.dev", "Must not contain live's host or lie under it"],
] as const;
