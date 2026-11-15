// ticker-pwa.js: 100x Real-Time Mandi Ticker & Progressive Web App (PWA) Offline Engine

(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // ---------------------------------------------------------------------------
  // 1. REGISTER SERVICE WORKER FOR OFFLINE PWA CAPABILITY
  // ---------------------------------------------------------------------------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      // Always fetch a fresh copy of the service worker script
      const swPath = window.location.pathname.endsWith('/') ? './sw.js' : 'sw.js';
      navigator.serviceWorker.register(swPath, { updateViaCache: 'none' }).then(reg => {
        console.log('Mandi Saathi PWA Service Worker Registered Successfully:', reg.scope);
      }).catch(err => {
        console.warn('Service Worker registration skipped:', err);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 2. NATIVE PWA INSTALL BUTTON IN HEADER
  // ---------------------------------------------------------------------------
  let deferredInstallPrompt = null;
  const headRight = document.querySelector('.headright');

  const installBtn = document.createElement('button');
  installBtn.id = 'pwa-install-btn';
  installBtn.type = 'button';
  installBtn.className = 'pwa-btn';
  // Always visible by default
  installBtn.style.display = 'inline-flex';
  installBtn.innerHTML = `
    <span class="pwa-icon">📲</span>
    <span id="pwa-btn-label" data-en="Install App" data-mr="ॲप इन्स्टॉल करा" data-hi="ऐप इंस्टॉल करें">Install App</span>
  `;

  if (headRight) {
    headRight.insertBefore(installBtn, headRight.firstChild);
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    // Keep button visible
    installBtn.style.display = 'inline-flex';
  });

  installBtn.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        // Keep button visible even after acceptance
        installBtn.style.display = 'inline-flex';
      }
      deferredInstallPrompt = null;
      return;
    }

    // Fallback for desktop browsers that don't fire beforeinstallprompt
    alert(
      "To install Mandi Saathi on your computer:\n" +
      "1. Look at your browser address bar (top right) and click the 'Install App' icon (monitor with down arrow).\n" +
      "2. Or click the 3 dots  -> 'Save and share' -> 'Install Mandi Saathi'.\n" +
      "It will install as a standalone desktop application!"
    );
  });

  window.addEventListener('appinstalled', () => {
    // Keep button visible after installation
    installBtn.style.display = 'inline-flex';
  });

  // Offline / Online Status Indicator
  const updateOnlineStatus = () => {
    let offlineBadge = document.getElementById('offline-badge');
    if (!navigator.onLine) {
      if (!offlineBadge) {
        offlineBadge = document.createElement('div');
        offlineBadge.id = 'offline-badge';
        offlineBadge.className = 'offline-indicator';
        offlineBadge.innerHTML = '⚡ <b>Offline Ready:</b> Working from local device memory';
        document.body.prepend(offlineBadge);
      }
    } else if (offlineBadge) {
      offlineBadge.remove();
    }
  };

  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);

  // ---------------------------------------------------------------------------
  
  // ---------------------------------------------------------------------------
  // 3. MULTI-CROP REAL-TIME MANDI MARQUEE TICKER (WITH 1-TAP INJECTION)
  // ---------------------------------------------------------------------------
  const CROP_ICONS = {
    Onion: '🧅',
    Pomegranate: '🍎',
    Soybean: '🫘',
    Maize: '🌽'
  };

  let activeCrop = 'Onion';

  
  async function fetchLiveMandiData(crop) {
    if (window.MandiData && window.MandiData.getCurrent) {
      const active = window.MandiData.getCurrent();
      if (active && active.records && active.records.length && active.records[0].commodity === crop) {
        return active;
      }
    }
    return window.MandiData.get(crop);
  }

  async function populateTrack(track, crop) {
    track.innerHTML = '<div style="padding:10px 20px;color:#34d399;font-size:12px;display:flex;align-items:center;gap:6px;"><span>📡</span> Loading official Agmarknet rates for ' + crop + '...</div>';
    
    const data = await fetchLiveMandiData(crop);
    if (crop !== activeCrop) return;
    const badgeText = document.getElementById('ticker-badge-text');
    if (badgeText) badgeText.textContent = window.MandiData.describe(data);
    const list = data.records.map(r => ({ name: r.market, price: Number(r.modal_price),
      date: r.is_demo ? 'DEMO' : r.arrival_date }));
    track.innerHTML = '';
    const fullList = [...list, ...list];
    const icon = CROP_ICONS[crop] || '🌾';

    fullList.forEach((m) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'ticker-item';
      item.title = 'Click to load ' + m.name + ' into comparison!';
      for (const [className, text] of [
        ['ticker-mandi', icon + ' ' + m.name],
        ['ticker-price', '₹' + m.price.toLocaleString('en-IN') + '/q'],
        ['ticker-delta', m.date], ['ticker-cta', '↗']
      ]) {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = text;
        item.appendChild(span);
      }

      item.addEventListener('click', () => {
        const nameA = document.getElementById('nameA');
        const priceA = document.getElementById('priceA');
        const nameB = document.getElementById('nameB');
        const priceB = document.getElementById('priceB');

        if (!nameA || !priceA) return;

        if (nameA.value === 'Lasalgaon APMC' || !nameA.value) {
          nameA.value = m.name;
          priceA.value = m.price;
          nameA.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          nameB.value = m.name;
          priceB.value = m.price;
          nameB.dispatchEvent(new Event('input', { bubbles: true }));
        }

        const comp = document.getElementById('compare');
        if (comp) comp.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
      });

      track.appendChild(item);
    });
  }


  function buildTicker() {
    let tickerBar = document.getElementById('mandi-ticker-bar');
    if (tickerBar) return;

    tickerBar = document.createElement('div');
    tickerBar.id = 'mandi-ticker-bar';
    // Hidden until a crop is selected by user
    tickerBar.className = 'ticker-wrapper ticker-hidden';

    const badge = document.createElement('div');
    badge.className = 'ticker-badge';
    badge.innerHTML = `
      <span class="live-dot"></span>
      <span id="ticker-badge-text">PRICES</span>
    `;

    const track = document.createElement('div');
    track.className = 'ticker-track';
    populateTrack(track, activeCrop);

    tickerBar.appendChild(badge);
    tickerBar.appendChild(track);

    const header = document.querySelector('header');
    if (header && header.nextSibling) {
      header.parentNode.insertBefore(tickerBar, header.nextSibling);
    } else {
      document.body.prepend(tickerBar);
    }
  }

  // Listen for user crop selection to unhide and refresh carousel
  window.addEventListener('cropSelected', (e) => {
    const crop = e.detail && e.detail.crop ? e.detail.crop : 'Onion';
    activeCrop = crop;

    const tickerBar = document.getElementById('mandi-ticker-bar');
    if (tickerBar) {
      tickerBar.classList.remove('ticker-hidden');
      tickerBar.style.display = 'flex';
      const track = tickerBar.querySelector('.ticker-track');
      if (track) populateTrack(track, crop);
      const badgeText = document.getElementById('ticker-badge-text');
      if (badgeText) badgeText.textContent = '…';
    }
  });

  window.addEventListener('mandiPricesUpdated', (e) => {
    const crop = e.detail && e.detail.crop ? e.detail.crop : activeCrop;
    const tickerBar = document.getElementById('mandi-ticker-bar');
    if (tickerBar && !tickerBar.classList.contains('ticker-hidden')) {
      const track = tickerBar.querySelector('.ticker-track');
      if (track) populateTrack(track, crop);
    }
  });

  document.addEventListener('languagechange', () => {
    const track = document.querySelector('.ticker-track');
    if (track) populateTrack(track, activeCrop);
  });

  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", buildTicker); } else { buildTicker(); }
})();
