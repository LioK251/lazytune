const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');

let browser;
before(async () => { browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' }); });
after(async () => { await browser?.close(); });

async function app(t, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, reducedMotion: options.reducedMotion || 'reduce' });
  page.setDefaultTimeout(5000);
  t.after(() => page.close());
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'lazytune.test') {
      if (options.artwork && route.request().resourceType() === 'image' &&
          ['i.ytimg.com', 'yt3.googleusercontent.com'].includes(url.hostname)) {
        return route.fulfill({ path: path.join(__dirname, '../desktop/icons/icon.png') });
      }
      return route.abort();
    }
    const file = path.basename(url.pathname) || 'index.html';
    const contentType = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' }[path.extname(file)];
    await route.fulfill({ body: await fs.readFile(path.join(__dirname, '../dist', file)), contentType });
  });
  await page.addInitScript(options => {
    const track = { id: 'dQw4w9WgXcQ', title: 'Track', artist: 'Artist', artist_id: 'UCartist', album: '', artwork: '', duration: 180 };
    const playback = { track, playing: false, play_requested: false, position: 100, duration: 180, volume: .5, muted: false, seekable: true, liked: false, ad: false, ready: true, signed_in: false, queue: [track], error: null };
    const listeners = {}, pending = [];
    window.qa = {
      playback, pending, commands: [],
      emit(patch) { Object.assign(playback, patch); listeners.playback?.({ payload: structuredClone(playback) }); },
      fullscreen(active) { listeners['window-fullscreen']?.({payload: active}); },
      finish(error = false) { const p = pending.shift(); error ? p.reject('Player unavailable') : p.resolve(null); },
    };
    window.__TAURI__ = {
      event: { listen: async (name, callback) => { listeners[name] = callback; } },
      core: { invoke: async (command, args) => {
        window.qa.commands.push({ command, args });
        if (command === 'bootstrap') return { platform: options.platform || 'windows', settings: options.settings || {}, playback, version: 'test', warning: options.warning || null };
        if (command === 'check_update') return options.update || null;
        if (command === 'player_command') return new Promise((resolve, reject) => pending.push({ ...args.command, resolve, reject }));
        if (command === 'catalog') {
          const artist = args.query.type === 'browse' && args.query.value === 'UCartist';
          return {
            shelves: [{ title: 'Artists', items: [
              { id: 'UCartist', title: 'Artist', subtitle: '', artwork: 'https://yt3.googleusercontent.com/artist', playable: false },
              { id: 'VLplaylist', title: 'Playlist', subtitle: '', artwork: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', playable: false },
              { id: 'MPREalbum', title: 'Album', subtitle: 'Artist', artwork: '', playable: false },
              { id: track.id, title: 'Track', subtitle: 'Artist', artwork: '', playable: true },
            ] }],
            continuation: null,
            subscription: artist ? { channel_id: 'UCofficial', followed: false } : null,
            artist_top_songs: artist ? 'VLPLtopSongs' : null,
          };
        }
        if (command === 'plugin_status') return [];
        if (command === 'lyrics') return { lines: Array.from({ length: 40 }, (_, i) => ({ time: i * 5, text: `Lyric line ${i}` })), plain: '', source: 'Test' };
        if (command === 'apply_theme') { window.qa.appliedTheme = args.theme; return args.theme; }
        if (command === 'save_settings') { window.qa.savedSettings = args; return null; }
        return null;
      } },
    };
  }, options);
  await page.goto('http://lazytune.test');
  await page.waitForFunction(() => document.querySelector('[aria-label="Seek"]')?.value === '100');
  return page;
}

async function input(page, label, value, commit = false) {
  await page.getByRole('slider', { name: label, exact: true }).evaluate((e, { value, commit }) => {
    e.value = String(value);
    e.dispatchEvent(new Event('input', { bubbles: true }));
    if (commit) e.dispatchEvent(new Event('change', { bubbles: true }));
  }, { value, commit });
}
async function value(page, label) { return Number(await page.getByRole('slider', { name: label, exact: true }).inputValue()); }

test('volume thumb stays with the drag between delayed player reports', async t => {
  const page = await app(t);
  await input(page, 'Volume', .75);
  await page.evaluate(() => qa.finish());
  await page.evaluate(() => qa.emit({ volume: .5 }));
  assert.equal(await value(page, 'Volume'), .75);
  await input(page, 'Volume', .8, true);
  await page.evaluate(() => qa.finish());
  await page.evaluate(() => qa.emit({ volume: .75 }));
  assert.equal(await value(page, 'Volume'), .8);
  await page.evaluate(() => qa.emit({ volume: .8 }));
  await page.evaluate(() => qa.emit({ volume: .4 }));
  assert.equal(await value(page, 'Volume'), .4, 'external changes resume after acknowledgement');
});

test('seek holds its target through delayed reports and older completions', async t => {
  const page = await app(t);
  await input(page, 'Seek', 20, true);
  await page.evaluate(() => qa.finish());
  await page.evaluate(() => qa.emit({ position: 100 }));
  assert.equal(await value(page, 'Seek'), 20);
  await page.evaluate(() => qa.emit({ position: 20 }));
  await page.evaluate(() => qa.emit({ position: 21 }));
  assert.equal(await value(page, 'Seek'), 21);
  await input(page, 'Seek', 0, true);
  await input(page, 'Seek', 60);
  await page.evaluate(() => qa.finish());
  assert.equal(await value(page, 'Seek'), 60, 'an older seek must not finish a newer drag');
});

test('the seek slider accepts a pointer drag while playback reports keep arriving', async t => {
  const page = await app(t);
  const slider = page.getByRole('slider', { name: 'Seek', exact: true });
  const box = await slider.boundingBox();
  await page.mouse.move(box.x + box.width * .55, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .25, box.y + box.height / 2, { steps: 4 });
  const dragged = await value(page, 'Seek');
  await page.evaluate(() => qa.emit({ position: 101, seekable: true }));
  assert.equal(await value(page, 'Seek'), dragged);
  await page.mouse.up();
  const command = await page.evaluate(() => qa.pending.find(p => p.type === 'seek'));
  assert.ok(command.value.position > 35 && command.value.position < 55);
  assert.equal(command.value.track_id, 'dQw4w9WgXcQ');
});

test('rapid volume input coalesces and a failure restores the reported value', async t => {
  const page = await app(t);
  await input(page, 'Volume', .6);
  await input(page, 'Volume', .7);
  await input(page, 'Volume', .9, true);
  assert.deepEqual(await page.evaluate(() => qa.pending.map(p => p.value)), [.6]);
  await page.evaluate(() => qa.finish());
  assert.deepEqual(await page.evaluate(() => qa.pending.map(p => p.value)), [.9]);
  await page.evaluate(() => qa.finish(true));
  assert.equal(await value(page, 'Volume'), .5);
  assert.match(await page.getByRole('status').innerText(), /Player unavailable/);
});

test('scrolling the volume slider adjusts and clamps the latest volume in a narrow window', async t => {
  const page = await app(t);
  await page.setViewportSize({ width: 640, height: 480 });
  const volume = page.getByRole('slider', { name: 'Volume', exact: true });
  await page.evaluate(() => qa.emit({ volume: .92 }));
  await volume.hover();
  await page.mouse.wheel(0, -100);
  await page.waitForFunction(() => qa.pending[0]?.value === .97);
  await page.mouse.wheel(0, -100);
  await page.waitForFunction(() => document.querySelector('.volume').value === '1');
  assert.equal(await volume.getAttribute('aria-valuetext'), '100%');
  await page.evaluate(() => qa.finish());
  assert.deepEqual(await page.evaluate(() => qa.pending.map(p => p.value)), [1]);
  await page.evaluate(() => { qa.finish(); qa.emit({ volume: 1 }); });
  await page.evaluate(() => qa.emit({ volume: .03 }));
  await page.mouse.wheel(0, 100);
  await page.waitForFunction(() => qa.pending[0]?.value === 0);
  assert.equal(await value(page, 'Volume'), 0);
  await page.evaluate(() => { qa.finish(); qa.emit({ volume: 0 }); });
  await page.getByRole('slider', { name: 'Seek', exact: true }).hover();
  await page.mouse.wheel(0, -100);
  assert.equal(await value(page, 'Seek'), 100);
  assert.equal(await page.evaluate(() => qa.commands.filter(c => c.command === 'player_command').length), 3);
});

