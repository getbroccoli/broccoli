# Keep records private until shared

Use `@getbroccoli/sdk` `^0.1.39`. On a scoped record type, register a `RecordProperty` named `shared`. Define the values `"false"` (labelled Unshared, sensitive) and `"true"` (labelled Shared, ordinary). Use `readRecords(ids, tx?)` to read each record, its subject, and its stored value together. When given a transaction, read through it and lock the rows. Use `expression` for the same value in SQL. If your column is boolean, cast it to text in SQL and return the same string values in the batch read.

Pass the same property to the registration and the source used by `listRecords`, `countRecords` and `countRecordGroups`. They filter before paging or counting. A `storedRecordType` takes that property as `property` on its input and applies it to the list, the total, groups and the id read. Do not spread it onto the returned registration. For a custom query or port read, use `recordPropertyReach` to apply the same rule to the stored value and subject.

An ordinary report-scoped read grant sees shared records. Give people who should reach their own unshared records a `self` grant with `onlyRecords: { shared: ["false"] }`. Include the actions and writable fields they need. The server validates the property and values against the module's own record type at startup.

Create a new private record with the unshared value set by the server, using that value in the create check. To let its assignee share it, give them a `self` update grant reaching `onlyRecords: { shared: ["true"] }` as well. If the grants list fields, include `shared` in both. Lock the record, check update reach and fields for both values with `records.securityForWrite(ctx, tx)`, and write the change and its history in one transaction. Keep the transition one-way.
