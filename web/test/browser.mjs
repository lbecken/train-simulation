// Drives the built app in a real browser. Usage: vite preview --port 4173 & node test/browser.mjs [journey|controls|touch|three|cab|guide|guideride|guidelink]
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
        if (m && !tag.hidden) { const at = [+m[1], +m[2], +tag.dataset.clock]; if (last && at[2] !== last[2]) out.push([Math.hypot(at[0] - last[0], at[1] - last[1]), at[2] - last[2]]); last = at }
        if (t - began < 5000) requestAnimationFrame(look); else done(out)
      }
      look()
    }))
    // measured against the clock of the simulation, so a slow computer changes nothing
    const zoom = 12.6, metre = (512 * 2 ** zoom) / (40075016 * Math.cos((47 * Math.PI) / 180)), most = (250 / 3.6) * metre
    const total = steps.reduce((n, x) => n + x[0], 0), worst = Math.max(...steps.map(([d, s]) => d / Math.max(s, 0.5)))
    check(`movement at ${speed}× stays within a real train's speed`, steps.length > 5 && total > 1 && worst < most, `${(worst / metre * 3.6).toFixed(0)} of at most 250 km/h, ${steps.length} frames`)
  }
  // a metro: its stops must stay on the map once the buses are there, and the next one is named beside the line
  await p.locator('.segments button', { hasText: '1×' }).first().click()
  await p.waitForFunction(() => !/…/.test(document.querySelector('.list').textContent), null, { timeout: 40000 })
  await p.locator('.search input').fill('lausanne flon')
  await p.waitForSelector('.hits li')
  await p.locator('.hits li', { hasText: /^Lausanne, Flon$/ }).first().click()
  await p.waitForFunction(() => document.querySelector('h2')?.textContent === 'Lausanne, Flon')
  await p.locator('.tabs button').last().click()
  await p.locator('.board button').filter({ has: p.locator('.line', { hasText: /^m2$/i }) }).first().click()
  await p.waitForSelector('.facts')
  // time stands still while the names are compared
  await p.locator('.timebar > button').first().click()
  await p.waitForFunction(() => !window.flat.isMoving() && window.flat.queryRenderedFeatures({ layers: ['next-name'] })[0]?.properties.name === document.querySelector('.stops .next .to').textContent, null, { timeout: 15000 }).catch(() => {})
  const metro = await p.evaluate(() => {
    const m = window.flat, names = (layer) => [...new Set(m.queryRenderedFeatures({ layers: [layer] }).map((f) => f.properties.name))], next = names('next-name')
    const free = m.queryRenderedFeatures({ layers: ['call-dot'] }).map((f) => ({ name: f.properties.name, ...m.project(f.geometry.coordinates) })).filter((d) => d.x > 330 && d.x < 900 && d.y > 60 && d.y < 700 && !next.includes(d.name))
    return { next, dots: names('call-dot').length, halts: names('halt-dot'), panel: document.querySelector('.stops .next .to').textContent, free }
  })
  check('only the next stop is named on the line', metro.next.length === 1 && metro.next[0] === metro.panel && metro.dots >= 4, `${metro.next}, ${metro.dots} dots in view`)
  check('tram and metro stops stay when the buses arrive', ['Lausanne, Bessières', 'Lausanne, Ours'].some((n) => metro.halts.includes(n)), `${metro.halts.length} stops in view`)
  // where a vehicle stands on the dot, the vehicle answers instead
  const said = []
  for (const d of metro.free) {
    await p.mouse.move(d.x, d.y)
    said.push(await p.waitForFunction((name) => { const h = document.querySelector('.hovertag'); return !h.hidden && (h.textContent === name ? 'stop' : h.querySelector('b') ? 'vehicle' : false) }, d.name, { timeout: 2000 }).then((h) => h.jsonValue(), () => 'nothing'))
  }
  check('every dot tells its name', said.length > 2 && !said.includes('nothing') && said.includes('stop'), said.join(' '))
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