test('search stays centered between aligned desktop controls', async t => {
  const page = await app(t);
  for (const width of [1280, 640]) {
    await page.setViewportSize({ width, height: 480 });
    const search = await page.locator('.topbar .search').boundingBox();
    const back = await page.getByRole('button', { name: 'Go back', exact: true }).boundingBox();
    const minimize = await page.getByRole('button', { name: 'Minimize window' }).boundingBox();
    const close = await page.getByRole('button', { name: 'Close window', exact: true }).boundingBox();
    assert.ok(Math.abs(search.x + search.width / 2 - width / 2) < 1);
    assert.ok(back.x + back.width <= search.x && search.x + search.width <= minimize.x);
    assert.equal(search.y + search.height / 2, back.y + back.height / 2);
    assert.equal(search.y + search.height / 2, minimize.y + minimize.height / 2);
    assert.equal(minimize.width, 40);
    assert.equal(minimize.height, 40);
    assert.equal(width - close.x - close.width, 8);
  }
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  const settings = await page.getByRole('button', { name: 'Settings', exact: true }).boundingBox();
  const transport = await page.locator('.transport').boundingBox();
  assert.ok(settings.y + settings.height <= transport.y);
  await page.getByRole('button', { name: 'Maximize or restore window' }).click();
  assert.ok(await page.evaluate(() => qa.commands.some(c => c.command === 'window_action' && c.args.action === 'maximize')));
  const mac = await app(t, { platform: 'macos' });
  assert.equal(await mac.locator('.window-controls').count(), 0);
  assert.equal(await mac.title(), 'LazyTune');
  for (const width of [1280, 640]) {
    await mac.setViewportSize({ width, height: 480 });
    const macSearch = await mac.locator('.topbar .search').boundingBox();
    const controls = await mac.locator('.topbar-navigation').boundingBox();
    assert.ok(Math.abs(macSearch.x + macSearch.width / 2 - width / 2) < 1);
    assert.ok(controls.x >= 84 && controls.x + controls.width <= macSearch.x);
    assert.equal(controls.y + controls.height / 2, macSearch.y + macSearch.height / 2);
  }
  await mac.mouse.click(610, 28);
  await mac.waitForFunction(() => qa.commands.some(c => c.command === 'window_action' && c.args.action === 'drag'));
});

test('the sidebar glyph toggles without an intermediate layout', async t => {
  const page = await app(t, { reducedMotion: 'no-preference' });
  await page.locator('.sidebar-toggle svg').waitFor();
  const sidebar = page.locator('.sidebar');
  for (const [action, width] of [['Collapse sidebar', 64], ['Expand sidebar', 194]]) {
    await page.getByRole('button', { name: action, exact: true }).click();
    const layout = await sidebar.evaluate(e => ({ width: e.getBoundingClientRect().width, animating: e.getAnimations().length }));
    assert.deepEqual(layout, { width, animating: 0 });
  }
});

test('navigation, track artwork and playback controls stay on their shared axes', async t => {
  const page = await app(t);
  for (const width of [640, 800, 801, 1024, 1280]) {
    await page.setViewportSize({width, height: 620});
    for (const action of ['Collapse sidebar', 'Expand sidebar']) {
      const axes = await page.evaluate(() => {
        const center = e => {const box = e.getBoundingClientRect(); return box.x + box.width / 2;};
        return {
          toggle: center(document.querySelector('.sidebar-toggle svg')),
          rail: [...document.querySelectorAll('.sidebar button svg, .current-track .cover')].map(center),
          play: center(document.querySelector('.play-button')),
        };
      });
      assert.ok(axes.rail.every(x => Math.abs(x - axes.toggle) < 1), JSON.stringify({width, action, axes}));
      assert.ok(Math.abs(axes.play - width / 2) < 1, JSON.stringify({width, action, axes}));
      await page.getByRole('button', {name: action, exact: true}).click();
    }
  }
});

test('track changes and cancelled drags clear pending seek previews', async t => {
  const page = await app(t);
  await input(page, 'Seek', 40, true);
  await page.evaluate(() => qa.emit({ track: { ...qa.playback.track, id: 'xsdTzjogYBM' }, position: 0 }));
  await page.evaluate(() => qa.finish());
  assert.equal(await value(page, 'Seek'), 0);
  await input(page, 'Seek', 60);
  await page.getByRole('slider', { name: 'Seek', exact: true }).dispatchEvent('pointercancel');
  assert.equal(await value(page, 'Seek'), 0);
});

test('active items use text emphasis and search has one focus and blur layer', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  await page.mouse.move(1200, 70);
  const selected = await page.locator('.sidebar .active,.queue-row.current').evaluateAll(nodes => nodes.map(e => {
    const s = getComputedStyle(e); return { background: s.backgroundColor, blur: s.backdropFilter, shadow: s.boxShadow };
  }));
  assert.equal(selected.length, 2);
  assert.deepEqual(selected[0], selected[1]);
  assert.deepEqual(selected[0], {background: 'rgba(0, 0, 0, 0)', blur: 'none', shadow: 'none'});
  assert.equal(await page.locator('.sidebar .brand').count(), 0);
  await page.getByRole('textbox', { name: 'Search music' }).focus();
  const search = await page.locator('.search').evaluate(e => {
    const outer = getComputedStyle(e), inner = getComputedStyle(e.querySelector('input'));
    return { outline: outer.outlineStyle, blur: outer.backdropFilter, innerBlur: inner.backdropFilter, innerOutline: inner.outlineStyle, background: inner.backgroundColor };
  });
  assert.deepEqual(search, { outline: 'solid', blur: 'blur(14px)', innerBlur: 'none', innerOutline: 'none', background: 'rgba(0, 0, 0, 0)' });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const appearance = page.getByRole('tab', { name: 'Appearance' });
  assert.equal(await appearance.evaluate(e => getComputedStyle(e).backgroundColor), selected[0].background);
  assert.equal(await appearance.getAttribute('aria-selected'), 'true');
  const settingsHeading = await page.getByRole('heading', {name: 'Settings', exact: true}).boundingBox();
  const firstTab = await appearance.boundingBox();
  assert.equal(firstTab.x, settingsHeading.x);
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  assert.equal(await page.locator('.account').evaluate(e => e.classList.contains('active')), true);
});

