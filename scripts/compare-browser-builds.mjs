import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { serveStatic } from './serve-static.mjs'

const [before, after, output = '.e2e/comparison'] = process.argv.slice(2)
if (!before || !after)
  throw new Error('Usage: pnpm test:e2e:compare <baseline-build> <candidate-build> [report-dir]')

const posts = JSON.parse(await fs.readFile(path.join(before, 'posts.json'), 'utf8'))
assert.deepEqual(JSON.parse(await fs.readFile(path.join(after, 'posts.json'), 'utf8')), posts, 'Public post metadata changed')
await fs.mkdir(output, { recursive: true })
const servers = await Promise.all([before, after].map(root => serveStatic({ root })))
const origins = servers.map(server => `http://127.0.0.1:${server.address().port}`)
const browser = await chromium.launch(process.env.E2E_CHROMIUM_PATH
  ? { executablePath: process.env.E2E_CHROMIUM_PATH, args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu'] }
  : {})
const report = []
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block', colorScheme: 'light' })
    await context.route('**/*', route => origins.some(origin => route.request().url().startsWith(`${origin}/`)) ? route.continue() : route.abort())
    for (const post of posts) {
      const pair = []
      for (const [index, origin] of origins.entries()) {
        const page = await context.newPage()
        const url = `${origin}${post.path}/`
        assert.equal((await page.goto(url)).status(), 200)
        const main = page.locator('article main')
        await main.locator('img').evaluateAll(images => Promise.all(images.map(async (image) => {
          image.loading = 'eager'
          await image.decode()
        })))
        await page.evaluate(() => document.fonts.ready)
        const semantic = await main.evaluate(node => ({
          headings: Array.from(node.querySelectorAll('h1,h2,h3,h4,h5,h6'), h => [h.id, h.textContent.trim()]),
          links: Array.from(node.querySelectorAll('a[href]'), a => a.getAttribute('href')),
          images: Array.from(node.querySelectorAll('img'), image => [image.getAttribute('src'), image.alt]),
          code: Array.from(node.querySelectorAll('pre'), pre => pre.textContent.trimEnd()),
          text: node.textContent.replace(/\s+/g, ' ').trim(),
        }))
        const file = path.join(output, `${post.path.split('/').at(-1)}-${viewport.width}-${index === 0 ? 'before' : 'after'}.png`)
        await main.screenshot({ path: file, animations: 'disabled' })
        pair.push({ file, semantic })
        await page.close()
      }
      const [a, b] = pair
      const changes = Object.keys(a.semantic).filter(key => JSON.stringify(a.semantic[key]) !== JSON.stringify(b.semantic[key]))
      const [first, second] = await Promise.all(pair.map(x => sharp(x.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })))
      let differentPixels = null
      if (first.info.width === second.info.width && first.info.height === second.info.height) {
        differentPixels = 0
        const diff = Buffer.alloc(first.data.length)
        for (let i = 0; i < diff.length; i += 4) {
          const changed = !first.data.subarray(i, i + 4).equals(second.data.subarray(i, i + 4))
          if (changed)
            differentPixels++
          diff.set(changed ? [255, 0, 0, 255] : [255, 255, 255, 255], i)
        }
        await sharp(diff, { raw: first.info }).png().toFile(path.join(output, `${post.path.split('/').at(-1)}-${viewport.width}-diff.png`))
      }
      report.push({ path: post.path, viewport: viewport.width, changes, differentPixels, dimensions: pair.map((_, i) => [first, second][i].info), before: a.file, after: b.file })
      if (changes.length)
        await fs.writeFile(path.join(output, `${post.path.split('/').at(-1)}-${viewport.width}-semantic.json`), JSON.stringify(pair, null, 2))
    }
    await context.close()
  }
}
finally {
  await browser.close()
  await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))))
}
await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report.map(({ path, viewport, changes, differentPixels }) => ({ path, viewport, changes, differentPixels })), null, 2))
// The pixel report is for review, not an auto-updating platform-dependent snapshot.
assert.ok(report.every(row => row.changes.every(change => change === 'text')), 'Article structure, links, images, or code changed; review the semantic reports')
