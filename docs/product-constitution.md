# Product constitution

How Broccoli should feel to the people who use it. Most of them work in a small company and are not technical, so a screen should make the next step clear and leave the decisions to them. Read this before you design or change something a person sees. Our words in the [thesaurus](thesaurus.md)

1. **Open with a short setup when a module needs one.** Some modules need starting data or a few choices before they are useful. The first time such a module opens, it asks for them instead of showing an empty page. The setup can add starting data or set settings, and everything chosen there can be changed later in the module or its Settings. A module that works without a setup has none ([RULE15](code-quality.md#code-shape)).
   - Why: people start using a module without first finding and understanding its settings.
   - Example: Documents first asks whether to keep files in simple folders or in categories. Categories can be added, changed and deleted later in Settings › Documents.
2. **The same thing looks and works the same everywhere.** Use the lists, filters, forms and buttons Broccoli already has before making a new one; the [page reference](develop/page-reference.md) lists the parts.
   - Why: what someone learns in one module works in the next.
   - Example: People, Documents, claims in Expenses and assets in Inventory are all filtered with the same filter bar.
3. **Use plain words, and show only what helps.** Say what happens to people's work, not how the system does it. Avoid both a crowded screen and one so bare that people have to guess.
   - Why: people decide faster when they understand the whole screen.
   - Example: publishing in Studio says "Updating your data" and "Broccoli pauses for about a minute while it updates", not that a database migration runs.
4. Tend to be zero configurable.
