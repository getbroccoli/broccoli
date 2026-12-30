# Inventory

Inventory keeps the company's catalogue of what it owns and lends: each **model** (a kind of thing, such as "MacBook Pro 14", in one category) and each **asset** (one numbered piece of a model, with its tag, serial number, status, condition, location, purchase details and warranty). Inventory managers add, change and delete both from the Assets and Models tabs of Inventory; everyone else reads the assets they and their reports hold. An asset's category decides which extra details it asks for: a vehicle's VIN and insurer, a uniform's size, a licence's version.

Purchase price shows only to whoever may update every asset. Everyone else, holders and their line managers included, gets it empty in the page, the history and the export.

The notes of an asset and of a holding show only to whoever reads every asset, since they may say something about the person who holds it. Holders and their line managers do not get them.

## Main flow

An inventory manager adds a model, then an asset of it (each record type's `create`, through the page action `createRecord`):

```json
{ "name": "Ford Transit Custom", "manufacturer": "Ford", "category": "<VEHICLE id>" }
```

```json
{
  "model": "0193…m1",
  "serialNumber": "WF0XXXTTGXKY12345",
  "purchaseDate": "2026-11-02",
  "purchasePrice": { "minor": "3450000", "currency": "GBP" }
}
```

Rows it writes:

```json
{
  "inventory_models": {
    "id": "0193…m1",
    "name": "Ford Transit Custom",
    "category_id": "<VEHICLE id>"
  },
  "inventory_tag_counter": { "id": 1, "last": 1 },
  "inventory_assets": {
    "id": "0193…a1",
    "title": "Ford Transit Custom · 00001",
    "tag": "00001",
    "model_id": "0193…m1",
    "status": "IN_STOCK",
    "condition": "GOOD",
    "purchase_price_minor": 3450000,
    "purchase_price_currency": "GBP",
    "fields": {}
  }
}
```

What comes back:

```json
{ "id": "0193…a1", "tag": "00001" }
```

The manager then saves the vehicle's details on the asset page (mutation `records.saveField`, field `inventory.vin`), which lands in `fields`:

```json
{ "fields": { "inventory.vin": "WF0XXXTTGXKY12345", "inventory.registration": "AB12 CDE" } }
```

## First opening

While the company has no assets and no models and nobody has finished setup, `/inventory` and `/my-inventory` open `/inventory/setup` for whoever may add every model. It offers a spreadsheet import, common models, or an empty Inventory.

Picking common models (`inventory.addCommonModels`):

```json
{ "names": ["MacBook Pro 14", "Ergonomic office chair"] }
```

It adds the ones the company lacks, as models only, never assets, and finishes setup:

```json
{ "added": 2 }
```

```json
{ "inventory_setup": { "id": 1, "finished_at": "2026-12-29T09:00:00Z" } }
```

An import from setup, or "Start empty", finishes it through `inventory.finishSetup` with `{}`.

## Rules

- Tags count up from 00001 in one transaction with the add, skipping any tag already taken, so a failed add takes no number. A manager may set any tag; a taken one is refused with "Tag 00042 is taken.".
- Two models can't share a name, and two assets can't share a tag, in any case, as an import finds an asset's model by its name. The database enforces both, and category names too. Adding or importing a model under a taken name is refused with "There is already a model called Dell XPS 13.", and renaming one to it with "Another model already has this name.".
- An asset's title is its model's name and its tag, kept in step when either changes.
- Status: an asset in stock goes to In repair, Lost or Retired, and from those back to In stock. Only handing it out makes it Reserved, from a later day, or Assigned. A reserved asset changes status only once its reservation is cancelled, and an assigned one once it is taken back.
- An asset with holders can't be deleted, only retired. A model with assets can't be deleted.
- Overdue means the return-by date is before today.
- Categories start as eight seeded ones, with fixed ids: Electronic device, Office equipment, Furniture, Uniform and workwear, Vehicle, Software licence, Keys and access cards, Other. An admin renames, reorders, adds and makes them inactive in Settings › Inventory. A category with models is made inactive, never deleted. The custom fields of each show only on assets of that category.
- Handing out an asset in stock opens a holding, which records one person's time with it; its return-by date can't be before its start day. A hand-out without a start day starts today; only an imported row without one may have a return-by date that has passed. Taking the asset back, or marking it lost, closes the holding. Whoever may update an asset may hand it to themselves; its history names them as who did it.
- A condition is optional, and empty means unknown. A hand-out or a return without one keeps the asset's own, and the holding records none; a reservation's holding records the asset's on the day it is handed over.
- Ticked assets, up to 100, can be handed out to one person, taken back or given a location together. Each is checked by the rules of the single action: the ones that can change do, and the rest are left out with a reason (assigned, reserved, retired, not yours to manage). Assets can't be reserved together: a From after today is refused. A day that is too early for any one of them refuses them all. Each holder gets one email about everything they were handed or gave back.
- Handing out an asset from a later day reserves it: it stays where it is kept, nobody else can be given it, and nobody is emailed. The same person can still be given it earlier or from another day. An empty return date then keeps the reserved one; cancelling the reservation clears it. A daily job at 06:00 London time hands it over on its day and emails the person, or puts it back in stock when they were removed or have left. A reserved asset can't be deleted, and an import never reserves one.
- An assigned asset is with its holder, so it has no location, and setting one is refused until it is taken back.
- Removing a person deletes their holdings. An asset they still held stays assigned with no holder until it is taken back or marked lost. The dialog that removes the person warns first, with how many they hold.
- An import's review refuses what adding the row would: a tag or a model's name taken or twice in the file, and a hand-out the rules above refuse. It also refuses a row whose model and serial number an asset already has, so a list without tags can be imported again; a serial number with no digit from 1 to 9, such as "n/a", doesn't count. A new model is added with the first row that names it, so a refused row leaves none behind.
- Setup opens by itself until it is finished once, and never again, even when every asset and model is deleted later. A company that has an asset or a model never sees it by itself. "Set up inventory" in the "…" menu of Assets opens it again, and it only adds.
- Common models take the company's own category of the same fixed id under its current name. One whose category is inactive is not offered, and one whose name the company has, in any case, is left out.

## Data model

- `inventory_categories`: the categories, seeded with fixed ids, then renamed, reordered and made inactive. Each has a name, unique in any case, whether it is active, and a position.
- `inventory_models`: name (unique in any case), manufacturer, category, support contact and instructions.
- `inventory_assets`: tag (unique in any case), title, model, serial number, status, condition, holder, holder since, return by, the person it is reserved for and from which day, location, purchase date and price, warranty end, notes and the custom `fields`.
- `inventory_holdings`: asset, employee, title, from, until, return by, condition out and in, outcome, the location it came back to, notes.
- `inventory_tag_counter`: one row, the last tag number handed out.
- `inventory_setup`: one row, when setup was first finished; none until then.

## Access

- A holder and their manager see the files added since the asset was handed to its current holder, not the ones from before. Whoever reads every asset sees all files.
- Whoever may update only the assets their reports hold takes those back, marks them lost and changes them, except their tags. Stock is with nobody, so it is out of their reach, and handing out needs rights over every asset.
- Inventory manager (`inventory.MANAGER`): creates, reads, updates and deletes every asset and model; reads every holding and category. Does not manage categories.
- Employee: reads the assets and holdings of themselves and their reports, and every model and category.
- Inventory categories (`inventory.MANAGE_CATEGORIES`): add, rename, reorder and make inactive the categories of assets. Admin and Owner hold it.