async function three() {
  // without a graphics card every picture is slow, so the window is small and shadows are off
  const p = await open('?at=2027-01-12T10:28&station=8507000&quality=low', { width: 900, height: 560 })
  await p.waitForSelector('.board button')
  await p.locator('.three').click()
  const state = () => p.evaluate(() => ({ ...window.world?.state, ...window.world?.where() }))
  await p.waitForFunction(() => window.world?.state.tracks > 1 && window.world.state.cars > 50 && window.world.state.terrain > 40 && window.world.state.houses > 0, null, { timeout: 60000 }).catch(() => {})
  const s = await state()
  check('3D shows terrain, buildings, tracks and vehicles', s.tracks > 1 && s.cars > 50 && s.terrain > 40 && s.houses > 0 && s.failed === 0, JSON.stringify(s))
  // every rail vehicle in the open must stand on a drawn rail: compare its axles with the nearest rail
  const standing = () => p.evaluate(() => {
    const w = window.world, f = w.stream.frame, rails = []
    for (const t of w.tracks.values()) if (t !== 'loading') { const m = t.group.matrix.elements, g = t.near[0]?.geometry; if (g) for (let i = 0, a = g.attributes.position; i < a.count; i += 2) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); rails.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]) } }
    const cells = new Map(), key = (x, y) => Math.round(x / 40) + ',' + Math.round(y / 40)
    for (let i = 0; i < rails.length; i += 3) { const k = key(rails[i], rails[i + 1]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i) }
    const out = []
    for (let i = 0; i < f.count; i++) { const o = i * 20, d = f.data; if (d[o + 13] > 2 || d[o + 16] || Math.hypot(d[o] - w.controls.target.x, d[o + 1] - w.controls.target.y) > 1200) continue; let best = Infinity; for (const j of cells.get(key(d[o], d[o + 1])) ?? []) if (Math.hypot(rails[j] - d[o], rails[j + 1] - d[o + 1]) < 12) best = Math.min(best, Math.abs(rails[j + 2] - d[o + 2])); if (best < Infinity) out.push(best) }
    out.sort((a, b) => a - b); return [out.length, out[out.length >> 1], out[Math.floor(out.length * 0.95)]]
  })
  const off = await standing()
  check('trains stand on the rails', off[0] > 20 && off[1] < 0.15 && off[2] < 0.6, `${off[0]} cars, height off by ${off[1]?.toFixed(2)} m in the middle, ${off[2]?.toFixed(2)} m at worst`)
  // click the train nearest to the middle of the free part of the picture
  const car = await p.evaluate(() => {
    const w = window.world, f = w.stream.frame, box = document.querySelector('.world').getBoundingClientRect(), v = w.controls.target.clone(), out = []
    for (let i = 0; i < f.count; i++) { const o = i * 20, d = f.data; if (d[o + 13] > 2 || d[o + 16]) continue; v.set((d[o] + d[o + 3]) / 2, (d[o + 1] + d[o + 4]) / 2, (d[o + 2] + d[o + 5]) / 2 + 2).project(w.camera); const x = (v.x + 1) / 2 * box.width, y = (1 - v.y) / 2 * box.height; if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') out.push([Math.hypot(x - 380, y - 250), x, y]) }
    return out.sort((a, b) => a[0] - b[0])[0]
  })
  await p.mouse.click(car[1], car[2])
  await p.waitForSelector('.facts', { timeout: 10000 }).catch(() => {})
  await p.waitForTimeout(4000)
  check('the next stop is named in 3D', await p.evaluate(() => { const e = [...document.querySelectorAll('.place.next')]; return e.length === 1 && e[0].textContent === document.querySelector('.stops .next .to').textContent }), await p.evaluate(() => document.querySelector('.place.next')?.textContent))
  const follow = await p.evaluate(() => { const w = window.world, t = w.controls.target, at = w.followed?.at; return [at ? at.distanceTo(t) : -1, w.where().distance] })
  check('a click on a train opens it and the camera follows', (await p.locator('.facts').count()) === 1 && follow[0] >= 0 && follow[0] < 30 && follow[1] < 200, `${follow[0].toFixed(1)} m from the middle, seen from ${follow[1].toFixed(0)} m`)
  // the followed train is drawn from its own measurements, not as a simple shape
  const drawn = await p.evaluate(() => { const w = window.world, f = w.stream.frame, key = w.followed?.key; let cars = 0, real = 0; for (let i = 0; i < f.count; i++) if (f.keys[i] === key) { cars++; if (f.data[i * 20 + 18] >= 0) real++ } return [cars, real, [...w.cars.units.sets.values()].reduce((s, x) => s + x.n, 0)] })
  check('the followed train is a model of the real one', drawn[0] > 0 && drawn[0] === drawn[1] && drawn[2] >= drawn[0], `${drawn[1]} of ${drawn[0]} cars, ${drawn[2]} models in view`)
  // so is everything else around the station: trams, buses and boats
  const kinds = await p.evaluate(() => { const f = window.world.stream.frame, out = {}; for (let i = 0; i < f.count; i++) { const k = f.data[i * 20 + 13]; (out[k] ??= new Set()).add(f.data[i * 20 + 18]) } return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.size])) })
  check('trams and buses have models of their own', kinds[3] > 1 && kinds[4] > 3, JSON.stringify(kinds))
  await p.locator('.search input').fill('landquart')
  await p.waitForSelector('.hits li')
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => { const w = window.world.where(); return Math.hypot(w.lon - 9.554, w.lat - 46.967) < 0.02 && [...window.world.tracks.values()].some((t) => t !== 'loading' && Math.hypot(t.at.lon - 9.554, t.at.lat - 46.967) < 0.1) }, null, { timeout: 30000 }).catch(() => {})
  const there = await state()
  check('search flies to the other end of the country', Math.hypot(there.lon - 9.554, there.lat - 46.967) < 0.02 && there.failed === 0, JSON.stringify(there))
  // back to the station, then a train from its board although the camera is 170 km away
  await p.locator('.search input').fill('geneve')
  await p.waitForSelector('.hits li')
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => Math.hypot(window.world.where().lon - 6.142, window.world.where().lat - 46.21) < 0.02, null, { timeout: 20000 }).catch(() => {})
  await p.evaluate(() => window.world.goTo({ lon: 9.554, lat: 46.967 }))
  await p.waitForTimeout(3000)
  await p.waitForSelector('.board button')
  await p.locator('.board button', { hasText: 'IC' }).first().click()
  await p.waitForFunction(() => window.world.followed && window.world.where().lon < 6.7, null, { timeout: 25000 }).catch(() => {})
  await p.waitForTimeout(2500)
  const far = await p.evaluate(() => { const w = window.world; return [w.where().lon, w.followed ? w.followed.at.distanceTo(w.controls.target) : -1, w.where().distance] })
  check('a train at the other end of the country can be followed', far[0] < 6.7 && far[1] >= 0 && far[1] < 30, far.map((x) => x.toFixed(2)).join(' '))
  // the tracks around the followed train have to be there first
  for (let i = 0; i < 40 && (await standing())[0] <= 3; i++) await p.waitForTimeout(500)
  // the origin of the scene moves along on long rides: nothing may vanish, jump or leave the rails
  const moved = await p.evaluate(async () => {
    const w = window.world, before = w.where(), sign = w.names.find((n) => n.hit), side = sign?.at.distanceTo(w.controls.target), count = w.stream.frame.count
    w.rebase({ lon: before.lon + 0.12, lat: before.lat + 0.06 })
    await new Promise((d) => { const n = w.state.pictures, t = setInterval(() => { if (w.state.pictures > n) { clearInterval(t); d() } }, 5) })
    const after = w.where()
    return [w.stream.frame.count / count, Math.hypot((after.lon - before.lon) * 76000, (after.lat - before.lat) * 111000), sign ? Math.abs(sign.at.distanceTo(w.controls.target) - side) : 0, w.followed ? 1 : 0]
  })
  const still = await standing()
  check('nothing jumps when the origin moves', moved[0] > 0.8 && moved[1] < 60 && moved[2] < 60 && moved[3] === 1 && still[0] > 3 && still[2] < 0.6, `${moved.map((x) => x.toFixed(2)).join(' ')}, ${still[0]} cars, height off by at most ${still[2]?.toFixed(2)} m`)
  await p.locator('.three').click()
  await p.waitForFunction(() => document.querySelector('.world').hidden && !document.querySelector('.world canvas'), null, { timeout: 8000 }).catch(() => {})
  check('the map returns', await p.evaluate(() => document.querySelector('.world').hidden && document.querySelectorAll('.map canvas').length > 0 && !document.querySelector('.world canvas')))
  check('no errors in 3D', !p.problems.length, [...new Set(p.problems)].slice(0, 4).join(' | '))
}

