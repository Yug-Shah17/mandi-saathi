// Exercise the running application, not a hardcoded sample object.
const assert = require('node:assert/strict');
const base = process.env.MANDI_BASE_URL || 'http://127.0.0.1:8765';
async function run() {
  for (const crop of ['Onion','Pomegranate','Soybean','Maize']) {
    const response = await fetch(base + '/api/mandi-prices?commodity=' + crop, {signal:AbortSignal.timeout(20000)});
    assert.equal(response.status, 200, 'price endpoint must return a validated contract');
    const data = await response.json();
    assert.ok(['live','cached','stale','demo','unavailable'].includes(data.data_status));
    assert.equal(data.is_live, data.data_status === 'live');
    assert.equal(data.count, data.records.length);
    for (const row of data.records) {
      assert.equal(row.commodity, crop);
      assert.ok(Number.isFinite(Number(row.modal_price)) && Number(row.modal_price) > 0);
      if (data.is_demo) {
        assert.equal(row.arrival_date, null);
        assert.equal(data.is_live, false);
      } else {
        assert.match(row.arrival_date, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(Number(row.min_price) <= Number(row.modal_price));
        assert.ok(Number(row.modal_price) <= Number(row.max_price));
      }
    }
  }
  console.log('Running HTTP price endpoints passed schema, crop and source-state checks for four crops.');
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
