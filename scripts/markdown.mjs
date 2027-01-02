import { posix } from 'node:path'
import Slugger from 'github-slugger'
import { toHtml } from 'hast-util-to-html'
import { toString } from 'mdast-util-to-string'
import rehypeAutolinkHeadings from 'rehype-autolink-headings'
import rehypeExternalLinks from 'rehype-external-links'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import remarkFFF from 'remark-fff'
import remarkFrontmatter from 'remark-frontmatter'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import remarkSmartypants from 'remark-smartypants'
import { codeToHast } from 'shiki'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'
import { VFile } from 'vfile'
import { parse } from 'yaml'

export const extensions = ['.svelte.md', '.md']

function readFrontmatter() {
  return (tree, file) => {
    const frontmatter = tree.children[0]
    let fm = {}
    if (frontmatter?.type === 'yaml') {
      fm = parse(frontmatter.value, { maxAliasCount: 0, customTags: ['timestamp'] }) ?? {}
      tree.children.shift()
    }
    if (typeof fm !== 'object' || Array.isArray(fm))
      throw new Error('Frontmatter must be a YAML mapping')
    file.data.fm = fm
  }
}

function articleMetadata() {
  return (tree, file) => {
    const filepath = file.path.replaceAll('\\', '/').split('/src/routes/')[1]
    if (!filepath)
      throw new Error('Markdown must be compiled from src/routes')
    const fm = file.data.fm
    const { dir, name } = posix.parse(`/${filepath}`)
    fm.slug = `/${filepath}`
    fm.path = posix.join(dir, `/${name}`.replace('/+page', '').replace('.svelte', ''))
    for (const key of ['tags', 'flags']) {
      if (Array.isArray(fm[key]))
        fm[key] = [...new Set(fm[key])]
    }
    const slugger = new Slugger()
    const toc = []
    // Existing public fragments are a URL contract. Footnotes have their own namespace.
    const reserved = new Set(['footnote-label'])
    visit(tree, 'heading', (node) => {
      const title = toString(node)
      let slug = slugger.slug(title)
      while (reserved.has(slug) || slug.startsWith('user-content-fn'))
        slug = slugger.slug(`section-${title}`)
      reserved.add(slug)
      node.data = { ...node.data, hProperties: { id: slug } }
      toc.push({ depth: node.depth, slug, title })
    })
    if (fm.toc !== false)
      fm.toc = toc.length ? toc : false
  }
}

function markdownPolicy() {
  return (tree, file) => {
    // Articles are data, not arbitrary Svelte/HTML source. Code fences remain literal.
    visit(tree, 'html', () => {
      throw new Error('Raw HTML is not supported in articles; use Markdown or an authored Svelte page')
    })
    visit(tree, 'text', (node, index, parent) => {
      if (!parent || index === undefined)
        return
      const raw = String(file.value).slice(node.position?.start.offset, node.position?.end.offset)
      if (/(?<!\\)\^\[/.test(raw))
        throw new Error('Legacy inline footnotes are unsupported; use [^label] with a footnote definition, or inline code for literal examples')
      const parts = node.value.split(/(\|\|[^|\n]+\|\|)/g).filter(Boolean)
      if (parts.length === 1 && parts[0] === node.value && !/^\|\|[^|\n]+\|\|$/.test(node.value))
        return
      const children = parts.map(value => /^\|\|[^|\n]+\|\|$/.test(value)
        ? { type: 'spoiler', data: { hName: 'span', hProperties: { className: ['spoiler'] }, hChildren: [{ type: 'text', value: value.slice(2, -2) }] } }
        : { type: 'text', value })
      parent.children.splice(index, 1, ...children)
      return index + children.length
    })
  }
}

// Only generated IDs occur (raw HTML is rejected); retain established heading fragments.
// Default sanitization still rejects unsafe URL protocols and arbitrary HTML attributes.
const schema = {
  ...defaultSchema,
  clobber: [],
  attributes: {
    ...defaultSchema.attributes,
    span: [...(defaultSchema.attributes.span ?? []), ['className', 'spoiler']],
  },
}

function articleComponents() {
  return async (tree) => {
    const highlights = []
    visit(tree, 'element', (node, index, parent) => {
      if (node.tagName === 'img' && node.properties.src) {
        node.tagName = 'MarkdownImage'
        delete node.properties.title
      }
      if (node.tagName === 'table') {
        node.tagName = 'MarkdownTable'
        node.properties = {}
      }
      if (node.tagName === 'pre' && node.children[0]?.tagName === 'code') {
        const code = node.children[0]
        const lang = code.properties.className?.find(name => name.startsWith('language-'))?.slice(9) || 'text'
        const value = code.children.map(child => child.value ?? '').join('').replace(/\n$/, '')
        highlights.push(codeToHast(value, { lang, theme: 'material-theme' }).then(({ children }) => {
          parent.children[index] = children[0]
        }))
      }
    })
    await Promise.all(highlights)
  }
}

const processor = unified()
  .use(remarkParse)
  .use(remarkFrontmatter)
  .use(remarkGfm)
  .use(readFrontmatter)
  .use(remarkFFF, { presets: [], strict: { media: { array: false, type: 'string' } }, target: ['fm'] })
  .use(markdownPolicy)
  .use(articleMetadata)
  .use(remarkSmartypants, { dashes: 'oldschool' })
  .use(remarkRehype, { footnoteLabel: '脚注', footnoteBackLabel: (reference, rereference) => `脚注 ${reference + 1}${rereference > 1 ? `-${rereference}` : ''} の参照元に戻る` })
  .use(rehypeSanitize, schema)
  .use(rehypeAutolinkHeadings, { behavior: 'wrap', test: node => node.properties.id !== 'footnote-label' })
  .use(rehypeExternalLinks, { rel: ['nofollow', 'noopener', 'noreferrer', 'external'], target: '_blank' })
  .use(articleComponents)
  .freeze()

export async function compileMarkdown(content, filename) {
  try {
    const vfile = new VFile({ value: content, path: filename })
    const tree = processor.parse(vfile)
    const html = toHtml(await processor.run(tree, vfile))
    const metadata = vfile.data.fm
    return { metadata, html }
  }
  catch (error) {
    throw new Error(`Markdown compilation failed (${filename}): ${error.message}`, { cause: error })
  }
}

export function markdownPreprocess() {
  return {
    name: 'urara-markdown',
    async markup({ content, filename }) {
      if (!filename || !extensions.some(extension => filename.endsWith(extension)))
        return
      const { metadata, html } = await compileMarkdown(content, filename)
      const data = JSON.stringify(metadata).replaceAll('<', '\\u003c')
      // Encode braces so code/text/attribute content cannot become Svelte expressions.
      const body = html.replaceAll('{', '&#123;').replaceAll('}', '&#125;')
      return { code: `<script module>export const metadata = ${data}</script>
<script>
import PostLayout from '#lib/components/post_layout.svelte'
import MarkdownImage from '#lib/components/prose/img.svelte'
import MarkdownTable from '#lib/components/prose/table.svelte'
</script>
<PostLayout {...metadata}>${body}</PostLayout>` }
    },
  }
}
