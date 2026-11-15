// Shared, validated prices for both picker and ticker. IndexedDB stores observations only.
(function () {
  const inFlight = new Map();
  const memory = new Map();
  let current = null;
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  function validRow(r, crop, demo) {
    if (!r || r.commodity !== crop || r.state !== 'Maharashtra' || r.district !== 'Nashik' ||
        typeof r.market !== 'string' || !r.market.trim() || !Number.isFinite(Number(r.modal_price)) || Number(r.modal_price) <= 0) return false;
    if (demo) return r.is_demo === true && r.arrival_date === null;
    const d = r.arrival_date;
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(d)) ||
        new Date(d).toISOString().slice(0, 10) !== d || d > today()) return false;
    return r.min_price !== null && r.max_price !== null && Number.isFinite(Number(r.min_price)) &&
      Number.isFinite(Number(r.max_price)) && Number(r.min_price) >= 0 &&
      Number(r.min_price) <= Number(r.modal_price) && Number(r.modal_price) <= Number(r.max_price);
  }

  function validate(data, crop) {
    if (!data || !Array.isArray(data.records) || !data.records.length) throw new Error('No observations');
    const demo = data.data_status === 'demo' && data.is_demo === true;
    if (!demo && !['live', 'cached', 'stale'].includes(data.data_status)) throw new Error('Unknown source state');
    if (!data.records.every(r => validRow(r, crop, demo))) throw new Error('Invalid price observations');
    if (demo) return { ...data, is_live: false };
    const stale = data.records.some(r => (Date.parse(today()) - Date.parse(r.arrival_date)) / 86400000 > 1);
    return { ...data, is_demo: false, is_stale: stale, data_status: stale ? 'stale' : data.data_status,
      is_live: !stale && data.data_status === 'live' };
  }

  async function database() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('Storage unavailable'));
      const request = indexedDB.open('mandi-observations', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('prices');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function stored(crop, value) {
    const db = await database();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('prices', value ? 'readwrite' : 'readonly');
        const store = tx.objectStore('prices');
        const req = value ? store.put(value, crop) : store.get(crop);
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }

  async function load(crop) {
    let response;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch('/api/mandi-prices?state=Maharashtra&district=Nashik&commodity=' + encodeURIComponent(crop),
          { signal: controller.signal, cache: 'no-store' });
        if (!res.ok) throw new Error('Price service unavailable');
        response = validate(await res.json(), crop);
      } finally { clearTimeout(timer); }
      if (!response.is_demo) {
        try { await stored(crop, response); } catch (_) { /* Calculation works without device storage. */ }
        return response;
      }
    } catch (_) { /* Prefer saved observations to demonstration data. */ }
    try {
      const saved = validate(await stored(crop), crop);
      if (!saved.is_demo) return validate({ ...saved, data_status: 'cached', is_live: false, reason: 'device_cache' }, crop);
    } catch (_) { /* No saved observations. */ }
    if (response) return response;
    try {
      const res = await fetch('./demo-prices.json');
      if (!res.ok) throw new Error('Demo unavailable');
      const all = await res.json();
      return validate({ records: all[crop], data_status: 'demo', is_demo: true, is_live: false, fetched_at: null }, crop);
    } catch (_) {
      return { records: [], data_status: 'unavailable', is_live: false, is_demo: false };
    }
  }

  async function getDemo(crop) {
    try {
      const res = await fetch('./demo-prices.json');
      if (!res.ok) throw new Error('Demo unavailable');
      const all = await res.json();
      return validate({ records: all[crop] || [], data_status: 'demo', is_demo: true, is_live: false, fetched_at: null }, crop);
    } catch (_) {
      return { records: [], data_status: 'unavailable', is_live: false, is_demo: false };
    }
  }

  function get(crop, refresh = false) {
    if (inFlight.has(crop)) return inFlight.get(crop);
    const cached = memory.get(crop);
    if (!refresh && cached && Date.now() - cached.time < 30000) return Promise.resolve(
      cached.data.data_status === 'unavailable' ? cached.data : validate(cached.data, crop));
    const promise = load(crop).then(data => { memory.set(crop, { data, time: Date.now() }); return data; })
      .finally(() => inFlight.delete(crop));
    inFlight.set(crop, promise);
    return promise;
  }

  function describe(data, lang = document.documentElement.lang) {
    const labels = {
      en: { demo: 'DEMO PRICES — illustrative, not actual market observations', live: 'Official observations',
        cached: 'Saved official observations', stale: 'OUTDATED observations — verify before travel', unavailable: 'Prices unavailable — enter prices manually' },
      mr: { demo: 'नमुना भाव — हे प्रत्यक्ष बाजारभाव नाहीत', live: 'अधिकृत बाजार नोंदी', cached: 'जतन केलेल्या अधिकृत नोंदी',
        stale: 'जुने बाजारभाव — प्रवासापूर्वी तपासा', unavailable: 'भाव उपलब्ध नाहीत — स्वतः भाव भरा' },
      hi: { demo: 'नमूना भाव — ये वास्तविक बाजार भाव नहीं हैं', live: 'आधिकारिक बाजार रिकॉर्ड', cached: 'सहेजे गए आधिकारिक रिकॉर्ड',
        stale: 'पुराने बाजार भाव — यात्रा से पहले जाँचें', unavailable: 'भाव उपलब्ध नहीं हैं — स्वयं भाव भरें' }
    };
    const text = (labels[lang] || labels.en)[data.data_status] || labels.en.unavailable;
    const dates = [...new Set((data.records || []).map(r => r.arrival_date).filter(Boolean))].sort().join(', ');
    return text + (dates ? ' · ' + dates : '');
  }

  function summary() {
    const crop = document.getElementById('crop')?.value;
    const selected = current && ['A', 'B'].map(side => current.records.find(r => r.commodity === crop &&
      r.market === document.getElementById('name' + side)?.value &&
      Number(r.modal_price) === Number(document.getElementById('price' + side)?.value)));
    if (selected && selected.every(Boolean)) {
      const mismatch = !current.is_demo && ['arrival_date','variety','grade'].some(key => selected[0][key] !== selected[1][key]);
      const warning = ({mr:' · तारीख / प्रकार / दर्जा वेगळा आहे — तुलना करण्यापूर्वी तपासा',hi:' · तारीख / किस्म / ग्रेड अलग हैं — तुलना से पहले जाँचें'})[document.documentElement.lang] ||
        ' · Different report dates / varieties / grades — confirm comparable produce';
      return describe(current) + (mismatch ? warning : '');
    }
    return ({ mr: 'स्वतः भरलेले / आयात केलेले भाव — स्रोत आणि तारीख तपासा', hi: 'स्वयं भरे / आयात किए भाव — स्रोत और तारीख जाँचें' })[document.documentElement.lang] ||
      'Manual / imported prices — verify source and observation date';
  }

  function updateProvenance() {
    const result = document.getElementById('result');
    if (!result) return;
    let notice = document.getElementById('price-provenance');
    if (!notice) {
      notice = document.createElement('p');
      notice.id = 'price-provenance';
      notice.setAttribute('role', 'status');
      result.prepend(notice);
    }
    notice.textContent = summary();
  }
  document.addEventListener('input', updateProvenance);
  document.addEventListener('languagechange', updateProvenance);
  document.addEventListener('submit', updateProvenance);
  window.addEventListener('mandiPricesUpdated', updateProvenance);
  window.MandiData = { get, getDemo, getCurrent: () => current, validate, describe, summary, setCurrent: data => { current = data; } };
  window.addEventListener('offline', () => memory.clear());
  window.addEventListener('online', () => memory.clear());
  function reportClientError(kind, file, line = 0, column = 0) {
    // Report code locations only; never transmit error text, inputs or full URLs.
    if (!navigator.sendBeacon) return;
    let script = 'unknown';
    try {
      const candidate = new URL(file, location.href);
      const name = candidate.pathname.split('/').pop();
      if (candidate.origin === location.origin && /^[A-Za-z0-9_.-]{1,100}$/.test(name)) script = name;
    } catch (_) { /* Unidentified script. */ }
    navigator.sendBeacon('/api/client-error', new Blob([JSON.stringify({kind, script, line, column})], {type:'application/json'}));
  }
  window.addEventListener('error', event => reportClientError('script_error', event.filename, event.lineno, event.colno));
  window.addEventListener('unhandledrejection', () => reportClientError('unhandled_rejection', 'unknown'));
})();
