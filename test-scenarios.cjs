const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function makeElement(tag, id = '') {
  const attrs = new Map();
  const listeners = new Map();
  const children = [];
  const classes = new Set();
  let _innerHTML = '';

  const el = {
    tagName: tag.toUpperCase(),
    id,
    value: '',
    disabled: false,
    hidden: false,
    textContent: '',
    style: {},
    dataset: {},
    children,
    set innerHTML(val) {
      _innerHTML = val;
      if (val === '') children.length = 0;
    },
    get innerHTML() {
      return _innerHTML;
    },
    classList: {
      add(...names) { names.forEach(n => classes.add(n)); },
      remove(...names) { names.forEach(n => classes.delete(n)); },
      contains(name) { return classes.has(name); }
    },
    set className(val) {
      classes.clear();
      String(val).split(/\s+/).filter(Boolean).forEach(n => classes.add(n));
    },
    get className() {
      return [...classes].join(' ');
    },
    appendChild(child) {
      children.push(child);
      child.parentNode = el;
      return child;
    },
    prepend(child) {
      children.unshift(child);
      child.parentNode = el;
      return child;
    },
    append(...nodes) {
      nodes.forEach(n => el.appendChild(n));
    },
    insertBefore(newNode, refNode) {
      const idx = children.indexOf(refNode);
      if (idx === -1) children.push(newNode);
      else children.splice(idx, 0, newNode);
      newNode.parentNode = el;
      return newNode;
    },
    replaceChildren(...nodes) {
      children.length = 0;
      nodes.forEach(n => el.appendChild(n));
    },
    setAttribute(name, val) {
      attrs.set(name, String(val));
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        el.dataset[key] = String(val);
      }
    },
    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      if (evt && typeof evt.preventDefault !== 'function') {
        evt.preventDefault = () => {};
      }
      const list = listeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
      if (evt.bubbles && el.parentNode && el.parentNode.dispatchEvent) {
        el.parentNode.dispatchEvent(evt);
      }
    },
    click() {
      this.dispatchEvent({ type: 'click', bubbles: true });
    },
    reportValidity() { return true; },
    scrollIntoView() {}
  };
  return el;
}