test('album colors show through an untinted header and softly shaded panels', async t => {
  const page = await app(t);
  const workspace = page.locator('.workspace');
  const plainPanel = await workspace.evaluate(e => getComputedStyle(e).backgroundColor);
  await page.evaluate(() => {
    const invoke = window.__TAURI__.core.invoke;
    window.__TAURI__.core.invoke = (command, args) => command === 'artwork_colors'
      ? Promise.resolve(['#613918', '#38285B', '#2D1818', '#E6B697'])
      : invoke(command, args);
    qa.emit({track: {...qa.playback.track, artwork: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'}});
  });
  await page.locator('.app.song-colors').waitFor();
  assert.equal(await page.locator('.topbar').evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)');
  const panel = await workspace.evaluate(e => ({ background: getComputedStyle(e).backgroundColor, radius: getComputedStyle(e).borderRadius }));
  assert.notEqual(panel.background, plainPanel);
  assert.match(panel.background, /\/ 0\.22\)/);
  assert.equal(panel.radius, '8px');
});

test('Account shows the signed-in YouTube Music name, handle and avatar', async t => {
  const page = await app(t);
  const avatar = 'https://yt3.ggpht.com/profile-test';
  await page.route(avatar, route => route.fulfill({path: path.join(__dirname, '../desktop/icons/icon.png')}));
  await page.evaluate(avatar => {
    const invoke = window.__TAURI__.core.invoke;
    window.__TAURI__.core.invoke = (command, args) => command === 'account_profile'
      ? Promise.resolve({name: 'Music Listener', handle: '@listener', avatar})
      : invoke(command, args);
    qa.emit({signed_in: true});
  }, avatar);
  await page.getByRole('button', {name: 'Account', exact: true}).click();
  await page.getByRole('heading', {name: 'Music Listener', exact: true}).waitFor();
  assert.equal(await page.locator('.account-handle').innerText(), '@listener');
  assert.equal(await page.locator('.account-avatar img').getAttribute('src'), avatar);
  await page.evaluate(() => qa.emit({signed_in: false}));
  await page.getByRole('button', {name: 'Sign in with Google', exact: true}).waitFor();
  assert.equal(await page.getByText('@listener', {exact: true}).count(), 0);
});

test('artist and playlist backgrounds follow navigation and back history', async t => {
  const page = await app(t, { artwork: true });
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await page.locator('.card-open').filter({ hasText: /^Artist$/ }).first().click();
  await page.locator('.artwork-background img.current[src="https://yt3.googleusercontent.com/artist"]').waitFor();
  await page.locator('.card-open').filter({ hasText: /^Playlist$/ }).click();
  await page.locator('.artwork-background img.current[src="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"]').waitFor();
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.locator('.artwork-background img.current[src="https://yt3.googleusercontent.com/artist"]').waitFor();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  assert.equal(await page.locator('.artwork-background img').count(), 0);
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  assert.equal(await page.locator('.artwork-background img').count(), 0);
});

test('album backgrounds follow the song across pages and respect page artwork and wallpaper', async t => {
  const wallpaper = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';
  const theme = JSON.parse(await fs.readFile(path.join(__dirname, '../themes/monochrome.lazytune-theme'), 'utf8'));
  theme.wallpaper = { format: 'png', data: wallpaper };
  const page = await app(t, { settings: { theme }, artwork: true });
  const background = page.locator('.artwork-background img.current');
  const expectArtwork = src => page.locator(`.artwork-background img.current[src="${src}"]`).waitFor();
  const art = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg';
  const nextArt = 'https://i.ytimg.com/vi/xsdTzjogYBM/mqdefault.jpg';
  await page.evaluate(artwork => qa.emit({ track: { ...qa.playback.track, artwork } }), art);
  for (const name of ['Discover', 'Library', 'Liked Music', 'Account', 'Settings']) {
    await page.getByRole('button', { name, exact: true }).click();
    assert.equal(await background.getAttribute('src'), art, name);
  }
  const search = page.getByRole('textbox', { name: 'Search music' });
  await search.fill('Music');
  await search.press('Enter');
  assert.equal(await background.getAttribute('src'), art);
  await page.evaluate(artwork => qa.emit({ track: { ...qa.playback.track, artwork } }), nextArt);
  await expectArtwork(nextArt);
  await page.locator('.card-open').filter({ hasText: /^Artist$/ }).click();
  await expectArtwork('https://yt3.googleusercontent.com/artist');
  await page.locator('.card-open').getByText('Album', { exact: true }).click();
  await expectArtwork(nextArt);
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  await expectArtwork(`data:image/png;base64,${wallpaper}`);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('checkbox', { name: /^Use album artwork as background/ }).uncheck();
  await background.waitFor({ state: 'detached' });
});

test('song artwork keeps the current cover until the next image loads, then crossfades', async t => {
  const page = await app(t, { artwork: true, reducedMotion: 'no-preference' });
  const background = page.locator('.artwork-background');
  const first = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg';
  const next = 'https://i.ytimg.com/vi/xsdTzjogYBM/mqdefault.jpg';
  const failed = 'https://i.ytimg.com/vi/ZrOKjDZ0tkA/mqdefault.jpg';
  const sendTrack = (id, artwork, duration = 180) => page.evaluate(
    track => qa.emit({ track: { ...qa.playback.track, ...track }, duration: track.duration }), { id, artwork, duration });
  const current = src => background.locator(`img.current[src="${src}"]`);
  await sendTrack('dQw4w9WgXcQ', first);
  await current(first).waitFor();
  await sendTrack('xsdTzjogYBM', '', 0);
  assert.equal(await current(first).count(), 1, 'keep the cover while the next track hydrates');

  let releaseImage;
  const pending = new Promise(resolve => { releaseImage = resolve; });
  await page.route(next, async route => {
    await pending;
    await route.fulfill({ path: path.join(__dirname, '../desktop/icons/icon.png') });
  });
  try {
    await sendTrack('xsdTzjogYBM', next);
    const incoming = background.locator(`img[src="${next}"]`);
    assert.equal(await incoming.evaluate(img => getComputedStyle(img).opacity), '0');
    assert.equal(await current(first).count(), 1);
  } finally {
    releaseImage();
  }
  await current(next).waitFor();
  assert.match(await current(next).evaluate(img => getComputedStyle(img).animationName), /artwork-fade-in/);
  const outgoing = background.locator(`img.loaded[src="${first}"]`);
  assert.equal(await outgoing.count(), 1);
  await outgoing.waitFor({ state: 'detached' });

  await page.route(failed, route => route.abort());
  await sendTrack('ZrOKjDZ0tkA', failed);
  await background.locator(`img[src="${failed}"]`).waitFor({ state: 'detached' });
  assert.equal(await current(next).count(), 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await sendTrack('dQw4w9WgXcQ', first);
  assert.equal(await current(first).evaluate(img => getComputedStyle(img).animationName), 'none');
});

test('the playback bar and Now Playing switch the title and artwork together', async t => {
  const page = await app(t, { artwork: true });
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  const now = page.locator('.now-artwork');
  const bar = page.locator('.current-track');
  const cover = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/first.jpg';
  const next = 'https://i.ytimg.com/vi/xsdTzjogYBM/next.jpg';
  const change = (id, title, artwork) => page.evaluate(track => {
    qa.emit({ track: { ...qa.playback.track, ...track } });
  }, { id, title, artwork });
  await change('dQw4w9WgXcQ', 'First song', cover);
  await now.locator(`img[src="${cover}"]`).waitFor();
  let requested, ready;
  const request = new Promise(resolve => { requested = resolve; });
  const pending = new Promise(resolve => { ready = resolve; });
  await page.route(next, async route => {
    requested();
    await pending;
    await route.fulfill({ path: path.join(__dirname, '../desktop/icons/icon.png') });
  });
  try {
    await change('xsdTzjogYBM', 'Next song', next);
    await request;
    assert.equal(await now.locator('h2').textContent(), 'First song');
    assert.equal(await bar.locator('strong').textContent(), 'First song');
    assert.equal(await now.locator('img').getAttribute('src'), cover);
    assert.equal(await bar.locator('img').getAttribute('src'), cover);
  } finally {
    ready();
  }
  await now.getByRole('heading', { name: 'Next song' }).waitFor();
  assert.equal(await bar.locator('strong').textContent(), 'Next song');
  assert.equal(await now.locator('img').getAttribute('src'), next);
  assert.equal(await bar.locator('img').getAttribute('src'), next);
});

test('video uses one highlighted toggle, including in a narrow window', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Video', exact: true }).count(), 0);
  const toggle = page.getByRole('button', { name: 'Toggle video', exact: true });
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.equal(await toggle.locator('svg').evaluate(e => getComputedStyle(e).fill), 'rgb(221, 221, 221)');
  assert.equal(await page.locator('.embedded-page .page-heading').count(), 0);
  assert.equal(await page.locator('#player-surface').count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Now Playing', exact: true }).getAttribute('aria-current'), 'page');
  await page.setViewportSize({ width: 740, height: 680 });
  assert.equal(await toggle.isVisible(), true);
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.getByRole('heading', { name: 'Now Playing', exact: true }).count(), 1);
  assert.equal(await page.locator('#player-surface').count(), 0);
  assert.equal(await page.evaluate(() => qa.pending.length), 0, 'switching views must not restart playback');
});

test('add to queue stays transparent and still queues the track', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  const add = page.getByRole('button', { name: 'Add to queue', exact: true }).first();
  assert.equal(await add.evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)');
  await add.click();
  assert.deepEqual(await page.evaluate(() => qa.pending.map(p => ({ type: p.type, value: p.value }))), [{ type: 'enqueue', value: 'dQw4w9WgXcQ' }]);
  assert.equal(await page.getByRole('heading', { name: 'Discover', exact: true }).count(), 1);
});

test('the fullscreen control follows volume and its Appearance preference is saved', async t => {
  const page = await app(t);
  const enter = page.getByRole('button', { name: 'Enter fullscreen' });
  for (const width of [1280, 640]) {
    await page.setViewportSize({ width, height: 680 });
    const volume = await page.getByRole('slider', { name: 'Volume' }).boundingBox();
    const fullscreen = await enter.boundingBox();
    assert.ok(fullscreen && volume.x + volume.width <= fullscreen.x);
  }
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Application' }).click();
  const setting = page.getByRole('checkbox', { name: /^Show fullscreen button/ });
  assert.equal(await setting.count(), 0);
  await page.getByRole('tab', { name: 'Appearance' }).click();
  assert.ok(await setting.isChecked(), 'older settings default to showing the control');
  await setting.uncheck();
  await enter.waitFor({ state: 'detached' });
  await page.waitForFunction(() => qa.savedSettings?.showFullscreenButton === false);
  const saved = await app(t, { settings: { show_fullscreen_button: false } });
  assert.equal(await saved.getByRole('button', { name: 'Enter fullscreen' }).count(), 0);
  await saved.getByRole('button', { name: 'Settings', exact: true }).click();
  assert.equal(await saved.getByRole('checkbox', { name: /^Show fullscreen button/ }).isChecked(), false);
  await setting.check();
  await enter.waitFor({ state: 'visible' });
  await page.waitForFunction(() => qa.savedSettings?.showFullscreenButton === true);
});

test('fullscreen keeps playback, updates lyrics, and restores the embedded video view', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Toggle video' }).click();
  await page.waitForFunction(() => qa.commands.some(c => c.command === 'show_player' && c.args.mode === 'video'));
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  const stage = page.getByRole('region', { name: 'Fullscreen Now Playing' });
  await stage.getByRole('heading', { name: 'Track', exact: true }).waitFor();
  await stage.locator('#lyric-20.active').waitFor();
  const received = await page.evaluate(() => {
    const enter = qa.commands.findIndex(c => c.args.action === 'enter_fullscreen');
    return { enter, park: qa.commands.findLastIndex((c, i) => i < enter && c.command === 'show_player' && c.args.mode === 'audio') };
  });
  assert.ok(received.park >= 0 && received.park < received.enter);
  assert.equal(await page.locator('#player-surface').count(), 0);
  assert.equal(await page.getByRole('textbox', { name: 'Search music' }).isVisible(), false);
  assert.equal(await stage.getByRole('button', { name: 'Refresh', exact: true }).count(), 0);
  assert.equal(await stage.getByRole('heading', { name: 'Lyrics', exact: true }).count(), 0);
  const lyricCalls = await page.evaluate(() => qa.commands.filter(c => c.command === 'lyrics').length);
  await page.evaluate(() => qa.emit({ track: {...qa.playback.track, id: 'xsdTzjogYBM', title: 'Next track'}, position: 5 }));
  await stage.getByRole('heading', { name: 'Next track', exact: true }).waitFor();
  await stage.locator('#lyric-1.active').waitFor();
  assert.equal(await page.evaluate(() => qa.commands.filter(c => c.command === 'lyrics').length), lyricCalls + 1);
  for (const width of [1280, 640]) {
    await page.setViewportSize({ width, height: 720 });
    const art = await stage.locator('.fullscreen-track>.cover').boundingBox();
    const lyrics = await stage.getByRole('region', { name: 'Lyrics' }).boundingBox();
    assert.ok(width > 760 ? lyrics.x >= art.x + art.width : lyrics.y >= art.y + art.height);
    if (width > 760) assert.ok(Math.abs(lyrics.y - art.y) < 2);
  }
  await page.keyboard.press('Escape');
  await stage.waitFor({ state: 'detached' });
  await page.locator('#player-surface').waitFor();
  await page.waitForFunction(() => {
    const exit = qa.commands.findIndex(c => c.args.action === 'exit_fullscreen');
    return exit >= 0 && qa.commands.some((c, i) => i > exit && c.command === 'show_player' && c.args.mode === 'video');
  });
  assert.equal(await page.evaluate(() => qa.pending.length), 0);
});

