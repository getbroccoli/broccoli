# QA: Google Maps settings

A manual check of the Google Maps key a self-hosted workspace uses for driving distances, against a development stack. [Expenses](expenses.md) checks what the key does for mileage.

## Setup

1. Start the stack and create the owner as in [QA setup](setup.md).
2. Have a Google Maps API key with the Routes API and billing on, and one without the Routes API.

## Settings page

- [ ] In Settings, the Google Maps tab under "Workspace" opens `/settings/google-maps`, with three steps, a link to Google's guide and an empty "API key" field.
- [ ] "Check and save" with an empty field says "Enter your Google Maps API key."
- [ ] A made-up key says "Google didn’t accept this key.", and one without the Routes API "The Routes API is off for this key’s project." Nothing is saved and the typed key stays in the field.
- [ ] Without internet access the page says "Couldn’t reach Google. Try again." and saves nothing.
- [ ] A working key shows "Checking…", then "Google Maps key saved"; the field reads "Key saved" with Replace, and "Remove key" shows below. A reload never shows the key.
- [ ] Replace opens an empty field; "Cancel" goes back to "Key saved". A refused new key leaves the old one working.
- [ ] "Remove key" asks first; "Cancel" keeps the key. Confirming shows "Google Maps key removed", and mileage stops looking distances up.
- [ ] A managed workspace and a sandbox show no Google Maps tab. Opening the address there says the workspace doesn't need its own key.
- [ ] An owner acting as someone else can't save or remove the key.