function setupHarness(initialFetch) {
  const form = makeElement('form', 'comparison');
  const formIds = ['crop', 'quantity', 'nameA', 'priceA', 'transportA', 'otherA', 'nameB', 'priceB', 'transportB', 'otherB'];
  const elements = new Map([
    ['comparison', form],
    ['result', makeElement('section', 'result')],
    ['results', makeElement('div', 'results')],
    ['result-title', makeElement('h2', 'result-title')],
    ['result-description', makeElement('p', 'result-description')],
    ['result-reason', makeElement('p', 'result-reason')],
    ['fare-help', makeElement('p', 'fare-help')],
    ['live-data-status', makeElement('p', 'live-data-status')],
    ['live-market-select-a', makeElement('select', 'live-market-select-a')],
    ['live-market-select-b', makeElement('select', 'live-market-select-b')],
    ['mode-demo-btn', makeElement('button', 'mode-demo-btn')],
    ['fetch-live-btn', makeElement('button', 'fetch-live-btn')],
    ['apply-live-btn', makeElement('button', 'apply-live-btn')],
    ['reset', makeElement('button', 'reset')],
    ['btn-preset-trap', makeElement('button', 'btn-preset-trap')],
    ['btn-preset-scale', makeElement('button', 'btn-preset-scale')],
    ['btn-preset-pool', makeElement('button', 'btn-preset-pool')]
  ]);

  elements.get('btn-preset-trap').className = 'scenario-btn';
  elements.get('btn-preset-scale').className = 'scenario-btn';
  elements.get('btn-preset-pool').className = 'scenario-btn';
  elements.get('result').appendChild(elements.get('results'));

  for (const id of formIds) {
    const input = makeElement('input', id);
    elements.set(id, input);
    form.appendChild(input);
  }
  elements.get('crop').value = 'Onion';

  const onionPill = makeElement('button');
  onionPill.setAttribute('data-crop', 'Onion');
  const soybeanPill = makeElement('button');
  soybeanPill.setAttribute('data-crop', 'Soybean');

  const langButtons = ['en', 'mr', 'hi'].map(code => {
    const b = makeElement('button');
    b.setAttribute('data-lang', code);
    return b;
  });

  const docListeners = new Map();
  const winListeners = new Map();
  const createdById = new Map();

  class FakeEvent {
    constructor(type, opts = {}) {
      this.type = type;
      this.bubbles = Boolean(opts.bubbles);
      this.cancelable = Boolean(opts.cancelable);
      this.detail = opts.detail;
    }
    preventDefault() {}
  }

  const document = {
    readyState: 'loading',
    documentElement: { lang: 'en' },
    getElementById(id) {
      return elements.get(id) || createdById.get(id) || null;
    },
    querySelectorAll(sel) {
      if (sel === '.scenario-btn') {
        return [
          elements.get('btn-preset-trap'),
          elements.get('btn-preset-scale'),
          elements.get('btn-preset-pool')
        ];
      }
      if (sel === '.crop-pill') return [onionPill, soybeanPill];
      if (sel === '[data-lang]') return langButtons;
      return [];
    },
    createElement(tag) {
      const el = makeElement(tag);
      return new Proxy(el, {
        set(target, prop, value) {
          target[prop] = value;
          if (prop === 'id' && value) createdById.set(value, target);
          return true;
        }
      });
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
  form.parentNode = document;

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
    queueMicrotask,
    matchMedia: () => ({ matches: true }),
    Intl,
    Map,
    Date,
    console,
    navigator: {}
  };
  window.window = window;

  vm.runInNewContext(fs.readFileSync('dist/app.js', 'utf8'), context);
  vm.runInNewContext(fs.readFileSync('dist/data-client.js', 'utf8'), context);
  vm.runInNewContext(fs.readFileSync('dist/live-data.js', 'utf8'), context);

  return {
    context,
    document,
    elements,
    pills: { onionPill, soybeanPill },
    langButtons,
    setFetch(fn) { fetchImpl = fn; },
    async flush() {
      await new Promise(resolve => setTimeout(resolve, 0));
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
    throw new Error('Offline');
  });

  h.document.dispatchEvent({ type: 'DOMContentLoaded' });
  await h.flush();

  const el = id => h.elements.get(id);
  const calc = () => vm.runInContext('calculate()', h.context);

  // TASK 1: Distance Trap (5 quintals: 19,100 vs 18,800 -> Lasalgaon wins by 300)
  el('btn-preset-trap').click();
  let [a, b] = calc();
  assert.equal(el('quantity').value, '5');
  assert.equal(el('transportA').value, '400');
  assert.equal(el('transportB').value, '3200');
  assert.equal(a.net, 19100);
  assert.equal(b.net, 18800);
  assert.equal(a.net - b.net, 300);
  assert.equal(el('result-title').textContent, 'Negative Arbitrage Trap');
  assert.equal(el('btn-preset-trap').classList.contains('active'), true);

  // TASK 1: Scale (25 quintals: 97,100 vs 106,800 -> Pimpalgaon wins by 9,700)
  el('btn-preset-scale').click();
  [a, b] = calc();
  assert.equal(el('quantity').value, '25');
  assert.equal(el('transportA').value, '400');
  assert.equal(el('transportB').value, '3200');
  assert.equal(a.net, 97100);
  assert.equal(b.net, 106800);
  assert.equal(b.net - a.net, 9700);
  assert.equal(el('btn-preset-scale').classList.contains('active'), true);
  assert.equal(el('btn-preset-trap').classList.contains('active'), false);

  // TASK 1: Vehicle pooling reduces both original transport costs by exactly 60%
  el('btn-preset-pool').click();
  [a, b] = calc();
  assert.equal(el('quantity').value, '5');
  assert.equal(Number(el('transportA').value), 400 * 0.4);
  assert.equal(Number(el('transportB').value), 3200 * 0.4);
  assert.equal(a.net, 19340);
  assert.equal(b.net, 20720);
  assert.equal(b.net - a.net, 1380);
  assert.equal(el('btn-preset-pool').classList.contains('active'), true);

  // TASK 3: Quantity change after selecting Distance Trap updates results consistently
  el('btn-preset-trap').click();
  el('quantity').value = '25';
  el('quantity').dispatchEvent(new h.context.Event('input', { bubbles: true }));
  assert.equal(el('result').hidden, true);
  assert.equal(el('btn-preset-trap').classList.contains('active'), false);
  el('comparison').dispatchEvent(new h.context.Event('submit', { cancelable: true }));
  [a, b] = calc();
  assert.equal(b.net - a.net, 9700);

  // TASK 2: Official live prices loaded, then scenario clicked -> example figures must NOT appear as official prices
  const officialRows = [
    { ...demos.Onion[0], market: 'Lasalgaon APMC', is_demo: false, arrival_date: today, min_price: 3500, modal_price: 3900, max_price: 4200 },
    { ...demos.Onion[1], market: 'Pimpalgaon Baswant', is_demo: false, arrival_date: today, min_price: 4000, modal_price: 4400, max_price: 4600 }
  ];
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return { ok: true, json: async () => ({ records: officialRows, data_status: 'live', is_demo: false, is_live: true }) };
    }
    return { ok: true, json: async () => demos };
  });

  el('fetch-live-btn').click();
  await h.flush();
  assert.match(el('live-data-status').textContent, /Official observations/);
  assert.match(h.document.getElementById('price-provenance').textContent, /Official observations/);

  // Click trap scenario while official prices were active (even with matching market names & prices!)
  el('btn-preset-trap').click();
  assert.equal(h.context.window.MandiData.getCurrent(), null);
  assert.match(h.document.getElementById('price-provenance').textContent, /Manual \/ imported/);
  assert.match(el('live-data-status').textContent, /Example scenario/);
  assert.doesNotMatch(vm.runInContext('shareMessage()', h.context), /Official observations/);

  // Language switch during active scenario keeps illustrative status (never reverts to official)
  h.langButtons[1].click(); // mr
  await h.flush();
  assert.match(el('live-data-status').textContent, /नमुना उदाहरण/);
  h.langButtons[0].click(); // en
  await h.flush();

  // TASK 2: Pending API request resolves while scenario is active -> scenario stays intact
  let resolvePendingLive;
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return new Promise(resolve => { resolvePendingLive = resolve; });
    }
    return { ok: true, json: async () => demos };
  });

  el('fetch-live-btn').click();
  el('btn-preset-trap').click();
  assert.equal(el('transportB').value, '3200');

  resolvePendingLive({
    ok: true,
    json: async () => ({
      records: [
        { ...officialRows[0], modal_price: 5100, max_price: 5500 },
        { ...officialRows[1], modal_price: 5200, max_price: 5500 }
      ],
      data_status: 'live',
      is_demo: false,
      is_live: true
    })
  });
  await h.flush();

  assert.equal(Number(el('priceA').value), 3900);
  assert.equal(Number(el('priceB').value), 4400);
  assert.equal(Number(el('transportB').value), 3200);
  assert.equal(h.context.window.MandiData.getCurrent(), null);
  assert.match(el('live-data-status').textContent, /Example scenario/);
  assert.match(h.document.getElementById('price-provenance').textContent, /Manual \/ imported/);

  // TASK 2: Switching to crop pill / demo / live after scenario exits scenario and loads new prices normally
  h.setFetch(async (url) => {
    if (url.includes('/api/mandi-prices')) {
      return { ok: true, json: async () => ({ records: officialRows.map(r => ({ ...r, commodity: 'Soybean', modal_price: 4800, max_price: 5000 })), data_status: 'live', is_demo: false, is_live: true }) };
    }
    return { ok: true, json: async () => demos };
  });
  h.pills.soybeanPill.click();
  await h.flush();
  assert.equal(el('btn-preset-trap').classList.contains('active'), false);
  assert.equal(el('crop').value, 'Soybean');
  assert.equal(Number(el('priceA').value), 4800);
  assert.match(el('live-data-status').textContent, /Official observations/);

  // TASK 4: Soybean then Onion preset resets active crop pill, dropdown records, ticker event, and mode button colors/aria
  const cropSelectedEvents = [];
  h.context.window.addEventListener('cropSelected', e => cropSelectedEvents.push(e.detail));
  el('btn-preset-trap').click();
  await h.flush();
  assert.equal(el('crop').value, 'Onion');
  assert.equal(h.pills.onionPill.classList.contains('active'), true);
  assert.equal(h.pills.soybeanPill.classList.contains('active'), false);
  assert.equal(el('mode-demo-btn').getAttribute('aria-pressed'), 'false');
  assert.equal(el('fetch-live-btn').getAttribute('aria-pressed'), 'false');
  assert.equal(el('mode-demo-btn').style.background, '#f3f4f6');
  assert.equal(el('fetch-live-btn').style.background, '#f3f4f6');
  assert.equal(el('live-market-select-a').children[0].getAttribute('data-market'), demos.Onion[0].market);
  assert.equal(cropSelectedEvents.length, 1);
  assert.equal(cropSelectedEvents[0].crop, 'Onion');
  assert.equal(cropSelectedEvents[0].demo, true);

  // TASK 5: Edit quantity after preset then switch language
  el('quantity').value = '12';
  el('quantity').dispatchEvent(new h.context.Event('input', { bubbles: true }));
  assert.equal(el('btn-preset-trap').classList.contains('active'), false);
  assert.equal(el('result').hidden, true);
  h.langButtons[1].click(); // mr
  await h.flush();
  assert.equal(el('quantity').value, '12');
  assert.equal(el('result').hidden, true);
  assert.doesNotMatch(el('live-data-status').textContent, /Official observations/);

  console.log('All three scenarios, quantity changes, data-mode switching, and pending-request consistency checks passed.');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
