# QA setup

How to get a development stack with a signed-in owner before a manual check. Use generated demo data only, with `example.com` addresses.

## Start the stack

Run `pnpm dev` and set `URL` to the address it prints. Development data is kept between runs; an owner created once stays. `pnpm dev --drop-db` starts on a database without an owner.

## Hold setup

On a database without an owner, the first browser to open the app holds setup and lands on `/setup/company`; every other browser lands on `/setup/in-progress`. To free setup held by another browser, restart the dev stack with `pnpm dev --drop-db`.

From a terminal, keep the setup cookie in a cookie jar instead:

```sh
curl -c cookies -b cookies -X POST -H "origin: $URL" "$URL/api/auth/setup/start"
```

## Name the company

Until the company has a name, setup opens `/setup/company`. Call the `company { update(input: …) }` mutation in the browser's devtools console on the app's tab, then reload:

```js
await fetch("/api/graphql", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    query:
      'mutation { company { update(input: { name: "Acme Corp" }) { company { id } error { __typename ... on Error { message } } } } }',
  }),
});
```

Or from a terminal with the cookie jar:

```sh
curl -b cookies -H 'content-type: application/json' "$URL/api/graphql" \
  -d '{"query":"mutation { company { update(input: { name: \"Acme Corp\" }) { company { id } error { __typename ... on Error { message } } } } }"}'
```

## Skip the import

After the company step, setup opens `/setup/start`, titled "How do you want to start?" ([QA: How to start](setup-start.md)).

Choose "Fresh company" and "Continue" to start with the owner alone. Setup approves the empty import and opens `/setup` directly; no "Company defaults" page comes up, and finishing setup turns time off on with its defaults, so the owner starts with an allowance. With people already in the import, "Continue" is refused and asks the owner to review the import or remove its sources instead. On managed, the same choice opens `/setup/ready`; choose "Start using Broccoli" there, with no name fields. On self-hosted, create the owner below; the names are optional. Setup ends on Today (`/`), and the owner is on `/people` as the company's first employee.

Choose "Demo data" and "Explore the demo" to look around the demo company instead: setup fills the demo company and signs you in as the demo's owner, without an account; `POST /api/auth/setup/demo` does the same. "Demo data" is offered only when the import has nobody in it and no file is being read; otherwise its card is dimmed with the reason. "Exit demo" in the green banner deletes the demo and takes setup back to the company step.

For an owner with an account and the demo company, start the demo from a terminal with the cookie jar instead, then create the owner below:

```sh
curl -b cookies -H 'content-type: application/json' "$URL/api/graphql" \
  -d '{"query":"mutation { imports { startDemo { import { id } } } }"}'
```

## Create the owner

After an import, the fresh company path or the terminal demo start, the last step opens `/setup`. When the import has no people, as on the fresh company path and after the terminal demo start, the page asks for "First name" and "Last name" above "Your email". Both names are optional, with at most 100 characters each; "Your email" and "Password" are required and marked with a `*`. Enter an email such as `avery.stone@example.com` and a password of at least 8 characters, with the names blank or filled in, then choose "Create account". This signs you in and ends on Today (`/`); when the import had no people, the owner is also on `/people`.

After the fresh company path on a self-hosted instance that reads files through Broccoli AI, "Read receipts with AI" is ticked above the name fields, with a text saying where receipts are sent. Creating the account saves the answer, ticked or not. With `OPENROUTER_API_KEY` set, the page doesn’t ask and receipt reading stays off.

When both names are blank, or only one is given, the owner's employee takes its names from the owner's user name, else from the email's local part: split on `.`, `_` or `-` and capitalised, with "Owner" as the last name when there is only one part. So `avery.stone@example.com` gives Avery Stone and `avery@example.com` gives Avery Owner.

From a terminal:

```sh
curl -c cookies -b cookies -H 'content-type: application/json' -H "origin: $URL" \
  -d '{"email":"owner@example.com","password":"correct-horse-battery","ownerName":{"firstName":"Avery","lastName":"Abbott"}}' "$URL/api/auth/setup"
```

`ownerName` is optional. Without it, or with a blank part, the owner's employee takes its names from the owner's user name, else from the email's local part as above.

## Sign in again

Once the owner exists, setup answers `OWNER_EXISTS`. Sign in with the same email and password at `/api/auth/sign-in/email`, from the console or with `curl -c cookies`.

## Send email

`pnpm dev` runs Mailpit and configures a fresh instance to send through it from `people@example.com` before printing its address. Email works without visiting Settings. Saved email choices survive restarts; while Mailpit is chosen, links use the current development port. See [Email settings and password reset](email-settings.md), and [Invites](invites.md) for inviting people.

## Add employees

With the session, call the `employees { create(input: …) }` mutation:

```sh
curl -b cookies -H 'content-type: application/json' "$URL/api/graphql" \
  -d '{"query":"mutation { employees { create(input: { firstName: \"Avery\", lastName: \"Abbott\", email: \"avery@example.com\", jobTitle: \"Designer\", startDate: \"2024-03-04\" }) { employee { id } error { __typename ... on Error { message } ... on InvalidInputError { fields { field code } } } } } }"}'
```