test('fullscreen waits for the lyric result and glides the artwork to center for untimed lyrics', async t => {
  const page = await app(t, { reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  await page.locator('#lyric-20.active').waitFor();
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  const stage = page.getByRole('region', { name: 'Fullscreen Now Playing' });
  await stage.locator('#lyric-20.active').waitFor();
  const track = stage.locator('.fullscreen-track');
  const initial = await track.boundingBox();
  await page.evaluate(() => {
    const invoke = __TAURI__.core.invoke;
    __TAURI__.core.invoke = (command, args) => command === 'lyrics'
      ? new Promise(resolve => { qa.finishLyrics = resolve; }) : invoke(command, args);
    qa.emit({ track: { ...qa.playback.track, id: 'xsdTzjogYBM', title: 'Untimed track' } });
  });
  await page.waitForFunction(() => !!qa.finishLyrics);
  assert.equal(await stage.getByRole('region', { name: 'Lyrics' }).count(), 0);
  assert.equal((await track.boundingBox()).x, initial.x);

  await track.evaluate(el => {
    el.addEventListener('transitionrun', () => {
      qa.glide = el.getAnimations().find(animation => animation.transitionProperty === 'translate');
      qa.glide.pause();
      qa.glide.currentTime = 110;
    }, { once: true });
    qa.finishLyrics({ lines: [], plain: 'First verse without timestamps', source: 'Test' });
  });
  await page.waitForFunction(() => !!qa.glide);
  assert.equal(await page.evaluate(() => qa.glide.effect.getTiming().duration), 220);
  const middle = await track.boundingBox();
  await page.evaluate(() => qa.glide.finish());
  const centered = await track.boundingBox();
  assert.ok(initial.x < middle.x && middle.x < centered.x);
  assert.ok(Math.abs(centered.x + centered.width / 2 - 640) < 2);
  assert.equal(await stage.getByRole('region', { name: 'Lyrics' }).count(), 0);
  await page.keyboard.press('Escape');
  await page.getByRole('region', { name: 'Lyrics' }).getByText('First verse without timestamps').waitFor();
});

test('a compact fullscreen stays centered for missing lyrics and discards stale timed lyrics', async t => {
  const page = await app(t);
  await page.setViewportSize({ width: 640, height: 720 });
  await page.evaluate(() => {
    qa.lyricRequests = {};
    const invoke = __TAURI__.core.invoke;
    __TAURI__.core.invoke = (command, args) => command === 'lyrics'
      ? new Promise(resolve => { qa.lyricRequests[qa.playback.track.id] = resolve; })
      : invoke(command, args);
  });
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  const stage = page.getByRole('region', { name: 'Fullscreen Now Playing' });
  const track = stage.locator('.fullscreen-track');
  const request = id => page.waitForFunction(id => !!qa.lyricRequests[id], id);
  await request('dQw4w9WgXcQ');
  const pending = await track.boundingBox();
  assert.ok(Math.abs(pending.x + pending.width / 2 - 320) < 2);
  assert.ok(pending.y > 150);
  await page.evaluate(() => {
    qa.lyricRequests.dQw4w9WgXcQ({ lines: [{time: 0, text: 'Synced first track'}], plain: '', source: 'Test' });
  });
  await stage.getByRole('button', { name: 'Synced first track' }).waitFor();
  const paired = await track.boundingBox();
  assert.ok(paired.y < pending.y);
  assert.equal(await stage.evaluate(el => getComputedStyle(el).transitionDuration), '0s');

  for (const id of ['xsdTzjogYBM', 'aqz-KE-bpKQ']) {
    await page.evaluate(id => qa.emit({ track: { ...qa.playback.track, id } }), id);
    await request(id);
    assert.equal((await track.boundingBox()).y, paired.y);
  }
  await page.evaluate(() => {
    qa.lyricRequests['aqz-KE-bpKQ']({ lines: [], plain: '', source: 'No lyrics found for this track' });
    qa.lyricRequests.xsdTzjogYBM({ lines: [{time: 0, text: 'Stale lyrics'}], plain: '', source: 'Test' });
  });
  await stage.locator('.fullscreen-track').evaluate(el => new Promise(resolve => requestAnimationFrame(() => resolve(el.offsetTop))));
  assert.deepEqual(await track.boundingBox(), pending);
  assert.equal(await stage.getByRole('region', { name: 'Lyrics' }).count(), 0);
  assert.equal(await stage.getByText('No lyrics found for this track').count(), 0);
});

test('fullscreen controls hide while idle, reveal on input and respond to native exit', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  const footer = page.getByRole('contentinfo', { name: 'Playback controls' });
  await page.getByRole('region', { name: 'Fullscreen Now Playing' }).waitFor();
  const time = new Date('2026-12-11T00:00:00Z');
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(+time + 1000));
  await page.mouse.move(510, 100);
  const opacity = () => footer.evaluate(el => getComputedStyle(el).opacity);
  assert.equal(await opacity(), '1');
  await page.clock.runFor(2400);
  assert.equal(await opacity(), '1');
  await page.clock.runFor(150);
  assert.equal(await opacity(), '0');
  await page.mouse.move(600, 140);
  assert.equal(await opacity(), '1');
  await page.clock.runFor(2600);
  assert.equal(await opacity(), '0');
  await page.keyboard.press('Tab');
  assert.equal(await opacity(), '1');
  await page.evaluate(() => { qa.fullscreen(true); qa.fullscreen(false); });
  await page.getByRole('region', { name: 'Fullscreen Now Playing' }).waitFor({state: 'detached'});
  await page.clock.runFor(40);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'fullscreen-trigger');
});

test('player fullscreen failures keep the current screen and windowed controls', async t => {
  const page = await app(t);
  await page.evaluate(() => {
    const invoke = __TAURI__.core.invoke;
    __TAURI__.core.invoke = (command, args) => command === 'window_action' && args.action === 'enter_fullscreen'
      ? Promise.reject('Fullscreen is unavailable')
      : invoke(command, args);
  });
  const enter = page.getByRole('button', { name: 'Enter fullscreen' });
  await enter.click();
  await page.getByRole('status').getByText('Fullscreen is unavailable').waitFor();
  assert.equal(await page.getByRole('region', { name: 'Fullscreen Now Playing' }).count(), 0);
  assert.ok(await enter.isEnabled());
});

