---
name: connect-broccoli
description: Check the signed-in Broccoli account or help finish Broccoli setup.
---

For an account check, call only this plugin’s read-only `who_am_i` tool. Report the returned email and stop. An employee record is optional. Never guess the account or request a password, token or OAuth details in chat.

If sign-in is required, use Connect on this plugin, check the company and permissions in Broccoli and retry after sign-in. If the call fails, say the account is unverified and suggest retrying on the same connection.

If the tool is missing, say the account is unverified. Ask the person to enable the existing Broccoli plugin and its connector in a new chat and retry. If there is no connection or sign-in option, direct them to Your agent in Broccoli and manual setup with OAuth at `{address}`. Warn that allowing another agent can replace their current one.
