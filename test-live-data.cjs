const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function makeElement(tag, id = '') {
  const attrs = new Map();
  const listeners = new Map();
  const children = [];
  let _innerHTML = '';
  return {
    tagName: tag.toUpperCase(),
    id,
    value: '',
    disabled: false,
    hidden: false,
    textContent: '',
    style: {},
    children,
    set innerHTML(val) {
      _innerHTML = val;
      if (val === '') children.length = 0;
    },
    get innerHTML() {
      return _innerHTML;
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
    prepend(child) {
      children.unshift(child);
      return child;
    },
    setAttribute(name, val) {
      attrs.set(name, String(val));
    },
    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const list = listeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
    },
    click() {
      this.dispatchEvent({ type: 'click' });
    },
    classList: {
      add() {},
      remove() {}
    }
  };
}

function setupHarness(initialFetch) {
  const elements = new Map([
    ['live-data-status', makeElement('p', 'live-data-status')],
    ['live-market-select-a', makeElement('select', 'live-market-select-a')],
    ['live-market-select-b', makeElement('select', 'live-market-select-b')],
    ['mode-demo-btn', makeElement('button', 'mode-demo-btn')],
    ['fetch-live-btn', makeElement('button', 'fetch-live-btn')],
    ['apply-live-btn', makeElement('button', 'apply-live-btn')],
    ['crop', makeElement('input', 'crop')],
    ['nameA', makeElement('input', 'nameA')],
    ['priceA', makeElement('input', 'priceA')],
    ['nameB', makeElement('input', 'nameB')],
    ['priceB', makeElement('input', 'priceB')],
    ['comparison', makeElement('form', 'comparison')],
    ['result', makeElement('section', 'result')]
  ]);
  elements.get('crop').value = 'Onion';

  const onionPill = makeElement('button');
  onionPill.setAttribute('data-crop', 'Onion');
  const tomatoPill = makeElement('button');
  tomatoPill.setAttribute('data-crop', 'Soybean');

  const docListeners = new Map();
  const winListeners = new Map();

  class FakeEvent {
    constructor(type, opts = {}) {
      this.type = type;
      this.detail = opts.detail;
    }
  }

  const document = {
    documentElement: { lang: 'en' },
    getElementById(id) {
      return elements.get(id) || null;
    },
    querySelectorAll(sel) {
      if (sel === '.crop-pill') return [onionPill, tomatoPill];
      return [];
    },
    createElement(tag) {
      return makeElement(tag);
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const list = docListeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
    }
  };

  const window = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const list = winListeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
    }
  };

  let fetchImpl = initialFetch;
  const context = {
    window,
    document,
    Event: FakeEvent,
    CustomEvent: FakeEvent,
    fetch: (...args) => fetchImpl(...args),
    AbortController,
    setTimeout,
    clearTimeout,
    Map,
    Date,
    console,
    navigator: {}
  };
  window.window = window;

  vm.runInNewContext(fs.readFileSync('dist/data-client.js', 'utf8'), context);
  vm.runInNewContext(fs.readFileSync('dist/live-data.js', 'utf8'), context);

  return {
    context,
    document,
    elements,
    pills: { onionPill, tomatoPill },
    setFetch(fn) { fetchImpl = fn; },
    async flush() {
      await new Promise(resolve => setTimeout(resolve, 0));
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  };
}