async function cab() {
  // from the map straight to the front of a train, as it runs through the tunnels below Wassen
  const p = await open('?at=2027-01-12T10:26:15&train=865&quality=low', { width: 920, height: 540 })
  await p.waitForSelector('.facts')
  await p.locator('.panel .row .button').nth(1).click()
  await p.waitForFunction(() => window.world?.riding && window.world.cab.inside > 0, null, { timeout: 60000 }).catch(() => {})
  // where the eye is, compared with the front axle that is drawn
  const seat = () => p.evaluate(() => { const w = window.world, f = w?.stream.frame, i = f?.keys.indexOf(w.riding?.key) ?? -1; if (i < 0) return null; const s = w.stream.share(), at = (k) => f.data[i * 20 + k] + (f.data[i * 20 + k + 6] - f.data[i * 20 + k]) * s; return [Math.hypot(w.cab.eye.x - at(0), w.cab.eye.y - at(1)), w.cab.eye.z - at(2), w.cab.group.children[0].geometry.drawRange.count] })
  const a = await seat()
  check('the ride starts from the map, at the front of the train', a && a[0] < 12 && a[1] > 2 && a[1] < 3.6, a?.map((x) => x.toFixed(1)).join(' '))
  check('the tunnel has walls', a?.[2] > 500, `${a?.[2]} corners`)
  const run = await p.evaluate(async () => {
    const c = window.world.cab, own = c.set, out = []
    c.set = function (r, share, ...more) { const ok = own.call(this, r, share, ...more), f = window.world.stream.frame; if (ok) out.push([f.from + (f.to - f.from) * share, this.eye.x, this.eye.y, r.s0 + (r.s1 - r.s0) * share, window.world.frame.lon]); return ok }
    await new Promise((d) => setTimeout(d, 7000)); c.set = own
    const steps = out.slice(1).map((x, i) => ({ t: x[0] - out[i][0], d: Math.hypot(x[1] - out[i][1], x[2] - out[i][2]), s: x[3] - out[i][3], same: x[4] === out[i][4] })).filter((x) => x.same && x.t > 0), t = steps.reduce((n, x) => n + x.t, 0)
    return { steps: steps.length, speed: steps.reduce((n, x) => n + x.d, 0) / t * 3.6, back: steps.filter((x) => x.s < -0.02).length, off: Math.max(...steps.map((x) => Math.abs(x.d - x.s))) }
  })
  const shown = Number((await text(p, '.cab .fast dd')))
  check('it moves evenly and as fast as the display says', run.steps > 10 && !run.back && run.off < 0.8 && Math.abs(run.speed - shown) < 6, `${run.speed.toFixed(0)} and ${shown} km/h, ${run.steps} pictures, at most ${run.off.toFixed(2)} m off`)
  // the head turns, and the ride goes on
  await p.mouse.move(440, 250); await p.mouse.down(); await p.mouse.move(310, 250, { steps: 4 }); await p.mouse.up()
  await p.waitForSelector('.cab .wide', { timeout: 6000 }).catch(() => {})
  const yaw = await p.evaluate(() => window.world.cab.yaw)
  await p.locator('.cab .wide').click(); await p.waitForTimeout(700)
  check('dragging looks around, and a button looks ahead again', yaw > 0.15 && (await p.evaluate(() => window.world.cab.yaw === 0 && !!window.world.riding)), yaw.toFixed(2))
  check('the fastest clock is off during the ride', await p.locator('.segments button', { hasText: '60×' }).isDisabled())
  await p.keyboard.press('Escape'); await p.waitForTimeout(3500)
  const out = await p.evaluate(() => { const w = window.world; return [!!w.riding, w.controls.enabled, w.where().distance, w.followed ? w.followed.at.distanceTo(w.controls.target) : -1, w.camera.fov] })
  check('Escape leads outside, and the camera follows the train', !out[0] && out[1] && out[2] > 60 && out[2] < 220 && out[3] >= 0 && out[3] < 30 && out[4] === 42 && (await p.locator('.cab').count()) === 0, out.map((x) => (typeof x === 'number' ? x.toFixed(0) : x)).join(' '))
  // every other kind of transport: tram, bus, boat, funicular or cable car
  await p.waitForFunction(() => document.querySelectorAll('.list b').length && !/…/.test(document.querySelector('.list').textContent), null, { timeout: 40000 })
  const seats = {}
  for (const [name, group, lon, lat] of [['tram', 5, 8.54, 47.375], ['bus', 6, 8.54, 47.375], ['boat', 7, 8.6, 47.27], ['cable', 8, 7.95, 46.6]]) {
    const found = await p.evaluate(async ([group, lon, lat]) => {
      const X = (v) => (v + 180) / 360, Y = (v) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (v * Math.PI) / 360)) / (2 * Math.PI), now = window.world.stream.frame.to
      const f = await window.app.ask('frame', { from: now, to: now + 1, view: { west: X(lon - 0.15), east: X(lon + 0.15), north: Y(lat + 0.12), south: Y(lat - 0.12) }, detail: false, groups: Array(9).fill(true), selected: -1 })
      for (const k of new Set([...f.keys].filter((_, i) => f.data[i * 10 + 8] === group))) { const v = await window.app.ask('vehicle', k, now); if (v.out && !v.standing) { await window.app.openVehicle(k); await window.app.ride(true); return true } }
    }, [group, lon, lat])
    await p.waitForFunction((g) => window.world?.riding && window.world.cab.key === window.world.riding.key && window.world.stream.frame.data[window.world.stream.frame.keys.indexOf(window.world.riding.key) * 20 + 17] === g, group, { timeout: 15000 }).catch(() => {})
    await p.waitForTimeout(2500)
    seats[name] = found && (await p.evaluate((g) => { const f = window.world.stream.frame; return f.data[f.keys.indexOf(window.world.riding?.key) * 20 + 17] === g }, group)) ? await seat() : null
  }
  check('trams, buses, boats and cable cars have a front seat too', Object.values(seats).every((x) => x && x[0] < 26 && x[1] > 1 && x[1] < 6), Object.entries(seats).map(([k, x]) => `${k} ${x?.slice(0, 2).map((y) => y.toFixed(1)).join('/')}`).join(', '))
  // when the service has ended the ride ends too
  await p.locator('.day input').evaluate((e) => { e.value = '200'; e.dispatchEvent(new Event('input', { bubbles: true })) })
  await p.waitForFunction(() => window.world && !window.world.riding, null, { timeout: 10000 }).catch(() => {})
  check('the ride ends with the service', await p.evaluate(() => !window.world.riding && !document.querySelector('.cab')))
  check('no errors in the cab', !p.problems.length, [...new Set(p.problems)].slice(0, 4).join(' | '))
}

