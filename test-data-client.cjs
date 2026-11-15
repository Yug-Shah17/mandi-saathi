const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function client(fetch) {
  const window = { addEventListener() {} };
  const context = { window, document: { documentElement: { lang: 'en' }, getElementById() { return null; }, addEventListener() {} },
    fetch, AbortController, setTimeout, clearTimeout, Map, Date, console };
  vm.runInNewContext(fs.readFileSync('dist/data-client.js', 'utf8'), context);
  return window.MandiData;
}

async function run() {
  const missing = client(async () => { throw new Error('Offline'); });
  assert.equal((await missing.get('Wheat')).data_status, 'unavailable');
  assert.equal((await missing.get('Wheat')).data_status, 'unavailable', 'remembered unavailable state must preserve manual input');
  let calls = 0;
  const demos = JSON.parse(fs.readFileSync('dist/demo-prices.json'));
  const data = client(async () => { calls++; return { ok: true, json: async () => ({records: demos.Pomegranate, data_status: 'demo', is_demo: true}) }; });
  const [a,b] = await Promise.all([data.get('Pomegranate'), data.get('Pomegranate')]);
  assert.equal(calls, 1, 'picker and ticker must share the same request');
  assert.equal(a, b);
  assert.equal(a.is_live, false);
  assert.throws(() => data.validate({ ...a, records: demos.Onion }, 'Pomegranate'), /Invalid/);
  assert.throws(() => data.validate({ ...a, records: [{...demos.Pomegranate[0], arrival_date: 'Today'}] }, 'Pomegranate'), /Invalid/);
  const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const row = {...demos.Onion[0], is_demo: false, arrival_date: date, min_price: '2000', modal_price: '2400', max_price: '2800'};
  const current = { records: [row], data_status: 'live', is_demo: false };
  assert.equal(data.validate(current, 'Onion').is_live, true);
  for (const change of [{modal_price:'NaN'},{min_price:null},{modal_price:9999},{arrival_date:'2999-01-01'},{arrival_date:'2026-02-31'}]) {
    assert.throws(() => data.validate({...current,records:[{...row,...change}]}, 'Onion'), /Invalid/);
  }
  assert.equal(data.validate({...current,records:[{...row,arrival_date:'2020-01-01'}]},'Onion').data_status,'stale');
  assert.match(data.describe(a, 'en'), /DEMO/);
  assert.match(data.describe(a, 'mr'), /नमुना/);
  assert.match(data.describe(a, 'hi'), /नमूना/);
  console.log('Shared requests, manual mode, demo provenance, date/price validation and three-language labels passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
