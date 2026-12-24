---
"@gitlode/plugin-conventional-commits": patch
---

[Changed] Updated `conventional-commits-parser` to recognize issue references more precisely. For example, `fix: #1 Fixes #2` now reports both issues, and `#general` is no longer an issue reference. Re-extracting existing commits can change the plugin's `references` output.