async function guide() {
  const p = await open('?at=2027-01-26T08:06'), title = () => text(p, '.guide h2'), clock = () => text(p, '.time'), back = () => p.locator('.guide .head button').first().click()
  p.setDefaultTimeout(8000)
  await p.locator('.toguide').click(); await p.waitForSelector('.topics')
  check('the guide opens from the start panel', (await p.locator('.topics li').count()) === 13)
  // the buses come later than the trains, and one page needs them
  await p.waitForFunction(() => !/…/.test(document.querySelector('.list').textContent), null, { timeout: 40000 })
  const seen = [], drawn = [2, 3, 4, 5, 6, 7, 11]
  for (let i = 0; i < 13; i++) {
    await p.locator('.topics li button').nth(i).click()
    await p.waitForSelector('.guide .nextpage')
    await p.waitForFunction(() => document.querySelector('.guide').textContent.length > 450, null, { timeout: 15000 }).catch(() => {})
    // the heights for the picture of the Alps are loaded when the page opens
    if (drawn.includes(i)) await p.waitForSelector('.guide .plot svg', { timeout: 15000 }).catch(() => {})
    seen.push(await p.evaluate(() => ({ title: document.querySelector('.guide h2').textContent, text: document.querySelector('.guide').textContent, pictures: document.querySelectorAll('.guide .plot svg').length, wide: document.querySelector('.panel .scroll').scrollWidth - document.querySelector('.panel .scroll').clientWidth })))
    await back()
  }
  check('every page has its content', new Set(seen.map((x) => x.title)).size === 13 && seen.every((x) => x.text.length > 450 && !/undefined|NaN|\[object/.test(x.text) && x.wide <= 0), seen.filter((x) => x.text.length <= 450 || /undefined|NaN|\[object/.test(x.text) || x.wide > 0).map((x) => `${x.title}: ${x.text.length} letters, ${x.wide} px`).join(', '))
  check('the timetable pages have their diagrams', drawn.every((i) => seen[i].pictures > 0), seen.map((x) => x.pictures).join(' '))
  // the reasons lead to their pages
  await p.locator('.topics li button').nth(2).click(); await p.waitForSelector('.reasons li')
  const reasons = await p.locator('.reasons li').count(), marks = await p.locator('.plot svg circle').count()
  await p.locator('.toward').first().click()
  check('eight reasons lead to their pages', reasons === 8 && marks > 100 && (await title()) === 'The heartbeat', `${reasons} reasons, ${marks} trains in the picture`)
  // an example sets clock, speed and map, and the guide stays
  const zoom = await p.evaluate(() => window.flat.getZoom())
  await p.locator('.show').click(); await p.waitForTimeout(2500)
  check('an example plays on the map', /^07:(48|49)/.test(await clock()) && (await p.evaluate(() => window.flat.getZoom())) > zoom + 3 && (await title()) === 'The heartbeat', await clock())
  // the mark on the dial follows the running clock
  const first = await text(p, '.guide .readout'); await p.waitForTimeout(8000)
  check('the diagram runs with the clock', (await text(p, '.guide .readout')) !== first, first)
  await back(); await p.locator('.topics li button').nth(11).click(); await p.waitForSelector('.show')
  await p.locator('.show').click(); await p.waitForTimeout(2500)
  const label = await text(p, '.tag')
  check('a train is followed under the Alps', /\d{3} km\/h/.test(label), label.replace(/\s+/g, ' '))
  // from the guide to a board and back
  await back(); await p.locator('.topics li button').nth(1).click(); await p.locator('.show').click()
  await p.waitForSelector('.tabs')
  check('the guide opens a board', (await text(p, 'h2')) === 'Bern' && (await p.locator('.guide').count()) === 0)
  await p.locator('.toguide').click(); await p.waitForSelector('.guide h2')
  check('and is still there afterwards', (await title()) === 'Which train is which')
  await p.locator('select').first().selectOption('de')
  await p.waitForFunction(() => document.querySelector('.guide h2')?.textContent === 'Welcher Zug ist das?', null, { timeout: 5000 }).catch(() => {})
  check('the guide speaks the chosen language', (await title()) === 'Welcher Zug ist das?', await title())
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  check('Escape closes the guide', (await p.locator('.guide').count()) === 0)
  check('no errors in the guide', !p.problems.length, p.problems.join(' | '))
}

async function guideride() {
  const p = await open('?at=2027-01-26T08:06&guide=use&quality=low', { width: 390, height: 844 })
  await p.locator('.show').click(); await p.waitForFunction(() => window.world?.riding, null, { timeout: 60000 }); await p.waitForTimeout(1000)
  const at = await p.evaluate(() => { const b = (q) => document.querySelector(q)?.getBoundingClientRect(); return { cab: b('.cab')?.bottom, panel: b('.panel')?.top, credits: b('.credits')?.bottom, top: b('.cab')?.top, title: document.querySelector('.guide h2')?.textContent } })
  check('the guide starts a ride at the front', at.cab > 0 && at.title === 'Using the simulator', await text(p, '.time'))
  check('on a phone, display, credits and guide do not cover each other', at.cab <= at.panel && at.credits <= at.top, JSON.stringify(at))
  check('no errors on the ride', !p.problems.length, p.problems.join(' | '))
}

async function guidelink() {
  // the Alps page counts the day on the clock: here the base tunnel is maintained
  const a = await open('?at=2027-01-12T10:40&guide=alps'), counts = async () => (await a.locator('.guide').innerText()).match(/On (\d+ \w+ \d+), (\d+) passenger.* and (\d+) go over/)
  await a.waitForFunction(() => /passenger trains take/.test(document.querySelector('.guide').textContent), null, { timeout: 15000 }).catch(() => {})
  const alps = await counts()
  check('the guide counts the day on the clock', alps?.[1] === '12 January 2027' && +alps[2] < +alps[3], alps?.[0])
  // a link opens a page, and its diagrams answer to the keyboard
  const q = await open('?at=2027-01-26T08:06&guide=hubs', { width: 390, height: 844 })
  await q.waitForSelector('.guide svg'); const before = await text(q, '.guide .readout')
  await q.locator('.guide [tabindex="0"]').first().focus(); await q.keyboard.press('ArrowRight'); await q.keyboard.press('ArrowRight'); await q.waitForTimeout(200)
  check('diagrams can be read with the keyboard', (await text(q, '.guide .readout')) !== before, `${before} > ${await text(q, '.guide .readout')}`)
  check('the guide fits a phone', (await q.evaluate(() => document.documentElement.scrollWidth)) <= 390)
}

const all = { journey, controls, touch, three, cab, guide, guideride, guidelink }, wanted = process.argv.slice(2)
await Promise.all(Object.keys(all).filter((k) => !wanted.length || wanted.includes(k)).map((k) => all[k]().catch((e) => check('run', false, e.message.slice(0, 300)))))
await browser.close()
process.exit(failed ? 1 : 0)
