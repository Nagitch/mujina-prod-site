# Markdown rendering and compatibility

## Decision (2027-01-02)

PR #84 updated the deprecated `remark-footnotes` package to 5.0.0. That release
has no usable plugin. Simply swapping in remark-gfm 4 is not sufficient:
mdsvex 0.12.8 uses an older remark parser, whereas GFM 4 needs the modern
micromark-based parser. A build succeeding does not prove footnotes work.

The site now uses a Svelte preprocessor in `scripts/markdown.mjs`.
Unified 11, remark-parse 11, remark-gfm 4 and remark-rehype 11 provide the
parsing and HTML conversion; remark-frontmatter, YAML and remark-fff normalize
existing metadata. There is no mdsvex or remark-footnotes dependency.
Shiki still renders fences; the existing Svelte layout, image and table
components still render posts. The AST supplies the same heading IDs and
table of contents, and YAML timestamps retain their previous serialization.
No published article source was changed.

References: [remark-footnotes deprecation](https://github.com/remarkjs/remark-footnotes),
[remark-gfm](https://github.com/remarkjs/remark-gfm),
[remark-rehype](https://github.com/remarkjs/remark-rehype),
[rehype-sanitize](https://github.com/rehypejs/rehype-sanitize).

## Authoring contract

Use named GFM footnotes:

```md
A sentence[^source]. Another reference[^source].

[^source]: Explanation with **formatting**.
```

References link to the definition, and the definition returns to each reference.
The legacy `^[inline note]` syntax is not supported; migrate it to named
references. Code spans and fences can show literal syntax. The five published
articles had no named or inline footnotes as of the baseline commit
`4235502`; the isolated test fixture exercises both referenced and repeated
footnotes. GFM tables, task lists, strikethrough and autolinks are supported.
Simple single-line `||spoiler||` text is supported. Raw HTML and embedded Svelte
are intentionally rejected; use an authored Svelte route if needed. The
preprocessor is a Markdown-data adapter, not a replacement for arbitrary mdsvex
documents. Code and text braces are escaped before Svelte compilation.

Raw HTML is disallowed, unsafe link protocols are sanitized, and Shiki and
component substitutions run on the sanitized tree. Article sources are trusted,
reviewed repository content, not arbitrary untrusted submissions. Generated
heading IDs retain their public fragments; a separate prefixed namespace is
used for generated footnote anchors. If user-submitted content is introduced,
review the sanitization and ID/clobbering policy before accepting it.

Use `pnpm test`, `pnpm verify:build` and the
[browser regression procedure](browser-regression.md) before updating Markdown
or Svelte dependencies. Review output and screenshots against a known-good
build before merging. Do not blindly update snapshots, bypass a failed gate, or
deploy a test fixture.
