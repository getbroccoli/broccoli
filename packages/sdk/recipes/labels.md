# Label records

Use `@getbroccoli/sdk` `^0.1.16` and page catalog `^0.1.24`. If your module depends on `@getbroccoli/web-sdk`, use `^0.1.24`.

1. Set `labels: true` on the record type registration. Core supplies the `labels` field. In the port’s list method, pass the caller’s `args` through to `listRecords` so filters apply before pagination.

   If your port implements its own list method, apply `args.labels` before pagination.

2. On the record’s page, add a `Labels` element with `recordType: "acme.issues.Issue"` and `recordId: { "$state": "/issueId" }` (where the page state holds the picked record id). It displays labels and provides a picker to people who can change the record. A `Field` or `RecordList` column named `labels` shows the chips.
3. Filter a list with `{ field: "labels", equals: labelId }` or `{ field: "labels", in: labelIds }`. A filter with `isEmpty: true` shows records without labels. In a page spec, `equals` can read an id from page state, for example `{ "$state": "/labelId" }`.
4. An agent uses `list_labels` to find active label ids. In the module tool, pass the desired full set of ids to the checked method:

   ```ts
   return transact((tx) => records.setLabels(ctx, tx, ISSUE_TYPE, issueId, labelIds));
   ```

   `records.setLabels` checks access to a committed record. For a record created in the same transaction, check access in your module and call `records.trusted(tx).setLabels(ctx, ISSUE_TYPE, issueId, labelIds)`.

5. In the transaction that deletes issues, remove their links:

   ```ts
   await records.trusted(tx).deleteLabels(ISSUE_TYPE, issueIds);
   ```

An archived label stays visible on records and still matches list filters. A record update can keep or remove it.
