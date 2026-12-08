# Rebuild

After pulling changes, run `docker compose up --build` to rebuild the image.

# Drop the database

To restart setup with an empty database, run:

```sh
docker compose down --volumes
docker compose up --build
```

# Email

Broccoli sends no email until you choose how in **Settings → Email**: your own mail server with an SMTP URL such as `smtps://user:password@smtp.example.com:465`, or a [Resend](https://resend.com) API key, each with the address emails come from. "Send me a test email" checks the choice. While email is chosen, people with a password can reset a forgotten one from the sign-in page; set `SELF_HOSTED_PUBLIC_URL` so the links in emails use your domain.

# Sandbox run hosts

Sandboxes run with no setup: the people slot, which the owner starts from **Settings → Sandboxes**, on port 8081, and the agent slot on port 8082. To give each run its own HTTPS site, so a run's page can't read or act on another run's or live's session:

- Choose a name that is itself a public suffix in the private section of the [Public Suffix List](https://publicsuffix.org), such as your own entry there, apart from live's host and its registrable domain. Any other name, such as `sandbox.example.com`, is refused, because browsers would treat every run under it as one site. Broccoli checks the list it shipped with and browsers check their own, so use an entry both already include.
- Point wildcard DNS for `*.<name>` at your proxy, with a wildcard certificate for it.
- Have the proxy pass `*.<name>` to the slot's port unchanged, keeping the `Host` header with its port, if any.
- Set `SELF_HOSTED_PUBLIC_URL` and `SELF_HOSTED_AGENT_SANDBOX_RUN_URL=https://*.<name>` (a port may follow), then apply them with `docker compose up -d`.
- For the people slot, do the same with a second name and `SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL`. The two names may not be the same or one under the other.

If you own a domain that is not on the list, the agent slot can use a name under it with `SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE=1`, such as `SELF_HOSTED_AGENT_SANDBOX_RUN_URL=https://*.sandboxes.acme-runs.example`. Its runs then keep their own hosts but share one browser site, so a run's page can reach tabs of earlier runs still open in that browser; live stays a separate site. Close an earlier run's tabs before opening a new run. The domain's registrable part, `acme-runs.example` here, must serve nothing else, since every host under it shares the site. Live logs "Agent sandbox runs share one browser site" at startup, and Settings → Sandboxes says so. The setting is for self-hosted installs and the agent slot only; it needs the agent run URL, and a bare public suffix such as `*.com` is still refused.

Each run then opens at `https://<run id>.<name>`. A ready run keeps the host it started with, so after changing the setting also restart that slot (`docker compose restart sandbox-agent-slot` or `sandbox-people-slot`), which gives the run its new host.