test('reopening the lyric view retries a failed request without a refresh control', async t => {
  const page = await app(t);
  await page.evaluate(() => {
    const invoke = __TAURI__.core.invoke;
    let failed = false;
    __TAURI__.core.invoke = (command, args) => {
      if (command === 'lyrics' && !failed) {
        failed = true;
        return Promise.reject('Could not load lyrics');
      }
      return invoke(command, args);
    };
  });
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  const stage = page.getByRole('region', { name: 'Fullscreen Now Playing' });
  await stage.locator('.fullscreen-track').waitFor();
  assert.equal(await stage.getByText('Could not load lyrics').count(), 0);
  assert.equal(await stage.getByRole('region', { name: 'Lyrics' }).count(), 0);
  await page.keyboard.press('Escape');
  await stage.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  await stage.locator('#lyric-20.active').waitFor();
  assert.equal(await stage.getByRole('button', { name: 'Refresh', exact: true }).count(), 0);
});

test('the cover and lyrics stay close together without overlap from long queue titles', async t => {
  const page = await app(t);
  await page.evaluate(() => qa.emit({ queue: [{ ...qa.playback.track, title: 'it was the middle of October and we were young again' }] }));
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  for (const viewport of [{ width: 1280, height: 820 }, { width: 1129, height: 622 }, { width: 1024, height: 620 }]) {
    await page.setViewportSize(viewport);
    const geometry = await page.evaluate(() => {
      const artwork = document.querySelector('.now-artwork>.cover').getBoundingClientRect();
      const lyrics = document.querySelector('.lyrics').getBoundingClientRect();
      return { gap: lyrics.left - artwork.right, cover: artwork.width };
    });
    assert.ok(geometry.gap >= 24 && geometry.gap <= 40, JSON.stringify({ viewport, ...geometry }));
    assert.ok(geometry.cover >= 260, JSON.stringify({ viewport, ...geometry }));
  }
});

test('lyrics match the cover and metadata height as the window and title change', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  assert.equal(await page.getByRole('heading', { name: 'Lyrics', exact: true }).count(), 0);
  await page.getByRole('region', { name: 'Lyrics' }).waitFor();
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 820 });
    await page.evaluate(() => qa.emit({ track: { ...qa.playback.track, title: 'A longer song title that wraps onto another line in a narrow player' } }));
    const sizes = await page.evaluate(() => {
      const art = document.querySelector('.now-artwork').getBoundingClientRect();
      const lines = document.querySelector('.lyric-lines');
      const lyrics = lines.getBoundingClientRect();
      return { art: art.height, lyrics: lyrics.height, topDifference: Math.abs(art.top - lyrics.top), scrollable: lines.scrollHeight > lines.clientHeight };
    });
    assert.ok(Math.abs(sizes.art - sizes.lyrics) < 2, JSON.stringify(sizes));
    assert.ok(sizes.topDifference < 2);
    assert.equal(sizes.scrollable, true);
  }
});

test('lyrics emphasize the active line immediately and let the type settle gradually', async t => {
  const page = await app(t, { reducedMotion: 'no-preference' });
  await page.evaluate(() => qa.emit({ position: 0 }));
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  await page.locator('#lyric-0.active').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Refresh', exact: true }).count(), 0);
  assert.equal(await page.locator('.lyric-source').count(), 0);
  const gap = await page.evaluate(() => document.querySelector('#lyric-0').getBoundingClientRect().top - document.querySelector('.lyric-lines').getBoundingClientRect().top);
  assert.ok(gap >= 0 && gap <= 16, `lyrics top gap was ${gap}px`);
  await page.evaluate(() => qa.emit({ position: 79.99 }));
  const line = page.locator('#lyric-16');
  assert.equal(await line.getAttribute('aria-current'), 'false');
  await page.evaluate(() => qa.emit({ position: 80 }));
  assert.equal(await line.getAttribute('aria-current'), 'true');
  const emphasis = await line.locator('span').evaluate(span => {
    const motion = span.getAnimations().find(animation => animation.transitionProperty === 'transform');
    motion.currentTime = 0;
    const style = getComputedStyle(span);
    const opacity = style.opacity;
    const visibleInk = style.color === getComputedStyle(span.parentElement).color;
    const scale = () => new DOMMatrixReadOnly(getComputedStyle(span).transform).a;
    const start = scale();
    motion.currentTime = 160;
    const middle = scale();
    for (const animation of span.getAnimations()) animation.finish();
    return { opacity, visibleInk, duration: motion.effect.getTiming().duration, start, middle,
      end: scale(), stroke: parseFloat(style.webkitTextStrokeWidth) };
  });
  assert.equal(emphasis.opacity, '1');
  assert.equal(emphasis.visibleInk, true);
  assert.ok(emphasis.duration >= 500);
  assert.ok(emphasis.start < emphasis.middle && emphasis.middle < emphasis.end && emphasis.end > 1);
  assert.ok(emphasis.stroke > 0 && emphasis.stroke <= .23, 'weight is added gently without changing the line layout');
});

test('lyric follow glides across consecutive timestamps and gives way to manual scrolling', async t => {
  const page = await app(t, { reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  await page.locator('#lyric-20.active').waitFor();
  const time = new Date('2026-12-11T00:00:00Z');
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(+time + 1000));
  const emit = async position => {
    await page.evaluate(position => qa.emit({ position }), position);
    await page.locator(`#lyric-${Math.floor(position / 5)}.active`).waitFor({ state: 'attached' });
  };
  const scroll = () => page.locator('.lyric-lines').evaluate(list => {
    const line = list.querySelector('.active');
    return { position: list.scrollTop, target: line.offsetTop + (line.offsetHeight - list.clientHeight) / 2 };
  });
  await emit(80);
  await page.clock.runFor(64);
  const start = await scroll();
  assert.ok(Math.abs(start.position - start.target) <= 1, `a seek to a distant line centers immediately (${JSON.stringify(start)})`);

  await emit(85);
  await page.clock.runFor(180);
  const midway = await scroll();
  assert.ok(midway.position > start.position + 4 && midway.position < midway.target - 4, 'the scroll is still gliding at 180 ms');

  await emit(90);
  await page.clock.runFor(48);
  const retargeted = await scroll();
  assert.ok(retargeted.position > midway.position && retargeted.position - midway.position < 24, 'momentum continues into the next line');
  await page.clock.runFor(790);
  const settled = await scroll();
  assert.ok(Math.abs(settled.position - settled.target) <= 1, 'the latest line settles at center');

  await emit(95);
  await page.clock.runFor(120);
  await page.locator('.lyric-lines').evaluate(list => {
    list.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -3000 }));
    list.scrollTop = 0;
  });
  await page.clock.runFor(850);
  await emit(96);
  assert.equal((await scroll()).position, 0, 'manual scrolling cancels the current glide');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await emit(100);
  await page.clock.runFor(64);
  const reduced = await scroll();
  assert.ok(Math.abs(reduced.position - reduced.target) <= 1);
  const active = page.locator('#lyric-20');
  assert.equal(await active.locator('span').evaluate(e => getComputedStyle(e).transform), 'none');
  await page.clock.resume();
  await active.click();
  assert.deepEqual(await page.evaluate(() => qa.pending[0].value), { position: 100, track_id: 'dQw4w9WgXcQ' });
  await page.evaluate(() => qa.finish());
});

test('untimed lyrics preserve verses and stay readable in a compact window', async t => {
  const page = await app(t);
  const plain = ['First line', 'Second line', '', 'Next verse', ...Array.from({length: 30}, (_, i) => `Line ${i + 5}`)].join('\n');
  await page.evaluate(plain => {
    const invoke = window.__TAURI__.core.invoke;
    window.__TAURI__.core.invoke = (command, args) => command === 'lyrics'
      ? Promise.resolve({lines: [], plain, source: 'LRCLIB'}) : invoke(command, args);
  }, plain);
  await page.setViewportSize({width: 640, height: 480});
  await page.getByRole('button', {name: 'Now Playing', exact: true}).click();
  const lyrics = page.locator('.plain-lyrics');
  assert.equal(await lyrics.textContent(), plain);
  const layout = await lyrics.evaluate(e => {
    const style = getComputedStyle(e);
    const list = e.parentElement;
    return {font: parseFloat(style.fontSize), line: parseFloat(style.lineHeight), whiteSpace: style.whiteSpace, scrollable: list.scrollHeight > list.clientHeight};
  });
  assert.ok(layout.font >= 17 && layout.line >= 28, JSON.stringify(layout));
  assert.equal(layout.whiteSpace, 'pre-wrap');
  assert.ok(layout.scrollable);
  assert.equal(await page.locator('.lyric-lines button').count(), 0);
  assert.equal(await page.locator('.lyrics').getByText('LRCLIB', { exact: true }).count(), 0);
});

