import { createHash } from "node:crypto";

export const REVIEW_BOOTSTRAP_SCRIPT = `
const handoff = location.hash.slice(1);
history.replaceState(null, "", "/sign-in?review=1");
function returnPath(value) {
  if (typeof value !== "string" || value[0] !== "/" || value.length > 2048 ||
    /[\\u0000-\\u0020\\u007f]/.test(value)) return "/";
  try {
    return new URL(value, "http://x").origin === "http://x" ? value : "/";
  } catch {
    return "/";
  }
}
async function redeem() {
  if (!/^[A-Za-z0-9_-]{43}$/.test(handoff)) throw new Error();
  const response = await fetch("/api/sandbox-review/redeem", {
    method: "POST",
    credentials: "same-origin",
    referrerPolicy: "same-origin",
    referrer: "",
    headers: {"content-type": "application/json", "x-sandbox-review": "1"},
    body: JSON.stringify({handoff}),
  });
  if (response.status !== 200) throw new Error();
  const {returnPath: path} = await response.json();
  const channel = new BroadcastChannel("broccoli-sandbox-session");
  channel.postMessage("changed");
  channel.close();
  location.replace(returnPath(path));
}
redeem().catch(() => {
  document.body.classList.add("failed");
  document.querySelector("h1").textContent = "This preview link has expired";
  document.querySelector("p").textContent = "Go back to Studio in Broccoli and open the preview again.";
});
`;

// The app's colours, inlined: the page loads before the app and its policy allows no other file.
const REVIEW_BOOTSTRAP_STYLE = `
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f5f4f1;
  color: oklch(0.23 0.012 80); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { display: flex; flex-direction: column; align-items: center; gap: 12px; width: min(360px, 100vw - 48px);
  padding: 32px 24px; box-sizing: border-box; background: #fff; border: 1px solid oklch(0.91 0.006 85);
  border-radius: 14px; text-align: center; }
.spinner { width: 28px; height: 28px; border-radius: 50%; border: 3px solid oklch(0.91 0.006 85);
  border-top-color: oklch(0.23 0.012 80); animation: spin 0.8s linear infinite; }
h1 { margin: 4px 0 0; font-size: 17px; font-weight: 600; }
p { margin: 0; color: oklch(0.56 0.012 80); }
.failed .spinner { display: none; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } }
`;

const hashOf = (source: string) => createHash("sha256").update(source).digest("base64");
export const REVIEW_BOOTSTRAP_CSP = `default-src 'none'; script-src 'sha256-${hashOf(REVIEW_BOOTSTRAP_SCRIPT)}'; style-src 'sha256-${hashOf(REVIEW_BOOTSTRAP_STYLE)}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`;

export const REVIEW_BOOTSTRAP_HTML = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Opening your preview</title><style>${REVIEW_BOOTSTRAP_STYLE}</style>
<main role="status"><div class="spinner" aria-hidden="true"></div><h1>Opening your preview…</h1><p>Signing you in. This takes a few seconds.</p></main>
<script>${REVIEW_BOOTSTRAP_SCRIPT}</script></html>`;
