---
std: major
---

# Schema's synchronous APIs (decodeUnknownSync, decodeUnknownResult, is, asserts and the other sync entry points) run on a standalone synchronous kernel that no longer loads the fiber runtime; SchemaAST nodes no longer have a getParser method (CS-0002 DEV-004).
