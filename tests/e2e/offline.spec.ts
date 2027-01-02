import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { serveStatic } from '../../scripts/serve-static.mjs'

async function controlled(page: Page) {
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true)
}

test('offline routes, images and explicit fallback', async ({ page, context }) => {
  await page.goto('/blog/rust-rhai-benchmark/')
  await controlled(page)
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('article h1')).toContainText('Rust / Rhai')
  for (const image of await page.locator('article main picture img').all()) {
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  }
  for (const route of ['/', '/blog/', '/portfolio/']) {
    await page.goto(route)
    await expect(page.locator('main').first()).toBeVisible()
  }
  for (const route of ['/missing-offline-test/', '/slides/metrics-visualization-for-realtime-services/']) {
    await page.goto(route)
    await expect(page.getByRole('heading', { name: 'このページはオフラインでは開けません' })).toBeVisible()
  }
  await context.setOffline(false)
})

test('new worker waits for consent and other tabs, preserves unrelated cache', async ({ page, context }) => {
  let root = '.e2e/site'
  const server = await serveStatic({ root: () => root })
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  try {
    const url = `${origin}/blog/rust-rhai-benchmark/`
    await page.goto(url)
    await controlled(page)
    await page.evaluate(async () => {
      await caches.open('e2e-unrelated')
      await caches.open(`workbox-precache-v2-${location.origin}/`)
    })
    const second = await context.newPage()
    await second.goto(`${origin}/blog/`)
    await controlled(second)
    root = '.e2e/fixture'
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update())
    const apply = page.getByRole('button', { name: '更新して再読み込み' })
    await expect(apply).toBeVisible({ timeout: 30_000 })
    await apply.click()
    await expect(page.getByRole('status')).toContainText('他のタブを閉じて')
    await second.close()
    await apply.click()
    await expect(page.getByRole('status')).toHaveCount(0, { timeout: 30_000 })
    await expect(page).toHaveURL(url)
    await expect(page.locator('article h1')).toContainText('Rust / Rhai')
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain('e2e-unrelated')
    expect(await page.evaluate(() => caches.keys())).not.toContain(`workbox-precache-v2-${origin}/`)
  }
  finally {
    await context.close()
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
