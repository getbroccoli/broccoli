import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import {
  admitRequest,
  admitsReviewRequest,
  childAnswerHeaders,
  contentSecurityPolicy,
  importMapHash,
  type BrowserAdmission,
} from "../domain";

const run: BrowserAdmission = {
  slot: "AGENT",
  runId: "00000000-0000-4000-8000-000000000001",
  origin: "https://current.runs.test",
  ownSite: true,
  importMapHash: "fixture",
};
const portRun = { ...run, origin: null, ownSite: false };
const fixedHost = "agent.example.com";
const fixedRun = { ...run, origin: `https://${fixedHost}`, ownSite: false };
const host = "current.runs.test";
const plain = `broccoli-sandbox-agent-${run.runId}.session_token=fixture`;
const secure = `__Host-${plain}`;
const previous = "broccoli-sandbox-agent-00000000-0000-4000-8000-000000000002.session_token";
const cookie = [
  secure,
  plain,
  "__Host-" + previous + "=old",
  previous + "=old",
  plain.replace("-agent-", "-people-"),
  secure.replace("-agent-", "-people-"),
  "better-auth.session_token=live",
  "theme=dark",
].join("; ");

it.each([run, portRun])(
  "refuses a service worker before inspecting the host or site ($origin)",
  (admission) => {
    expect(
      admitRequest(admission, {
        method: "GET",
        path: "/worker.js",
        headers: { host: "other.test", "sec-fetch-site": "cross-site", "service-worker": "script" },
      }),
    ).toEqual({ kind: "REFUSED", status: 404 });
  },
);

it.each(["other.test", "localhost:8082", "previous.runs.test"])(
  "refuses the wrong Host %s before inspecting the site",
  (host) => {
    expect(
      admitRequest(run, {
        method: "GET",
        path: "/",
        headers: { host, "sec-fetch-site": "cross-site" },
      }),
    ).toEqual({ kind: "REFUSED", status: 421 });
  },
);

it.each(["cross-site", "same-site"])("refuses %s requests except a sign-in navigation", (site) => {
  const headers = { host, cookie, "sec-fetch-site": site };
  for (const [method, path, mode] of [
    ["GET", "/", "navigate"],
    ["POST", "/api/graphql", "cors"],
    ["POST", "/api/auth/sandbox/sign-in", "navigate"],
    ["GET", "/app.js", "no-cors"],
    ["GET", "/sign-in", "cors"],
    ["GET", "/sign-in?review=1", "cors"],
    ["GET", "/sign-in?review=1&page=2", "navigate"],
  ] as const) {
    expect(
      admitRequest(run, { method, path, headers: { ...headers, "sec-fetch-mode": mode } }),
      path,
    ).toEqual({ kind: "REFUSED", status: 403 });
  }
  expect(
    admitRequest(run, {
      method: "GET",
      path: "/sign-in",
      headers: { ...headers, "sec-fetch-mode": "navigate" },
    }),
  ).toEqual({ kind: "FORWARDED", cookie: undefined });
});

it("admits a cross-site top-level reviewed sign-in without forwarding cookies", () => {
  expect(
    admitRequest(run, {
      method: "GET",
      path: "/sign-in?review=1",
      headers: {
        host,
        cookie,
        "sec-fetch-site": "cross-site",
        "sec-fetch-mode": "navigate",
        "sec-fetch-dest": "document",
      },
    }),
  ).toEqual({ kind: "FORWARDED", cookie: undefined });
});

it.each([run, portRun])("admits same-origin review requests ($origin)", (admission) => {
  expect(admitsReviewRequest(admission, { "sec-fetch-site": "same-origin" })).toBe(true);
});

it("accepts the review header without Fetch Metadata only on the slot port", () => {
  const headers = { "x-sandbox-review": "1" };
  expect(admitsReviewRequest(portRun, headers)).toBe(true);
  expect(admitsReviewRequest(run, headers)).toBe(false);
});

it.each([run, portRun])(
  "refuses cross-site review requests even with the review header ($origin)",
  (admission) => {
    const headers = { "sec-fetch-site": "cross-site", "x-sandbox-review": "1" };
    expect(admitsReviewRequest(admission, headers)).toBe(false);
  },
);

it.each([run, portRun])("refuses review requests with neither header ($origin)", (admission) => {
  expect(admitsReviewRequest(admission, {})).toBe(false);
});

it.each(["same-origin", "none", undefined])(
  "forwards only this run's host cookies when Sec-Fetch-Site is %s",
  (site) => {
    expect(
      admitRequest(run, {
        method: "GET",
        path: "/",
        headers: { host, cookie, "sec-fetch-site": site },
      }),
    ).toEqual({ kind: "FORWARDED", cookie: secure });
  },
);

it("forwards only this run's plain cookies on the slot port", () => {
  expect(
    admitRequest(portRun, {
      method: "GET",
      path: "/",
      headers: { host: "localhost:8082", cookie, "sec-fetch-site": "cross-site" },
    }),
  ).toEqual({ kind: "FORWARDED", cookie: plain });
});

it("requires the configured Host on a fixed HTTPS origin", () => {
  expect(
    admitRequest(fixedRun, { method: "GET", path: "/", headers: { host: "people.example.com" } }),
  ).toEqual({ kind: "REFUSED", status: 421 });
});

it("forwards only this run's secure cookie on the trusted fixed host", () => {
  expect(
    admitRequest(fixedRun, {
      method: "GET",
      path: "/",
      headers: { host: fixedHost, cookie, "sec-fetch-site": "same-site" },
    }),
  ).toEqual({ kind: "FORWARDED", cookie: secure });
});

