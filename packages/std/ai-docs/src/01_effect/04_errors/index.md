## Error handling

Define errors as classes from the recognized factories `Schema.TaggedError` or `Data.TaggedError`, so they carry a `_tag` to handle them by, then recover with `Effect.catch`, `Effect.catchTag` and `Effect.catchTags`.
