/** Labels print copy. Keys are the strings the screen shows. */
export const labelsEn = {
  "labels.title.one": "Print 1 label",
  "labels.title": "Print {count} labels",
  "labels.subtitle": "From your selection in Assets",
  "labels.back": "Back",
  "labels.print": "Print",
  "labels.sheet": "Label sheet",
  "labels.sheet.a4": "A4, 21 a sheet (63.5 × 38.1 mm)",
  "labels.start": "Start at label",
  "labels.startHint": "Skip labels already used on a half-used sheet.",
  "labels.showCompany": "Company name",
  "labels.showModel": "Model",
  "labels.note":
    "The QR code opens the asset's page in Broccoli. Whoever scans it needs the right to read the asset.",
  "labels.loadFailed": "These labels couldn’t load.",
} as const;

/** The warning in the dialog that asks to remove a person. */
export const removalEn = {
  "removal.checking": "Checking whether {firstName} still holds any assets…",
  "removal.holds.one":
    "{firstName} still holds 1 asset. Take it back in Inventory first, or it stays assigned with no holder.",
  "removal.holds":
    "{firstName} still holds {count} assets. Take them back in Inventory first, or they stay assigned with no holder.",
  "removal.failed": "Couldn’t check whether {firstName} still holds any assets.",
} as const;

/** What the person's agent did in Inventory, in its activity. */
export const agentEn = {
  "agent.listMyAssets": "Listed your assets",
  "agent.findAssets": "Searched assets",
} as const;

/** Settings › Inventory copy. Keys are the strings the screen shows. */
export const settingsEn = {
  "settings.inventory.title": "Inventory",
  "settings.inventory.subtitle": "The kinds of assets your company keeps.",
  "settings.inventory.categories": "Categories",
  "settings.inventory.add": "Add category",
  "settings.inventory.column": "CATEGORY",
  "settings.inventory.inactive": "Inactive",
  "settings.inventory.name": "Name",
  "settings.inventory.active": "Active",
  "settings.inventory.shown": "Fields shown for this category",
  "settings.inventory.source.module": "Inventory",
  "settings.inventory.source.custom": "Custom field",
  "settings.inventory.fields.none": "No own fields",
  "settings.inventory.fields": "Fields: {fields}",
  "settings.inventory.assets.one": "1 asset",
  "settings.inventory.assets": "{count} assets",
  "settings.inventory.drawer": "Category",
  "settings.inventory.drawer.counted": "Category · {assets}",
  "settings.inventory.own.before": "Add your own in",
  "settings.inventory.own.link": "Custom fields",
  "settings.inventory.own.after": 'with "Show only when Category is {name}".',
  "settings.inventory.added": "Category added.",
  "settings.inventory.saved": "Category saved.",
  "settings.inventory.moveUp": "Move up",
  "settings.inventory.moveDown": "Move down",
  "settings.inventory.more": "Actions for {name}",
  "settings.inventory.loadFailed": "Categories couldn’t load.",
  "settings.inventory.saveFailed": "This couldn’t be saved. Try again.",
} as const;
