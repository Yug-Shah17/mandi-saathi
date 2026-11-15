// Picker and ticker share the validated data client.
// Hybrid Mode: Defaults to all 6-12 district APMCs (for rich comparison),
// with one-click official Agmarknet live arrivals verification.
let loadSequence = 0;
let activePriceData = null;
let currentDataMode = 'demo'; // 'demo' (default 6-12 mandis) or 'live' (official API)
let currentMandiRecords = [];

// Populate dropdown elements
function populateLiveDropdown(selectEl, records, defaultIndex) {
  if (!selectEl) return;
  selectEl.innerHTML = "";
  records.forEach((r, idx) => {
    const opt = document.createElement("option");
    opt.value = idx;
    opt.textContent = `${r.market} (₹${r.modal_price}/Q · ${r.variety || "Standard"} · ${r.grade || "grade unknown"} · ${r.is_demo ? "DEMO" : r.arrival_date})`;
    opt.setAttribute("data-market", r.market);
    opt.setAttribute("data-price", r.modal_price);
    if (idx === defaultIndex) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

// Load data for a specific crop, update dropdowns and default input fields
async function loadMandiDataForCrop(crop, mode = null) {
  if (mode) currentDataMode = mode;
  const sequence = ++loadSequence;
  const liveStatus = document.getElementById("live-data-status");
  const selectA = document.getElementById("live-market-select-a");
  const selectB = document.getElementById("live-market-select-b");
  const modeDemoBtn = document.getElementById("mode-demo-btn");
  const fetchLiveBtn = document.getElementById("fetch-live-btn");

  if (modeDemoBtn && fetchLiveBtn) {
    if (currentDataMode === 'demo') {
      modeDemoBtn.style.background = "#065f46";
      modeDemoBtn.style.color = "#ffffff";
      modeDemoBtn.style.border = "none";
      fetchLiveBtn.style.background = "#f3f4f6";
      fetchLiveBtn.style.color = "#111827";
      fetchLiveBtn.style.border = "1px solid #d1d5db";
    } else {
      fetchLiveBtn.style.background = "#065f46";
      fetchLiveBtn.style.color = "#ffffff";
      fetchLiveBtn.style.border = "none";
      modeDemoBtn.style.background = "#f3f4f6";
      modeDemoBtn.style.color = "#111827";
      modeDemoBtn.style.border = "1px solid #d1d5db";
    }
  }

  if (liveStatus) {
    liveStatus.textContent = currentDataMode === 'live'
      ? `Connecting to official Agmarknet API for ${crop}...`
      : `Loading all-district demo benchmark mandis for ${crop}...`;
    liveStatus.hidden = false;
  }

  let result;
  if (currentDataMode === 'live') {
    result = await window.MandiData.get(crop, true);
  } else {
    result = await window.MandiData.getDemo(crop);
  }

  if (sequence !== loadSequence) return;
  activePriceData = result;
  currentMandiRecords = result.records || [];
  window.MandiData.setCurrent(result);

  if (liveStatus) {
    liveStatus.setAttribute('role', 'status');
    const desc = window.MandiData.describe(result);
    if (result.is_demo) {
      liveStatus.textContent = `📊 ${desc} — ${currentMandiRecords.length} APMCs across Nashik district.`;
      liveStatus.style.color = "#374151";
    } else {
      liveStatus.textContent = `🟢 ${desc} · Verified official API arrivals. (${currentMandiRecords.length} APMC yard(s) in Nashik filed daily returns today).`;
      liveStatus.style.color = "#047857";
    }
  }
  window.dispatchEvent(new CustomEvent('mandiPricesUpdated', { detail: { crop, data: result } }));

  if (selectA && selectB) {
    populateLiveDropdown(selectA, currentMandiRecords, 0);
    populateLiveDropdown(selectB, currentMandiRecords, Math.min(1, currentMandiRecords.length - 1));

    if (currentMandiRecords.length > 0) {
      const recA = currentMandiRecords[0];
      const nameA = document.getElementById("nameA");
      const priceA = document.getElementById("priceA");
      if (nameA) nameA.value = recA.market;
      if (priceA) priceA.value = recA.modal_price;
      if (nameA) nameA.dispatchEvent(new Event("input", { bubbles: true }));
    }

    if (currentMandiRecords.length > 1) {
      const recB = currentMandiRecords[1];
      const nameB = document.getElementById("nameB");
      const priceB = document.getElementById("priceB");
      if (nameB) nameB.value = recB.market;
      if (priceB) priceB.value = recB.modal_price;
      if (nameB) nameB.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
}

// Initialize listeners on DOM ready
document.addEventListener("DOMContentLoaded", function () {
  const fetchBtn = document.getElementById("fetch-live-btn");
  const modeDemoBtn = document.getElementById("mode-demo-btn");
  const selectA = document.getElementById("live-market-select-a");
  const selectB = document.getElementById("live-market-select-b");
  const applyBtn = document.getElementById("apply-live-btn");
  const cropInput = document.getElementById("crop");

  // Initial population with Onion in Demo benchmark mode (6-12 mandis)
  loadMandiDataForCrop(cropInput ? cropInput.value || "Onion" : "Onion", 'demo');

  document.addEventListener('languagechange', () => {
    const status = document.getElementById('live-data-status');
    if (status && activePriceData) status.textContent = window.MandiData.describe(activePriceData);
  });

  // Mode toggles
  if (modeDemoBtn) {
    modeDemoBtn.addEventListener("click", function () {
      const crop = cropInput ? cropInput.value.trim() || "Onion" : "Onion";
      loadMandiDataForCrop(crop, 'demo');
    });
  }

  if (fetchBtn) {
    fetchBtn.addEventListener("click", function () {
      const crop = cropInput ? cropInput.value.trim() || "Onion" : "Onion";
      loadMandiDataForCrop(crop, 'live');
    });
  }

  // Crop pills listeners
  const pills = document.querySelectorAll(".crop-pill");
  pills.forEach(function (pill) {
    pill.addEventListener("click", function () {
      pills.forEach(function (p) { p.classList.remove("active"); });
      pill.classList.add("active");
      const crop = pill.getAttribute("data-crop") || "Onion";

      // 1. Sync #crop text input
      if (cropInput) {
        cropInput.value = crop;
        cropInput.dispatchEvent(new Event("input", { bubbles: true }));
      }

      // 2. Unhide and refresh ticker carousel
      window.dispatchEvent(new CustomEvent("cropSelected", { detail: { crop: crop } }));

      // 3. Fetch and populate live mandi dropdowns & form values
      loadMandiDataForCrop(crop);
    });
  });

  // When Market A dropdown changes, auto-update form fields
  if (selectA) {
    selectA.addEventListener("change", function () {
      const idx = parseInt(selectA.value, 10);
      const rec = currentMandiRecords[idx];
      if (rec) {
        const nameA = document.getElementById("nameA");
        const priceA = document.getElementById("priceA");
        if (nameA) nameA.value = rec.market;
        if (priceA) priceA.value = rec.modal_price;
        if (nameA) nameA.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  }

  // When Market B dropdown changes, auto-update form fields
  if (selectB) {
    selectB.addEventListener("change", function () {
      const idx = parseInt(selectB.value, 10);
      const rec = currentMandiRecords[idx];
      if (rec) {
        const nameB = document.getElementById("nameB");
        const priceB = document.getElementById("priceB");
        if (nameB) nameB.value = rec.market;
        if (priceB) priceB.value = rec.modal_price;
        if (nameB) nameB.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  }

  // Also support the manual apply button if user clicks it
  if (applyBtn) {
    applyBtn.addEventListener("click", function () {
      if (selectA) selectA.dispatchEvent(new Event("change"));
      if (selectB) selectB.dispatchEvent(new Event("change"));
      const form = document.getElementById("comparison");
      if (form) form.dispatchEvent(new Event("submit", { cancelable: true }));
    });
  }
});