test('mute switches the speaker glyph and unmutes using the same button', async t => {
  const page = await app(t);
  const unmuted = page.getByRole('button', { name: 'Mute', exact: true });
  const waves = await unmuted.locator('path').last().getAttribute('d');
  await unmuted.click();
  assert.equal(await page.evaluate(() => qa.pending[0].type), 'mute');
  await page.evaluate(() => { qa.emit({ muted: true }); qa.finish(); });
  const mute = page.getByRole('button', { name: 'Unmute', exact: true });
  assert.equal(await mute.getAttribute('aria-pressed'), 'true');
  assert.notEqual(await mute.locator('path').last().getAttribute('d'), waves);
  await mute.click();
  await page.evaluate(() => { qa.emit({ muted: false }); qa.finish(); });
  assert.equal(await unmuted.getAttribute('aria-pressed'), 'false');
  assert.equal(await unmuted.locator('path').last().getAttribute('d'), waves);
});

test('like, mute, video and fullscreen share standard hover, focus and press styles', async t => {
  const page = await app(t, { reducedMotion: 'no-preference' });
  const style = button => button.evaluate(el => {
    getComputedStyle(el).backgroundColor;
    for (const animation of el.getAnimations()) animation.finish();
    const { backgroundColor, color, outlineWidth, outlineStyle } = getComputedStyle(el);
    const { transform, translate, scale } = getComputedStyle(el.querySelector('svg'));
    return { backgroundColor, color, outlineWidth, outlineStyle, transform, translate, scale };
  });
  const standard = page.getByRole('button', { name: 'Previous track' });
  await standard.hover();
  const hover = await style(standard);
  assert.notEqual(hover.backgroundColor, 'rgba(0, 0, 0, 0)');
  for (const name of ['Toggle video', 'Mute', 'Enter fullscreen', 'Like or unlike track']) {
    const button = page.getByRole('button', { name, exact: true });
    await button.hover();
    assert.deepEqual(await style(button), hover);
    await page.mouse.down();
    assert.deepEqual(await style(button), hover);
    await page.mouse.move(600, 150);
    await page.mouse.up();
  }
  await page.keyboard.press('Tab');
  await standard.focus();
  const focus = await style(standard);
  assert.equal(focus.outlineStyle, 'solid');
  for (const name of ['Toggle video', 'Mute', 'Enter fullscreen', 'Like or unlike track']) {
    const button = page.getByRole('button', { name, exact: true });
    await button.focus();
    assert.deepEqual(await style(button), focus);
  }
  const like = page.getByRole('button', { name: 'Like or unlike track' });
  await like.click();
  assert.equal(await like.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(await page.evaluate(() => qa.pending.map(({type, value}) => ({type, value}))), [{type:'like', value:true}]);
  await page.evaluate(() => { qa.finish(); qa.emit({ liked: true }); });
  assert.equal(await like.getAttribute('aria-pressed'), 'true');
  assert.equal(await like.locator('svg').evaluate(e => getComputedStyle(e).fill), 'rgb(221, 221, 221)');
});

test('glassy playback bar defaults on and its appearance setting saves automatically', async t => {
  const page = await app(t);
  assert.match(await page.locator('.transport').evaluate(e => getComputedStyle(e).backdropFilter), /blur\(22px\)/);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const glass = page.getByRole('checkbox', { name: /Glassy playback bar/ });
  assert.equal(await glass.isChecked(), true);
  assert.equal(await page.getByRole('checkbox', { name: /^Colors from artwork/ }).isChecked(), true);
  assert.equal(await page.getByRole('checkbox', { name: /^Use album artwork as background/ }).isChecked(), true);
  await glass.uncheck();
  await page.waitForFunction(() => !document.querySelector('.app').classList.contains('glassy-player'));
  assert.equal(await page.evaluate(() => qa.appliedTheme.glassy_player), false);
  assert.equal(await page.locator('.transport').evaluate(e => getComputedStyle(e).backdropFilter), 'none');
  await glass.check();
  await page.waitForFunction(() => document.querySelector('.app').classList.contains('glassy-player'));
  assert.equal(await page.evaluate(() => qa.appliedTheme.glassy_player), true);
});

test('playlist and album play overlays start playback without opening the collection', async t => {
  const page = await app(t);
  await page.setViewportSize({width: 800, height: 600});
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await page.getByRole('button', { name: 'Play album', exact: true }).first().waitFor();
  const playInsets = await page.locator('.music-card:has(.card-play)').evaluateAll(cards => cards.map(card => {
    const cover = card.querySelector('.cover').getBoundingClientRect();
    const play = card.querySelector('.card-play').getBoundingClientRect();
    return [Math.round(cover.right - play.right), Math.round(cover.bottom - play.bottom)];
  }));
  assert.ok(playInsets.length >= 2);
  assert.ok(playInsets.every(([right, bottom]) => right === 10 && bottom === 10), JSON.stringify(playInsets));
  await page.getByRole('button', { name: 'Play playlist', exact: true }).first().click();
  await page.getByRole('button', { name: 'Play album', exact: true }).first().click();
  assert.deepEqual(await page.evaluate(() => qa.pending.map(p => ({ type: p.type, value: p.value }))), [{ type: 'play_collection', value: 'VLplaylist' }, { type: 'play_collection', value: 'MPREalbum' }]);
  assert.equal(await page.getByRole('heading', { name: 'Discover', exact: true }).count(), 1);
});

test('a failed cover becomes a placeholder instead of a broken image', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  const card = page.locator('.card-open').filter({ hasText: /^Artist$/ }).first();
  await card.locator('.cover.fallback').waitFor();
  assert.equal(await card.locator('img').count(), 0);
});

test('album tracks without covers use the album artwork, while artist tracks do not', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  const albumArt = 'https://yt3.googleusercontent.com/album-test';
  await page.route(albumArt, route => route.fulfill({ contentType: 'image/png', path: path.join(__dirname, '../desktop/icons/icon.png') }));
  await page.evaluate(albumArt => {
    const invoke = window.__TAURI__.core.invoke;
    window.__TAURI__.core.invoke = async (command, args) => {
      if (command === 'catalog' && args.query.type === 'browse') return { artwork: albumArt, shelves: [{ title: 'Songs', items: [{ id: 'dQw4w9WgXcQ', title: 'Album track', subtitle: 'Artist', artwork: '', playable: true }] }], continuation: null, subscription: null };
      return invoke(command, args);
    };
  }, albumArt);
  await page.locator('.card-open').filter({ hasText: /^AlbumArtist$/ }).first().click();
  const albumTrack = page.locator('.card-open').filter({ hasText: /^Album trackArtist$/ });
  assert.equal(await albumTrack.locator('img').getAttribute('src'), albumArt);
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.locator('.card-open').filter({ hasText: /^Artist$/ }).first().click();
  await page.locator('.card-open').filter({ hasText: /^Album trackArtist$/ }).locator('.cover.fallback').waitFor();
});

test('automatic music videos default off and the application setting saves', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Application', exact: true }).click();
  const automatic = page.getByRole('checkbox', { name: /Automatically select music videos/ });
  assert.equal(await automatic.isChecked(), false);
  await automatic.check();
  await page.waitForFunction(() => qa.savedSettings?.autoVideo === true);
  await automatic.uncheck();
  await page.waitForFunction(() => qa.savedSettings?.autoVideo === false);
});

test('the YouTube Music language saves independently and restores the chosen value', async t => {
  const select = async page => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('tab', { name: 'Application', exact: true }).click();
    return page.getByRole('combobox', { name: 'YouTube Music language' });
  };
  const page = await app(t);
  const language = await select(page);
  assert.equal(await language.inputValue(), '');
  await language.selectOption({ label: 'English' });
  await page.waitForFunction(() => qa.savedSettings?.youtubeLanguage === 'en');
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await page.waitForFunction(() => qa.commands.some(c => c.command === 'catalog' && c.args.query.type === 'home' && c.args.youtubeLanguage === 'en'));
  const restarted = await app(t, { settings: { youtube_language: 'en' } });
  const saved = await select(restarted);
  assert.equal(await saved.inputValue(), 'en');
  await saved.selectOption({ label: 'YouTube Music default' });
  await restarted.waitForFunction(() => qa.savedSettings?.youtubeLanguage === '');
  assert.equal(await restarted.evaluate(() => qa.commands.some(c => c.command === 'logout')), false);
});

