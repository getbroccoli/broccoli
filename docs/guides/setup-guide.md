# Rebuild

After pulling changes, run `docker compose up --build` to rebuild the image.

# Drop the database

To restart setup with an empty database, run:

```sh
docker compose down --volumes
docker compose up --build
```

# Email

Broccoli sends no email until you choose how in **Settings → Workspace → Email**: your own mail server with an SMTP URL such as `smtps://user:password@smtp.example.com:465`, or a [Resend](https://resend.com) API key, each with the address emails come from. "Send me a test email" checks the choice. While email is chosen, people with a password can reset a forgotten one from the sign-in page; set `SELF_HOSTED_PUBLIC_URL` so the links in emails use your domain.

# An address others can open

At `http://localhost`, only the computer Broccoli runs on can open it, so invites and agents elsewhere can't reach it. To give it an address others can open:

- Point a name such as `broccoli.example.com` at that computer, and let ports 80 and 443 through its firewall from the internet.
- Add these lines to `.env`, with your own name and no slash after it:

  ```sh
  COMPOSE_PROFILES=https
  SELF_HOSTED_PUBLIC_URL=https://broccoli.example.com
  SELF_HOSTED_TRUSTED_PROXY=uniquelocal
  HOST_WEB_PORT=127.0.0.1:8080
  ```

- Apply them with `docker compose up -d`, and sign in at that address from then on; Broccoli refuses sign-ins from any other.

This starts [Caddy](https://caddyserver.com) in front of Broccoli, which gets a free certificate and renews it. `docker compose logs caddy` says why if it can't get one. The last line keeps Broccoli's own port, which serves plain HTTP, to that computer: with `uniquelocal`, anyone else who reached it could fake their address and get past the sign-in limit.

Agents' previews don't open with this option, because Caddy serves only Broccoli itself. If you want them, use your own proxy with [sandbox run hosts](#sandbox-run-hosts).

To turn it off, run `docker compose --profile https rm --stop --force caddy`, take the lines out of `.env` and run `docker compose up -d`.

If ports 80 and 443 are taken, or you already run a proxy, leave `COMPOSE_PROFILES` out. Put your [reverse proxy](#reverse-proxy) in front with an HTTPS certificate for the name, passing it to Broccoli's port.

# Sandbox run hosts

Sandboxes run with no setup: the agent slot, where a person's agent starts their preview, on port 8082. To give each run its own HTTPS site, so a run's page can't read or act on another run's or live's session:

- Choose a name that is itself a public suffix in the private section of the [Public Suffix List](https://publicsuffix.org), such as your own entry there, apart from live's host and its registrable domain. Any other name, such as `sandbox.example.com`, is refused, because browsers would treat every run under it as one site. Broccoli checks the list it shipped with and browsers check their own, so use an entry both already include.
- Point wildcard DNS for `*.<name>` at your proxy, with a wildcard certificate for it.
- Have the proxy pass `*.<name>` to the slot's port unchanged, keeping the `Host` header with its port, if any.
- Set `SELF_HOSTED_PUBLIC_URL` and `SELF_HOSTED_AGENT_SANDBOX_RUN_URL=https://*.<name>` (a port may follow), then apply them with `docker compose up -d`.

If you own a domain that is not on the list, the agent slot can use a name under it with `SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE=1`, such as `SELF_HOSTED_AGENT_SANDBOX_RUN_URL=https://*.sandboxes.acme-runs.example`. Its runs then keep their own hosts but share one browser site, so a run's page can reach tabs of earlier runs still open in that browser; live stays a separate site. Close an earlier run's tabs before opening a new run. The domain's registrable part, `acme-runs.example` here, must serve nothing else, since every host under it shares the site. Live logs "Agent sandbox runs share one browser site" at startup, and Settings → Sandboxes says so. The setting is for self-hosted installs and the agent slot only; it needs the agent run URL, and a bare public suffix such as `*.com` is still refused.

Each run then opens at `https://<run id>.<name>`. A ready run keeps the host it started with, so after changing the setting also restart the runner (`docker compose restart sandbox-agent-slot`), which gives the run its new host.

# Reverse proxy

When a reverse proxy serves Broccoli, set `SELF_HOSTED_TRUSTED_PROXY` to the address Broccoli sees the proxy connect from, or its CIDR, so sign-in limits count each visitor and links Broccoli emails use the address the proxy reports. On the Compose stack that address is the Compose network's gateway, which `docker network inspect <project>_default` shows, not `loopback`. The proxy must set `X-Forwarded-For` from the connection rather than pass a client's value on, for nginx `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`, and set `X-Forwarded-Proto` and `Host` too. Leave the setting unset when browsers reach Broccoli directly, so a forwarded header never counts.

# Updating page behind a proxy

If a reverse proxy serves Broccoli, it can show a calm "Broccoli is updating" page while Broccoli restarts instead of its own error. Copy the page out of the image, then let the proxy answer with it, as a 503 with `Retry-After`, when it can't reach Broccoli (a 502). Leave Broccoli's own 503s alone: they tell API clients why. The page reloads itself once `/readyz` answers. For nginx, copy the page:

```sh
mkdir -p /var/www/broccoli
docker compose cp broccoli:/app/web/updating.html /var/www/broccoli/
```

Then, in the `server` block that proxies Broccoli, add the `error_page` line to the location that proxies it, and add the page's own location:

```nginx
location / {
    # Your existing proxy_pass and proxy_set_header lines stay.
    error_page 502 =503 /updating.html;
}
location = /updating.html {
    internal;
    root /var/www/broccoli;
    add_header Retry-After 5 always;
    add_header Cache-Control no-store always;
}
```

nginx doesn't inherit `error_page` or `add_header` lines into a location that sets its own, so repeat any server-wide ones you need, such as an HSTS header, in these two locations. A copy made once keeps the page of that release; copy it again after an update to pick up changes.
