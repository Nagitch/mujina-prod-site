import { expect, test } from '@playwright/test'

const articles = [
  'announcement-site-opening',
  'gitlab-host-docker-macmini',
  'rust-rhai-benchmark',
  'site-technical-background',
  'site-trableshoots',
]

test('navigation, article routes, history and online 404', async ({ page, isMobile }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Mujina Production/ })).toBeVisible()
  if (isMobile)
    await page.getByRole('button', { name: 'メニュー' }).click()
  await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('link', { name: 'Blog' }).click()
  await expect(page).toHaveURL(/\/blog\/$/)
  const post = page.locator('main a.u-url.p-name[href="/blog/rust-rhai-benchmark/"]')
  await expect(post).toBeVisible()
  await post.click()
  await expect(page.locator('article h1')).toContainText('Rust / Rhai')
  await page.goBack()
  await expect(page).toHaveURL(/\/blog\/$/)
  await page.goForward()
  await expect(page.locator('article h1')).toContainText('Rust / Rhai')
  await page.reload()
  await expect(page.locator('article h1')).toContainText('Rust / Rhai')
  for (const slug of articles) {
    expect((await page.goto(`/blog/${slug}/`))?.status()).toBe(200)
    await expect(page.locator('article h1')).toBeVisible()
    await expect(page.locator('article main')).not.toBeEmpty()
  }
  expect((await page.goto('/missing-browser-test/'))?.status()).toBe(404)
})

test('tag filters and URL survive reload and toggle', async ({ page }) => {
  await page.goto('/blog/?tags=Rust')
  const rust = page.getByRole('button', { name: '#Rust', exact: true })
  await expect(rust).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('main a.u-url.p-name')).toHaveCount(1)
  await page.reload()
  await expect(rust).toHaveAttribute('aria-pressed', 'true')
  await rust.click()
  await expect(page.locator('main a.u-url.p-name')).toHaveCount(articles.length)
  const mac = page.getByRole('button', { name: '#Mac Mini', exact: true })
  await mac.click()
  await expect(mac).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('main a.u-url.p-name')).toHaveCount(1)
  expect(new URL(page.url()).searchParams.get('tags')).toBe('Mac Mini')
})

test('theme keyboard interaction, persistence, and reduced motion', async ({ page }) => {
  await page.goto('/')
  const picker = page.getByRole('button', { name: 'テーマを選ぶ' })
  await picker.focus()
  await page.keyboard.press('Enter')
  await expect(picker).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await expect(picker).toHaveAttribute('aria-expanded', 'false')
  await picker.click()
  await page.getByRole('button', { name: /Dark/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dracula')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dracula')
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('deferred video is only created after user action', async ({ page }) => {
  // Do not depend on external YouTube availability or send real playback requests.
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: 'test video' }))
  await page.goto('/')
  await expect(page.locator('iframe[src*="youtube"]')).toHaveCount(0)
  await page.getByRole('button', { name: '制作作品の紹介動画を再生（YouTube）' }).click()
  await expect(page.locator('iframe[src*="youtube-nocookie"]')).toBeVisible()
})

test('article images, code, headings and responsive overflow', async ({ page, isMobile }) => {
  await page.goto('/blog/rust-rhai-benchmark/')
  const main = page.locator('article main')
  const images = main.locator('picture img')
  await expect(images).toHaveCount(2)
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
    expect(await image.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('.avif')
  }
  await expect(main.locator('pre.shiki')).toBeVisible()
  if (!isMobile) {
    await page.goto('/blog/rust-rhai-benchmark/')
    const toc = page.getByRole('navigation', { name: '目次' })
    const link = toc.getByRole('link', { name: '結果', exact: true })
    await link.click()
    expect(decodeURIComponent(new URL(page.url()).hash)).toBe('#結果')
    await expect(main.locator('[id="結果"]')).toBeInViewport()
  }
  await page.goto('/blog/rust-rhai-benchmark/#%E7%B5%90%E6%9E%9C')
  await expect(main.locator('[id="結果"]')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
})

test('portfolio and feed links', async ({ page, isMobile }) => {
  await page.goto('/')
  if (isMobile)
    await page.getByRole('button', { name: 'メニュー' }).click()
  await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('link', { name: 'Portfolio' }).click()
  await expect(page).toHaveURL(/\/portfolio\/$/)
  await expect(page.locator('main')).toBeVisible()
  for (const file of ['atom.xml', 'feed.json', 'sitemap.xml'])
    expect((await page.request.get(`/${file}`)).ok()).toBe(true)
})