test('dropdowns are readable and only content or inputs allow text selection', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const option = page.locator('select option').first();
  assert.deepEqual(await option.evaluate(e => ({ background: getComputedStyle(e).backgroundColor, color: getComputedStyle(e).color })), { background: 'rgb(34, 34, 34)', color: 'rgb(221, 221, 221)' });
  assert.equal(await page.getByRole('button', { name: 'Discover', exact: true }).evaluate(e => getComputedStyle(e).userSelect), 'none');
  assert.equal(await page.getByRole('textbox', { name: 'Search music' }).evaluate(e => getComputedStyle(e).userSelect), 'text');
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  const card = page.locator('.card-open').filter({ hasText: /^Artist$/ }).first();
  assert.equal(await card.locator('strong').evaluate(e => getComputedStyle(e).userSelect), 'text');
  await card.evaluate(e => { const range=document.createRange();range.selectNodeContents(e.querySelector('strong'));const selection=getSelection();selection.removeAllRanges();selection.addRange(range);e.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})); });
  assert.equal(await page.getByRole('heading', { name: 'Discover', exact: true }).count(), 1, 'selecting a card title should not open it');
  await page.locator('.card-open').filter({ hasText: /^AlbumArtist$/ }).first().click();
  await page.getByRole('heading', { name: 'Album', exact: true }).waitFor();
});

test('the current artist opens their page from Now Playing and the bottom bar', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  await page.locator('.now-artwork .artist-link').click();
  await page.getByRole('heading', { name: 'Artist', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  await page.locator('.current-track .artist-link').click();
  await page.getByRole('heading', { name: 'Artist', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => qa.pending.length), 0, 'opening an artist should not change playback');
});

test('the seek slider is unavailable while the next song loads', async t => {
  const page = await app(t);
  await page.evaluate(() => qa.emit({ track: { ...qa.playback.track, id: 'xsdTzjogYBM' }, seekable: false, position: 0, duration: 0 }));
  assert.equal(await page.getByRole('slider', { name: 'Seek', exact: true }).isDisabled(), true);
  assert.equal(await value(page, 'Seek'), 0);
  await page.evaluate(() => qa.emit({ seekable: true, position: 0, duration: 200 }));
  assert.equal(await page.getByRole('slider', { name: 'Seek', exact: true }).isEnabled(), true);
  await input(page, 'Seek', 30, true);
  assert.deepEqual(await page.evaluate(() => qa.pending[0].value), { position: 30, track_id: 'xsdTzjogYBM' });
});

test('artists can be followed and a failed unfollow preserves the state', async t => {
  const page = await app(t);
  await page.evaluate(() => qa.emit({ signed_in: true }));
  await page.locator('.current-track .artist-link').click();
  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => qa.pending[0].value), { channel_id: 'UCofficial', follow: true });
  await page.evaluate(() => qa.finish());
  await page.getByRole('button', { name: 'Following', exact: true }).click();
  await page.evaluate(() => qa.finish(true));
  assert.equal(await page.getByRole('button', { name: 'Following', exact: true }).count(), 1);
});

test('artist Play uses the ordered top-songs playlist without requiring sign-in', async t => {
  const page = await app(t);
  await page.locator('.current-track .artist-link').click();
  const actions = page.locator('.artist-actions');
  const follow = actions.getByRole('button', { name: 'Follow', exact: true });
  const play = actions.getByRole('button', { name: 'Play top songs', exact: true });
  await follow.waitFor();
  const followBounds = await follow.boundingBox();
  const playBounds = await play.boundingBox();
  assert.equal(playBounds.height, followBounds.height);
  assert.equal(playBounds.y, followBounds.y);
  const icon = await play.locator('svg').boundingBox();
  const label = await play.locator('span').boundingBox();
  const contentCenter = (icon.x + label.x + label.width) / 2;
  assert.ok(Math.abs(contentCenter - playBounds.x - playBounds.width / 2) < 1);
  assert.ok(Math.abs(icon.y + icon.height / 2 - label.y - label.height / 2) < 1);
  await play.click();
  assert.deepEqual(await page.evaluate(() => qa.pending.map(({type, value}) => ({type, value}))), [
    { type: 'play_collection', value: 'VLPLtopSongs' },
  ]);
  await page.evaluate(() => qa.finish());
});