it("keeps only the child's current secure cookie on the fixed host", () => {
  const allowed = secure + "; Path=/; Secure; HttpOnly; SameSite=Strict";
  const headers = childAnswerHeaders(fixedRun, {
    request: { method: "GET", path: "/", headers: { host: fixedHost } },
    status: 200,
    headers: [
      ["Set-Cookie", allowed],
      ["Set-Cookie", plain],
      ["Set-Cookie", allowed.replace("-agent-", "-people-")],
      ["Set-Cookie", "better-auth.session_token=live"],
    ],
  });
  expect(new Headers(headers).getSetCookie()).toEqual([allowed]);
});

it.each([303, 401])(
  "expires only its earlier secure cookie after fixed-host sign-in (%i)",
  (status) => {
    const earlier = "__Host-" + previous;
    const cookies = [
      secure,
      earlier + "=old",
      earlier.replace("-agent-", "-people-") + "=old",
      "better-auth.session_token=live",
    ];
    const headers = childAnswerHeaders(fixedRun, {
      request: {
        method: "POST",
        path: "/api/auth/sandbox/sign-in",
        headers: { host: fixedHost, cookie: cookies.join("; ") },
      },
      status,
      headers: [],
    });
    expect(new Headers(headers).getSetCookie()).toEqual(
      status === 303 ? [earlier + "=; Max-Age=0; Path=/; Secure"] : [],
    );
  },
);

it("expires its earlier secure cookie after sign-in on a fixed host apart from live's site", () => {
  const earlier = "__Host-" + previous;
  const headers = childAnswerHeaders(
    { ...fixedRun, ownSite: true },
    {
      request: {
        method: "POST",
        path: "/api/auth/sandbox/sign-in",
        headers: { host: fixedHost, cookie: [secure, earlier + "=old"].join("; ") },
      },
      status: 303,
      headers: [],
    },
  );
  expect(new Headers(headers).getSetCookie()).toEqual([earlier + "=; Max-Age=0; Path=/; Secure"]);
});

it("limits sandbox pages to the configured content security policy", () => {
  expect(contentSecurityPolicy(run.importMapHash).split("; ")).toEqual([
    "default-src 'self'",
    `script-src 'self' 'sha256-${run.importMapHash}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'none'",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ]);
});

it.each([200, 303, 404, 500])(
  "keeps the child's CSP and run cookie beside the parent's policies on a %i answer",
  (status) => {
    const allowed = secure + "; Path=/; Secure; HttpOnly; SameSite=Strict";
    const headers = childAnswerHeaders(run, {
      request: { method: "GET", path: "/", headers: {} },
      status,
      headers: [
        ["Content-Security-Policy", "default-src 'none'"],
        ["Clear-Site-Data", '"storage"'],
        ["Service-Worker-Allowed", "/"],
        ["Cross-Origin-Opener-Policy", "unsafe-none"],
        ["Set-Cookie", allowed],
        ["Set-Cookie", plain],
        ["Set-Cookie", "theme=dark"],
      ],
    });
    expect(headers.sort()).toEqual(
      [
        ["Content-Security-Policy", "default-src 'none'"],
        ["Content-Security-Policy", contentSecurityPolicy(run.importMapHash)],
        ["Cross-Origin-Opener-Policy", "same-origin"],
        ["Set-Cookie", allowed],
      ].sort(),
    );
  },
);

it.each([
  [portRun, "POST", "/api/auth/sandbox/sign-in", 303, true],
  [portRun, "POST", "/api/auth/sandbox/sign-in?x=1", 303, true],
  [portRun, "GET", "/api/auth/sandbox/sign-in", 303, false],
  [portRun, "POST", "/", 303, false],
  [portRun, "POST", "/api/auth/sandbox/sign-in", 401, false],
  [run, "POST", "/api/auth/sandbox/sign-in", 303, true],
] as const)(
  "expires earlier cookies only on a sign-in redirect (%s %s %s %i)",
  (admission, method, path, status, expires) => {
    const headers = new Headers(
      childAnswerHeaders(admission, {
        request: { method, path, headers: { cookie: previous + "=old; " + plain } },
        status,
        headers: [["Clear-Site-Data", '"cookies"']],
      }),
    );
    expect(headers.getSetCookie()).toEqual(expires ? [previous + "=; Max-Age=0; Path=/"] : []);
    expect(headers.has("clear-site-data")).toBe(false);
  },
);

it("drops a child Set-Cookie without a name and value", () => {
  const headers = childAnswerHeaders(run, {
    request: { method: "GET", path: "/", headers: {} },
    status: 200,
    headers: [
      ["Set-Cookie", "theme"],
      ["Set-Cookie", secure],
    ],
  });
  expect(new Headers(headers).getSetCookie()).toEqual([secure]);
});

it("hashes the exact import map text including surrounding whitespace", () => {
  const inner = ' \n {"imports":{}}\n ';
  expect(importMapHash(`<head> <script type="importmap">${inner}</script> </head>`)).toBe(
    createHash("sha256").update(inner).digest("base64"),
  );
});

it.each([
  ["no import map", "<head></head>"],
  ["two import maps", '<script type="importmap">{}</script>'.repeat(2)],
  ["an unclosed import map", '<head><script type="importmap">{}</head>'],
  ["an import map written otherwise", "<script type='importmap'>{}</script>"],
  [
    "a second import map written otherwise",
    '<script type="importmap">{}</script><SCRIPT TYPE="importmap">{}</SCRIPT>',
  ],
])("refuses a shell with %s", (_case, html) => {
  expect(() => importMapHash(html)).toThrow("index.html must have exactly one import map");
});
