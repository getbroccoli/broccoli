# Label records

Use `@getbroccoli/sdk` 0.1.17 or later and page catalog `^0.1.25`. If your module depends on `@getbroccoli/web-sdk`, use `^0.1.25`. A port that offers `count` with `countRecords` needs SDK 0.1.34 or later.

1. Set `labels: true` on the record type registration. Core supplies the `labels` field. `storedRecordType` applies those label filters in `list` and `count`. A custom port passes the caller’s `args` through to `listRecords`, and through to `countRecords` when it offers a list total, so filters apply before pagination. Core’s label wrapper supplies `args.labels` to both, and a custom `count` must apply the same read scope, labels and other conditions as `list`.

   If your port implements its own list, count or group query, apply `args.labels` (including `args.labels.noneOf` for label exclusions and `args.labels.mustHaveLabels` for a nonempty requirement) and any `notIn` condition for ordinary fields before pagination.

2. On the record’s page, add a `Labels` element with `recordType: "acme.issues.Issue"` and `recordId: { "$state": "/issueId" }` (where the page state holds the picked record id). It displays labels and provides a picker to people who can change the record. A `Field` or `RecordList` column named `labels` shows the chips.
3. Filter a list with `{ field: "labels", equals: labelId }` or `{ field: "labels", in: labelIds }`. A filter with `isEmpty: true` shows records without labels. In a page spec, `equals` can read an id from page state, for example `{ "$state": "/labelId" }`. With `@getbroccoli/sdk` 0.1.35 or later and page catalog `^0.1.39`, `{ field: "labels", notIn: labelIds }` (or the labels "is not any of" chip) shows records carrying none of those labels, including records with no labels.
4. An agent uses `list_labels` to find active label ids. Read the record’s current labels with `records.listLabels` first. In the MCP or agent tool, pass the complete desired set in `labelIds`, including any archived labels you want to keep. The checked method works on a committed record:

   ```ts
   return records.setLabels(ctx, ISSUE_TYPE, issueId, labelIds);
   ```

   In application code that already checked access, call `records.trusted(tx).setLabels(ctx, ISSUE_TYPE, issueId, labelIds)` to label a record created in the same transaction.

5. Use `records.delete(ctx, tx, target)` to delete an issue and remove its label links in the same transaction. When your module deletes rows itself, such as during a demo reset, remove their links in that transaction:

   ```ts
   await records.trusted(tx).deleteLabels(ISSUE_TYPE, issueIds);
   ```

An archived label stays visible on records and still matches list filters. A record update can keep or remove it.