test('an old artist follow button is hidden while another artist loads', async t => {
  const page = await app(t);
  await page.locator('.current-track .artist-link').click();
  await page.getByRole('button', { name: 'Follow', exact: true }).waitFor();
  await page.evaluate(() => {
    const original=window.__TAURI__.core.invoke;
    window.__TAURI__.core.invoke=(command,args)=>command==='catalog'?new Promise(resolve=>{qa.resolveCatalog=resolve;}):original(command,args);
    qa.emit({track:{...qa.playback.track,artist:'Next Artist',artist_id:'UCnext'}});
  });
  await page.locator('.current-track .artist-link').click();
  assert.equal(await page.getByRole('button', { name: 'Follow', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Play top songs', exact: true }).count(), 0);
  await page.evaluate(() => qa.resolveCatalog({shelves:[],continuation:null,subscription:{channel_id:'UCnext',followed:false}}));
  await page.getByRole('button', { name: 'Play top songs', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Play top songs', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: 'Follow', exact: true }).waitFor();
});

test('short windows keep bounded artwork and full song metadata above playback controls', async t => {
  const page = await app(t);
  await page.evaluate(() => qa.emit({ track: { ...qa.playback.track, title: 'A longer song title that wraps onto another line in a narrow player', artist: 'An artist with a longer name' } }));
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  for (const viewport of [{ width: 640, height: 480 }, { width: 800, height: 560 }, { width: 1088, height: 742 }, { width: 1024, height: 680 }, { width: 1600, height: 900 }]) {
    await page.setViewportSize(viewport);
    const bounds = await page.evaluate(() => {
      const cover = document.querySelector('.now-artwork>.cover').getBoundingClientRect();
      const metadata = document.querySelector('.now-artwork>p').getBoundingClientRect();
      const footer = document.querySelector('.transport').getBoundingClientRect();
      return { coverWidth: cover.width, coverHeight: cover.height, coverRight: cover.right, metadataLeft: metadata.left, metadataBottom: metadata.bottom, footerTop: footer.top };
    });
    assert.ok(bounds.coverWidth <= 360 && Math.abs(bounds.coverWidth - bounds.coverHeight) < 1, JSON.stringify({ viewport, bounds }));
    assert.ok(bounds.metadataBottom < bounds.footerTop, JSON.stringify({ viewport, bounds }));
    if (viewport.width <= 800) assert.ok(bounds.metadataLeft - bounds.coverRight >= 19, JSON.stringify({ viewport, bounds }));
  }
});

test('pending playback offers Pause before the media starts', async t => {
  const page = await app(t);
  await page.evaluate(() => qa.emit({ playing: false, play_requested: true }));
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  assert.equal(await page.evaluate(() => qa.pending[0].type), 'toggle');
  await page.evaluate(() => { qa.finish(); qa.emit({ play_requested: false }); });
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor();
});

test('catalog requests show errors without loading copy', async t => {
  const page = await app(t);
  await page.evaluate(() => {
    const original = window.__TAURI__.core.invoke;
    window.__TAURI__.core.invoke = (command, args) => command === 'catalog' ? new Promise((resolve, reject) => { qa.rejectCatalog = reject; }) : original(command, args);
  });
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  assert.equal(await page.getByText(/^Loading/).count(), 0);
  await page.evaluate(() => qa.rejectCatalog('Search unavailable'));
  await page.getByRole('alert').filter({ hasText: 'Search unavailable' }).waitFor();
});

test('Discover shows ready cards while library data and cover images are still pending', async t => {
  const page = await app(t);
  const cover = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/discover-late.jpg';
  let releaseImage;
  const pendingImage = new Promise(resolve => { releaseImage = resolve; });
  await page.route(cover, async route => {
    await pendingImage;
    await route.fulfill({ path: path.join(__dirname, '../desktop/icons/icon.png') });
  });
  await page.evaluate(artwork => {
    const invoke = __TAURI__.core.invoke;
    __TAURI__.core.invoke = (command, args) => {
      if (command !== 'catalog') return invoke(command, args);
      if (args.query.type === 'library') return new Promise(resolve => { qa.finishLibrary = resolve; });
      return Promise.resolve({ shelves: [{title:'For you',items:[{id:'dQw4w9WgXcQ', title:'First result', artwork, subtitle:'Artist', playable:true}]}], continuation:null });
    };
  }, cover);
  try {
    await page.getByRole('button', { name: 'Discover', exact: true }).click();
    await page.getByText('First result', {exact:true}).waitFor({timeout:750});
    assert.equal(await page.getByRole('heading', {name:'Discover',exact:true}).count(),1);
    assert.equal(await page.locator(`img[src="${cover}"]`).evaluate(image=>image.complete),false);
    await page.waitForFunction(() => !!qa.finishLibrary);
    await page.evaluate(() => qa.finishLibrary({shelves:[],continuation:null}));
  } finally { releaseImage(); }
});

test('browse headings and cards wait together and an older page cannot overwrite the destination', async t => {
  const page = await app(t, { artwork: true });
  const cover = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/catalog.jpg';
  let requested, ready;
  const request = new Promise(resolve => { requested = resolve; });
  const pending = new Promise(resolve => { ready = resolve; });
  await page.route(cover, async route => {
    requested();
    await pending;
    await route.fulfill({ path: path.join(__dirname, '../desktop/icons/icon.png') });
  });
  await page.evaluate(() => {
    const invoke = __TAURI__.core.invoke;
    qa.catalogRequests = {};
    __TAURI__.core.invoke = (command, args) => command === 'catalog'
      ? new Promise(resolve => { qa.catalogRequests[args.query.type] = resolve; }) : invoke(command, args);
    qa.finishPage = (type, title, artwork = '') => qa.catalogRequests[type]({
      shelves: [{title:'Songs',items:[{ id:'dQw4w9WgXcQ', title, artwork, subtitle:'Artist', playable:true }]}], continuation:null,
    });
  });
  const main = page.getByRole('main');
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.waitForFunction(() => !!qa.catalogRequests.library);
  await page.evaluate(() => qa.finishPage('library', 'Library song'));
  await main.getByRole('heading', { name: 'Library' }).waitFor();
  assert.equal(await main.getByText('Library song').count(), 1);

  await page.getByRole('button', { name: 'Liked Music', exact: true }).click();
  await page.waitForFunction(() => !!qa.catalogRequests.liked);
  assert.equal(await main.getAttribute('aria-busy'), 'true');
  assert.equal(await main.locator('.music-card, h1').count(), 0);
  await page.locator('.current-track').getByRole('button', { name: 'Artist' }).click();
  await page.waitForFunction(() => !!qa.catalogRequests.browse);
  await page.evaluate(cover => {
    qa.finishPage('liked', 'Outdated liked song');
    qa.finishPage('browse', 'Artist song', cover);
  }, cover);
  try {
    await request;
    await main.getByRole('heading', { name: 'Artist', exact: true }).waitFor();
    assert.equal(await main.getByText('Artist song').count(), 1);
  } finally {
    ready();
  }
  await main.getByRole('heading', { name: 'Artist', exact: true }).waitFor();
  assert.equal(await main.getByText('Outdated liked song').count(), 0);
  assert.equal(await main.getAttribute('aria-busy'), 'false');
  await page.evaluate(() => { delete qa.catalogRequests.liked; });
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.waitForFunction(() => !!qa.catalogRequests.liked);
  await page.evaluate(() => qa.finishPage('liked', 'Liked song'));
  await main.getByRole('heading', { name: 'Liked Music' }).waitFor();
  assert.equal(await main.getByText('Liked song').count(), 1);
});

test('Load more keeps the visible library and adds only new playlists', async t => {
  const page = await app(t);
  await page.evaluate(() => {
    const invoke = window.__TAURI__.core.invoke;
    const items = Array.from({length: 25}, (_, i) => ({id: `VLplaylist${i}`, title: `Playlist ${i + 1}`, subtitle: '', artwork: '', playable: false}));
    window.__TAURI__.core.invoke = async (command, args) => {
      if (command === 'catalog' && args.query.type === 'library') return {shelves: [{title: '', items}], continuation: 'next'};
      if (command === 'catalog' && args.query.type === 'continue') {
        return {shelves: [{title: '', items: [items[0], {...items[0], id: 'VLnew', title: 'New playlist'}]}], continuation: 'next'};
      }
      return invoke(command, args);
    };
  });
  await page.getByRole('button', {name: 'Library', exact: true}).click();
  await page.getByText('Playlist 25', {exact: true}).waitFor();
  await page.getByRole('button', {name: 'Load more', exact: true}).click();
  await page.getByText('New playlist', {exact: true}).waitFor();
  assert.equal(await page.locator('.music-card').count(), 26);
  assert.equal(await page.getByText('Playlist 25', {exact: true}).count(), 1);
  assert.equal(await page.getByRole('button', {name: 'Load more', exact: true}).count(), 0);
});

test('search keeps the submitted query and ignores older results', async t => {
  const page = await app(t);
  await page.evaluate(() => {
    const original = window.__TAURI__.core.invoke;
    qa.searches = [];
    window.__TAURI__.core.invoke = (command, args) => command === 'catalog' && args.query.type === 'search'
      ? new Promise(resolve => qa.searches.push({ query: args.query, resolve }))
      : original(command, args);
    qa.finishSearch = (index, title) => qa.searches[index].resolve({ shelves: [{ title: 'Songs', items: [{ id: '_5nSnBpjTFY', title, subtitle: 'Artist', artwork: '', playable: true }] }], continuation: null });
  });
  const search = page.getByRole('textbox', { name: 'Search music' });
  const query = 'цветы темный принц';
  await search.fill(query);
  await search.press('Enter');
  await page.waitForFunction(() => qa.searches.length === 1);
  assert.deepEqual(await page.evaluate(() => qa.searches[0].query), { type: 'search', value: query });
  await page.evaluate(() => qa.finishSearch(0, 'цветы'));
  await page.locator('.music-card strong').filter({ hasText: 'цветы' }).waitFor();
  await search.fill('another query');
  assert.equal(await page.locator('.page-heading h1').textContent(), `Results for “${query}”`);
  assert.equal(await page.evaluate(() => qa.searches.length), 1, 'typing does not submit a search');
  await search.press('Enter');
  await page.waitForFunction(() => qa.searches.length === 2);
  assert.equal(await page.locator('.music-card').count(), 0, 'the previous results are hidden while the next search loads');
  await page.setViewportSize({width: 640, height: 480});
  const longQuery = 'unbrokensearch'.repeat(24);
  await search.fill(longQuery);
  await search.press('Enter');
  await page.waitForFunction(() => qa.searches.length === 3);
  await page.evaluate(() => qa.finishSearch(2, 'Latest song'));
  await page.locator('.music-card strong').filter({ hasText: 'Latest song' }).waitFor();
  await page.evaluate(() => qa.finishSearch(1, 'Older song'));
  await page.waitForTimeout(30);
  assert.equal(await page.locator('.page-heading h1').textContent(), `Results for “${longQuery}”`);
  assert.ok(await page.locator('main').evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  assert.equal(await page.locator('.music-card strong').textContent(), 'Latest song');
});

test('sign-in Retry recreates only the login surface and Back returns to account', async t => {
  const page = await app(t);
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Sign in with Google', exact: true }).click();
  await page.waitForFunction(() => qa.commands.some(c => c.command === 'show_player' && c.args.mode === 'login'));
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  const retry = await page.evaluate(() => qa.commands.find(c => c.command === 'show_player' && c.args.retry));
  assert.equal(retry.args.mode, 'login');
  assert.ok(retry.args.bounds.width > 0 && retry.args.bounds.height > 0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Sign in with Google', exact: true }).waitFor();
  await page.waitForFunction(() => qa.commands.filter(c => c.command === 'show_player').at(-1).args.mode === 'audio');
});

test('an update is acknowledged after rendering and opens the validated release command', async t => {
  const page = await app(t, { update: { version: '0.1.2', release_url: 'https://github.com/LioK251/lazytune/releases/tag/v0.1.2' } });
  await page.getByText('LazyTune 0.1.2 is available', { exact: true }).waitFor();
  await page.waitForFunction(() => qa.commands.some(c => c.command === 'acknowledge_update'));
  assert.equal(await page.evaluate(() => qa.commands.filter(c => c.command === 'acknowledge_update').length), 1);
  await page.getByRole('button', { name: 'View release', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => qa.commands.find(c => c.command === 'open_update').args), { version: '0.1.2' });
  await page.locator('.update-notice').waitFor({ state: 'detached' });
});

test('errors take precedence over update notifications and delay acknowledgement until visible', async t => {
  const page = await app(t, { warning: 'Player unavailable', update: { version: '0.1.2', release_url: 'https://github.com/LioK251/lazytune/releases/tag/v0.1.2' } });
  await page.getByRole('status').filter({ hasText: 'Player unavailable' }).waitFor();
  assert.equal(await page.locator('.update-notice').count(), 0);
  assert.equal(await page.evaluate(() => qa.commands.filter(c => c.command === 'acknowledge_update').length), 0);
  await page.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  await page.locator('.update-notice').waitFor();
  await page.waitForFunction(() => qa.commands.some(c => c.command === 'acknowledge_update'));
});

test('playback errors appear on every route once and repeated reports do not prolong the toast', async t => {
  const page = await app(t);
  await page.clock.install();
  await page.evaluate(() => qa.emit({ error: 'Playback unavailable' }));
  await page.getByRole('status').filter({ hasText: 'Playback unavailable' }).waitFor();
  await page.clock.fastForward(4000);
  await page.evaluate(() => qa.emit({ error: 'Playback unavailable', position: 101 }));
  await page.clock.fastForward(1100);
  assert.equal(await page.getByRole('status').count(), 0);
  await page.getByRole('button', { name: 'Now Playing', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Playback unavailable' }).waitFor();
});
