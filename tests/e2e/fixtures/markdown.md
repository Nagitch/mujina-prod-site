---
title: 'Markdown regression fixture'
created: 2026-12-28
updated: 2026-12-28
flags:
  - unlisted
---

## Anchor heading

A named footnote[^source]. Repeated reference[^source]. The inline code `[^literal]` is not a footnote.

[^source]: Named **footnote** content.

~~Removed text~~

- [x] Done
- [ ] Pending

| Column A | Column B |
| --- | --- |
| A | B |

||Hidden text||

[External link](https://example.com/)

```javascript
const literal = '{notSvelte} [^literal]'
```
