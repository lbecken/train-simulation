// Drives the built app in a real browser. Usage: vite preview --port 4173 & node test/browser.mjs [journey|controls|touch]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const proxy = process.env.HTTPS_PROXY, url = process.env.APP_URL ?? 'http://127.0.0.1:4173/'
const browser = await chromium.launch({ proxy: proxy ? { server: proxy, bypass: '127.0.0.1,localhost' } : undefined })
let failed = 0
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, detail) }
const open = async (query, size = { width: 1400, height: 900 }) => {
  const page = await browser.newPage({ viewport: size, locale: 'en-CH' })
  page.problems = []
  page.on('pageerror', (e) => page.problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text()) })
  await page.goto(url + query)
  await page.waitForSelector('.timebar', { timeout: 40000 })
  return page
}
const text = (p, q) => p.locator(q).first().innerText()

async function journey() {
  const p = await open('?at=2027-01-12T10:30&station=8507000')
  await p.waitForSelector('.board button')
  check('board opens from a link', (await text(p, 'h2')) === 'Bern' && (await p.locator('.board button').count()) >= 20)
  await p.locator('.board button', { hasText: 'IC' }).first().click()
  await p.waitForSelector('.facts')
  check('train shows its stops and formation', (await p.locator('.stops li').count()) > 3 && (await p.locator('.car').count()) > 3)
  await p.locator('.stops button', { hasText: 'Bern' }).first().click()
  await p.waitForSelector('.tabs')
  check('a stop opens its board', (await text(p, 'h2')) === 'Bern')
  await p.locator('.board button', { hasText: 'IC' }).first().click()
  await p.waitForSelector('.facts')
  await p.waitForTimeout(1800)
  // the followed train may never move faster on screen than a real train could at that zoom and clock speed
  for (const speed of [10, 60]) {
    await p.locator('.segments button', { hasText: `${speed}×` }).click()
    await p.waitForTimeout(700)
    const steps = await p.evaluate(() => new Promise((done) => {
      const out = [], tag = document.querySelector('.tag'), began = performance.now(); let last = null
      const look = () => {
        const m = /translate\(([-\d.]+)px, ?([-\d.]+)px/.exec(tag.style.transform), t = performance.now()
        if (m && !tag.hidden) { const at = [+m[1], +m[2], t]; if (last) out.push([Math.hypot(at[0] - last[0], at[1] - last[1]), t - last[2]]); last = at }
        if (t - began < 5000) requestAnimationFrame(look); else done(out)
      }
      look()
    }))
    const zoom = 12.6, metre = (512 * 2 ** zoom) / (40075016 * Math.cos((47 * Math.PI) / 180)), most = (250 / 3.6) * speed * metre
    const total = steps.reduce((n, x) => n + x[0], 0), worst = Math.max(...steps.map(([d, ms]) => (d / Math.max(ms, 150)) * 1000))
    check(`movement at ${speed}× stays within a real train's speed`, steps.length > 5 && total > 1 && worst < most, `${worst.toFixed(0)} of at most ${most.toFixed(0)} px/s, ${steps.length} frames`)
  }
  await p.keyboard.press('Escape')
  check('no errors during the journey', !p.problems.length, p.problems.join(' | '))
}

async function controls() {
  const p = await open('?at=2027-01-12T10:28')
  await p.waitForFunction(() => /\d{3}/.test(document.querySelectorAll('.list b')[0]?.textContent ?? ''), null, { timeout: 20000 })
  const morning = Number(await text(p, '.list [role=switch] b'))
  await p.locator('.day input').evaluate((e) => { e.value = '180'; e.dispatchEvent(new Event('input', { bubbles: true })) })
  await p.waitForFunction((n) => Number(document.querySelector('.list [role=switch] b').textContent) < n / 5, morning, { timeout: 15000 })
  check('scrubbing to three in the morning empties the network', (await text(p, '.time')).startsWith('03:00'), `${morning} trains, then ${await text(p, '.list [role=switch] b')}`)
  check('night theme follows the sun', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'dark')
  await p.locator('.search input').fill('zurich')
  await p.waitForSelector('.hits li')
  check('search ignores accents', (await text(p, '.hits li')) === 'Zürich HB')
  await p.keyboard.press('Enter')
  await p.waitForSelector('.tabs')
  for (const [l, word] of [['de', 'Abfahrt'], ['fr', 'Départs'], ['it', 'Partenze'], ['en', 'Departures']]) { await p.locator('.bar select').selectOption(l); check(`language ${l}`, (await text(p, '.tabs button')) === word) }
  await p.waitForFunction(() => !/…/.test(document.querySelector('.list').textContent), null, { timeout: 40000 })
  await p.locator('.day input').evaluate((e) => { e.value = '1020'; e.dispatchEvent(new Event('input', { bubbles: true })) })
  await p.locator('.tabs button').nth(2).click()
  await p.waitForSelector('.board button')
  check('local transport near the station is listed', (await p.locator('.board button').count()) >= 20)
  await p.locator('.segments button').first().click()
  const swiss = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', hour: '2-digit', minute: '2-digit' })
  check('Now returns to Swiss time', [0, 1].some((m) => swiss.format(Date.now() - m * 6e4) === swiss.format(Date.now())) && (await text(p, '.time')).startsWith(swiss.format(Date.now())))
  check('no errors in the controls', !p.problems.length, p.problems.join(' | '))
}

async function touch() {
  const p = await open('?at=2027-06-15T18:10', { width: 390, height: 844 })
  const wide = await p.evaluate(() => document.documentElement.scrollWidth)
  check('phone layout does not overflow', wide <= 390, `${wide} px`)
  await p.waitForTimeout(4000)
  // a tap on the busiest part of the map must hit a vehicle or a station
  await p.mouse.click(215, 185)
  await p.waitForSelector('.head', { timeout: 8000 }).then(() => check('a tap on the map opens something', true), () => check('a tap on the map opens something', false))
  check('no errors on the phone', !p.problems.length, p.problems.join(' | '))
}

const all = { journey, controls, touch }, wanted = process.argv.slice(2)
await Promise.all(Object.keys(all).filter((k) => !wanted.length || wanted.includes(k)).map((k) => all[k]().catch((e) => check('run', false, e.message.slice(0, 300)))))
await browser.close()
process.exit(failed ? 1 : 0)
