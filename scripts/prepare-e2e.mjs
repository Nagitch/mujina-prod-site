import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import process from 'node:process'

const env = { ...process.env, ADAPTER: 'static' }
delete env.VERCEL
delete env.E2E_MARKDOWN_FIXTURE
function build(fixture = false) {
  execFileSync('pnpm', ['build'], { stdio: 'inherit', env: { ...env, ...(fixture ? { E2E_MARKDOWN_FIXTURE: '1' } : {}) } })
}
await fs.rm('.e2e', { recursive: true, force: true })
await fs.mkdir('.e2e')
if (!process.argv.includes('--reuse-build'))
  build()
assert.ok(!(await fs.readFile('build/posts.json', 'utf8')).includes('/blog/markdown-regression'), 'Fixture leaked into production build')
await assert.rejects(fs.access('build/blog/markdown-regression/index.html'), { code: 'ENOENT' }, 'Fixture route leaked into production build')
await fs.cp('build', '.e2e/site', { recursive: true })
try {
  build(true)
  await fs.cp('build', '.e2e/fixture', { recursive: true })
  await fs.access('.e2e/fixture/blog/markdown-regression/index.html')
  for (const file of ['sitemap.xml', 'feed.json', 'atom.xml', 'sw.js'])
    assert.ok(!(await fs.readFile(`.e2e/fixture/${file}`, 'utf8')).includes('/blog/markdown-regression'), `Fixture leaked into ${file}`)
  assert.notEqual(await fs.readFile('.e2e/site/sw.js', 'utf8'), await fs.readFile('.e2e/fixture/sw.js', 'utf8'), 'Update fixture must produce a different worker')
}
finally {
  execFileSync('pnpm', ['clean'], { stdio: 'inherit', env })
  await fs.rm('build', { recursive: true, force: true })
  await fs.cp('.e2e/site', 'build', { recursive: true })
}
