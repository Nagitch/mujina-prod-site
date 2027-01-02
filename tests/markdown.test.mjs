import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { compile } from 'svelte/compiler'
import { compileMarkdown, markdownPreprocess } from '../scripts/markdown.mjs'

const filename = '/project/src/routes/blog/test/+page.svelte.md'
const frontmatter = '---\ntitle: Test\ncreated: 2026-12-28\ntags: [Rust, Rust]\n---\n\n'

test('GFM footnote references, backlink IDs, metadata, and code literals', async () => {
  const content = `${frontmatter}## Heading\n\nOne[^source], two[^source]. \`[^literal]\`\n\n[^source]: Note with **emphasis**.\n\n## Heading\n\n\`\`\`js\nconst example = '{literal}'\n\`\`\`\n`
  const { html, metadata } = await compileMarkdown(content, filename)
  assert.equal(metadata.path, '/blog/test')
  assert.equal(JSON.parse(JSON.stringify(metadata)).created, '2026-12-28T00:00:00.000Z')
  assert.equal(metadata.slug, '/blog/test/+page.svelte.md')
  assert.deepEqual(metadata.tags, ['Rust'])
  assert.deepEqual(metadata.toc.map(x => x.slug), ['heading', 'heading-1'])
  assert.match(html, /id="user-content-fnref-source"/)
  assert.match(html, /id="user-content-fnref-source-2"/)
  assert.match(html, /href="#user-content-fnref-source-2"/)
  assert.match(html, /<code>\[\^literal\]<\/code>/)
  assert.match(html, /class="shiki /)
  const { code } = await markdownPreprocess().markup({ content, filename })
  assert.match(code, /&#123;literal&#125;/)
  assert.doesNotThrow(() => compile(code, { filename, generate: 'server' }))
})

test('unsafe links, raw HTML and YAML fail safely', async () => {
  const { html } = await compileMarkdown(`${frontmatter}[bad](javascript:alert%281%29)\n\n||hidden||\n`, filename)
  assert.doesNotMatch(html, /href="javascript:/)
  assert.match(html, /<span class="spoiler">hidden<\/span>/)
  await assert.rejects(compileMarkdown(`${frontmatter}<script>alert(1)</script>`, filename), /Raw HTML/)
  await assert.rejects(compileMarkdown(`${frontmatter}Legacy ^[inline note]`, filename), /Legacy inline footnotes/)
  await assert.doesNotReject(compileMarkdown(`${frontmatter}Literal \`^[inline note]\``, filename))
  await assert.rejects(compileMarkdown('---\ntitle: [\n---\n', filename), /Markdown compilation failed/)
})

test('test fixture compiles as a Svelte article', async () => {
  const content = await readFile(new URL('./e2e/fixtures/markdown.md', import.meta.url), 'utf8')
  const { code } = await markdownPreprocess().markup({ content, filename })
  assert.match(code, /<MarkdownTable>/)
  assert.doesNotThrow(() => compile(code, { filename, generate: 'server' }))
})