async function run() {
  const demos = JSON.parse(fs.readFileSync('dist/demo-prices.json', 'utf8'));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  const h = setupHarness(async (url) => {
    if (url.includes('demo-prices.json')) {
      return { ok: true, json: async () => demos };
    }
    throw new Error('Network offline');
  });

  // 1. Initial DOMContentLoaded loads demo mode accurately
  h.document.dispatchEvent({ type: 'DOMContentLoaded' });
  await h.flush();

  const status = h.elements.get('live-data-status');
  const demoBtn = h.elements.get('mode-demo-btn');
  const liveBtn = h.elements.get('fetch-live-btn');

  assert.equal(demoBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(liveBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(liveBtn.disabled, false);
  assert.match(status.textContent, /DEMO PRICES/);
  assert.match(status.textContent, new RegExp(`${demos.Onion.length} APMCs`));

  // 2. Loading state while fetch-live-btn request is in-flight, then live success
  let resolveLive;
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return new Promise(resolve => { resolveLive = resolve; });
    }
    return { ok: true, json: async () => demos };
  });

  liveBtn.click();
  assert.equal(liveBtn.disabled, true, 'live button should be disabled while loading');
  assert.equal(liveBtn.getAttribute('aria-busy'), 'true');
  assert.equal(status.getAttribute('aria-busy'), 'true');
  assert.match(status.textContent, /Connecting to official Agmarknet API for Onion/);

  const liveRows = demos.Onion.slice(0, 2).map((r, i) => ({
    ...r,
    is_demo: false,
    arrival_date: today,
    min_price: 2000,
    modal_price: 2400 + i * 100,
    max_price: 3000
  }));
  resolveLive({
    ok: true,
    json: async () => ({ records: liveRows, data_status: 'live', is_demo: false, is_live: true })
  });
  await h.flush();

  assert.equal(liveBtn.disabled, false);
  assert.equal(liveBtn.getAttribute('aria-busy'), 'false');
  assert.equal(status.getAttribute('aria-busy'), 'false');
  assert.equal(liveBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(demoBtn.getAttribute('aria-pressed'), 'false');
  assert.match(status.textContent, /^Official observations · .* · 2 APMC\(s\)\.$/);
  assert.equal(status.style.color, '#047857');

  // 3. Cached fallback status description & color
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return { ok: true, json: async () => ({ records: liveRows, data_status: 'cached', is_demo: false, is_live: false }) };
    }
    return { ok: true, json: async () => demos };
  });
  liveBtn.click();
  await h.flush();
  assert.match(status.textContent, /^Saved official observations · .* · 2 APMC\(s\)\.$/);
  assert.equal(status.style.color, '#0369a1');
  assert.equal(liveBtn.getAttribute('aria-pressed'), 'true');

  // 4. Stale fallback status description & warning color
  const staleRows = liveRows.map(r => ({ ...r, arrival_date: '2020-01-01' }));
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return { ok: true, json: async () => ({ records: staleRows, data_status: 'stale', is_demo: false, is_live: false }) };
    }
    return { ok: true, json: async () => demos };
  });
  liveBtn.click();
  await h.flush();
  assert.match(status.textContent, /OUTDATED observations — verify before travel · 2020-01-01 · 2 APMC\(s\)\./);
  assert.equal(status.style.color, '#b45309');
  assert.equal(liveBtn.getAttribute('aria-pressed'), 'true');

  // 5. Language change preserves formatted status for stale/live/demo
  h.document.documentElement.lang = 'mr';
  h.document.dispatchEvent({ type: 'languagechange' });
  assert.match(status.textContent, /जुने बाजारभाव/);
  assert.match(status.textContent, /2 APMC\(s\)/);
  h.document.documentElement.lang = 'en';

  // 6. Live request falls back to demo: mode button flips back to demo
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return { ok: false, status: 503 };
    }
    return { ok: true, json: async () => demos };
  });
  liveBtn.click();
  await h.flush();
  assert.equal(demoBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(liveBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(liveBtn.disabled, false);
  assert.match(status.textContent, /DEMO PRICES/);

  // 7. Unavailable fallback: preserves manual input, no "0 APMC(s)", both buttons inactive
  h.elements.get('nameA').value = 'Manual Mandi A';
  h.elements.get('priceA').value = '1999';
  h.setFetch(async () => ({ ok: false, status: 503 }));
  liveBtn.click();
  await h.flush();
  assert.match(status.textContent, /Prices unavailable — enter prices manually/);
  assert.doesNotMatch(status.textContent, /0 APMC/);
  assert.equal(status.style.color, '#b91c1c');
  assert.equal(demoBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(liveBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(liveBtn.disabled, false);
  assert.equal(h.elements.get('nameA').value, 'Manual Mandi A');
  assert.equal(h.elements.get('priceA').value, '1999');

  // 8. Race condition: switching to demo while live is pending re-enables liveBtn and ignores stale live response
  let resolveSlowLive;
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return new Promise(resolve => { resolveSlowLive = resolve; });
    }
    return { ok: true, json: async () => demos };
  });
  liveBtn.click();
  assert.equal(liveBtn.disabled, true);
  demoBtn.click();
  await h.flush();
  assert.equal(liveBtn.disabled, false);
  assert.equal(demoBtn.getAttribute('aria-pressed'), 'true');
  assert.match(status.textContent, /DEMO PRICES/);

  resolveSlowLive({
    ok: true,
    json: async () => ({ records: liveRows, data_status: 'live', is_demo: false, is_live: true })
  });
  await h.flush();
  assert.equal(demoBtn.getAttribute('aria-pressed'), 'true');
  assert.match(status.textContent, /DEMO PRICES/);

  // 9. Crop load immediately clears old records and dropdown options before await
  const selectA = h.elements.get('live-market-select-a');
  const selectB = h.elements.get('live-market-select-b');
  assert.ok(selectA.children.length > 0, 'selectA should have options before new crop load');
  assert.ok(selectB.children.length > 0, 'selectB should have options before new crop load');

  let resolveCropLoad;
  h.setFetch(async (url) => {
    if (url.includes('demo-prices.json')) {
      return new Promise(resolve => { resolveCropLoad = resolve; });
    }
    return { ok: false, status: 503 };
  });
  h.elements.get('nameA').value = 'Cleared Check';
  h.elements.get('priceA').value = '1111';
  h.pills.tomatoPill.click();
  assert.equal(selectA.children.length, 0, 'selectA options should clear immediately on crop load');
  assert.equal(selectB.children.length, 0, 'selectB options should clear immediately on crop load');
  selectA.value = '0';
  selectA.dispatchEvent({ type: 'change' });
  assert.equal(h.elements.get('nameA').value, 'Cleared Check', 'stale market should not be selected while loading');
  assert.equal(h.elements.get('priceA').value, '1111');
  resolveCropLoad({ ok: true, json: async () => demos });
  await h.flush();
  assert.ok(selectA.children.length > 0);

  // 10. resetScenarioDemo immediately clears old records and dropdown options before await
  let resolveResetDemo;
  h.setFetch(async (url) => {
    if (url.includes('demo-prices.json')) {
      return new Promise(resolve => { resolveResetDemo = resolve; });
    }
    return { ok: false, status: 503 };
  });
  h.elements.get('nameA').value = 'Before Reset';
  h.elements.get('priceA').value = '2222';
  const resetPromise = h.context.window.MandiLiveData.resetScenarioDemo('Onion');
  assert.equal(selectA.children.length, 0, 'selectA options should clear immediately on resetScenarioDemo');
  assert.equal(selectB.children.length, 0, 'selectB options should clear immediately on resetScenarioDemo');
  selectA.value = '0';
  selectA.dispatchEvent({ type: 'change' });
  assert.equal(h.elements.get('nameA').value, 'Before Reset', 'stale market should not be selected during reset');
  assert.equal(h.elements.get('priceA').value, '2222');
  resolveResetDemo({ ok: true, json: async () => demos });
  await resetPromise;
  await h.flush();
  assert.ok(selectA.children.length > 0);

  // 11. Explicit live request fallback to demo shows localized explanation & preserves on language change
  h.elements.get('crop').value = 'Onion';
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return { ok: false, status: 503 };
    }
    return { ok: true, json: async () => demos };
  });
  liveBtn.click();
  await h.flush();
  assert.match(status.textContent, /DEMO PRICES/);
  assert.match(status.textContent, /Live prices could not be loaded right now — showing demo prices instead\./);
  h.document.documentElement.lang = 'hi';
  h.document.dispatchEvent({ type: 'languagechange' });
  assert.match(status.textContent, /अभी लाइव भाव लोड नहीं हो सके — इसलिए नमूना भाव दिखाए जा रहे हैं।/);
  h.document.documentElement.lang = 'mr';
  h.document.dispatchEvent({ type: 'languagechange' });
  assert.match(status.textContent, /सध्या लाइव्ह भाव लोड होऊ शकले नाहीत — त्यामुळे नमुना भाव दाखवले जात आहेत\./);
  h.document.documentElement.lang = 'en';

  // 12. Explicit live request fallback with api_key_missing shows user-friendly localized explanation
  const apiKeyDemoRows = demos.Onion.map(r => ({ ...r, is_demo: true, arrival_date: null }));
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return {
        ok: true,
        json: async () => ({
          records: apiKeyDemoRows,
          data_status: 'demo',
          is_demo: true,
          is_live: false,
          reason: 'api_key_missing'
        })
      };
    }
    return { ok: true, json: async () => demos };
  });
  liveBtn.click();
  await h.flush();
  assert.match(status.textContent, /Live prices are unavailable because the live data key is not configured — showing demo prices instead\./);
  h.document.documentElement.lang = 'hi';
  h.document.dispatchEvent({ type: 'languagechange' });
  assert.match(status.textContent, /लाइव डेटा कुंजी सेट न होने के कारण अभी लाइव भाव उपलब्ध नहीं हैं/);
  h.document.documentElement.lang = 'mr';
  h.document.dispatchEvent({ type: 'languagechange' });
  assert.match(status.textContent, /लाइव्ह डेटा की सेट नसल्यामुळे सध्या लाइव्ह भाव उपलब्ध नाहीत/);
  h.document.documentElement.lang = 'en';

  // 13. Explicit demo mode clears fallback explanation
  demoBtn.click();
  await h.flush();
  assert.match(status.textContent, /DEMO PRICES/);
  assert.doesNotMatch(status.textContent, /Live prices/);

  console.log('Live-price button, loading state, fallback mode/buttons, race condition, and status descriptions passed.');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
