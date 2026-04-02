/* ── List Photo Cart App — frontend ── */

const API = "";          // same origin
let currentSession = null;   // full session object from backend
let selectedItems = {};      // key -> {asin, product_name, product_image, price}

// ── Tab navigation ──────────────────────────────────────────────────────────

document.querySelectorAll(".nav-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".nav-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    const target = tab.dataset.tab;
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("visible"));
    const panel = document.getElementById(target);
    if (panel) panel.classList.add("visible");

    if (target === "prefs-section") loadPreferences();
  });
});

// ── Setup ────────────────────────────────────────────────────────────────────

document.getElementById("btn-login-amazon")?.addEventListener("click", async () => {
  toast("Opening Amazon login in browser…", "info");
  const res = await apiFetch("/api/setup/login", "POST", {});
  if (res.success) {
    toast("Logged in to Amazon!", "success");
  } else {
    toast("Login may be incomplete — complete any 2-FA in the browser.", "error");
  }
});

document.getElementById("btn-sync-history")?.addEventListener("click", async () => {
  toast("Syncing order history… this may take a minute.", "info");
  const btn = document.getElementById("btn-sync-history");
  btn.disabled = true;
  try {
    const res = await apiFetch("/api/setup/sync-history", "POST", {});
    toast(`Synced ${res.synced} past items!`, "success");
  } catch (e) {
    toast("Sync failed: " + e.message, "error");
  } finally {
    btn.disabled = false;
  }
});

// ── Upload ───────────────────────────────────────────────────────────────────

const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");
const previewWrap = document.getElementById("preview-wrap");
const previewImg = document.getElementById("preview-img");
const btnProcess = document.getElementById("btn-process");
const btnClear = document.getElementById("btn-clear");

let chosenFile = null;

dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
dropZone.addEventListener("drop", e => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  const f = e.dataTransfer.files[0];
  if (f) setFile(f);
});

fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) setFile(fileInput.files[0]);
});

function setFile(f) {
  if (!f.type.startsWith("image/")) { toast("Please choose an image file.", "error"); return; }
  chosenFile = f;
  const url = URL.createObjectURL(f);
  previewImg.src = url;
  previewWrap.classList.add("visible");
  btnProcess.disabled = false;
  if (btnClear) btnClear.disabled = false;
}

btnClear?.addEventListener("click", () => {
  chosenFile = null;
  fileInput.value = "";
  previewWrap.classList.remove("visible");
  previewImg.src = "";
  btnProcess.disabled = true;
  hideSection("items-section");
  hideSection("progress-section");
  currentSession = null;
  selectedItems = {};
});

btnProcess?.addEventListener("click", processImage);

async function processImage() {
  if (!chosenFile) return;
  btnProcess.disabled = true;
  btnProcess.textContent = "Analyzing…";

  try {
    const fd = new FormData();
    fd.append("file", chosenFile);
    const res = await fetch(`${API}/api/upload`, { method: "POST", body: fd });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `HTTP ${res.status}`);
    }
    currentSession = await res.json();
    renderItemsSection(currentSession);
    showSection("items-section");
    toast(`Found ${currentSession.items.length} items.`);
  } catch (e) {
    toast("Error: " + e.message, "error");
  } finally {
    btnProcess.disabled = false;
    btnProcess.textContent = "Process List";
  }
}

// ── Items section ─────────────────────────────────────────────────────────────

function renderItemsSection(session) {
  const items = session.items;
  const autoCount = items.filter(i => i.status === "auto").length;
  const selCount = items.filter(i => i.status === "needs_selection").length;

  document.getElementById("badge-total").textContent = `${items.length} items`;
  document.getElementById("badge-auto").textContent = `${autoCount} auto-matched`;
  document.getElementById("badge-sel").textContent = `${selCount} need selection`;

  const list = document.getElementById("items-list");
  list.innerHTML = "";

  items.forEach((item, idx) => {
    const card = buildItemCard(item, idx);
    list.appendChild(card);
  });

  // Auto-search for items that need selection
  items.forEach((item, idx) => {
    if (item.status === "needs_selection") {
      searchForItem(item, idx);
    }
  });
}

function buildItemCard(item, idx) {
  const card = document.createElement("div");
  card.className = "item-card";
  card.id = `item-card-${idx}`;

  const isAuto = item.status === "auto";
  const icon = isAuto ? "✅" : "🔍";
  const qtyLabel = item.quantity > 1 ? ` ×${item.quantity}` : "";
  const notes = item.notes ? `<span class="item-notes"> — ${escHtml(item.notes)}</span>` : "";

  card.innerHTML = `
    <div class="item-card-header">
      <span class="item-status-icon" id="icon-${idx}">${icon}</span>
      <span class="item-name">${escHtml(item.name)}</span>
      ${qtyLabel ? `<span class="item-qty">${qtyLabel}</span>` : ""}
      ${notes}
    </div>
    <div id="item-body-${idx}"></div>
  `;

  const body = card.querySelector(`#item-body-${idx}`);

  if (isAuto) {
    renderAutoProduct(body, item, idx);
  } else {
    renderSelectionArea(body, item, idx);
  }

  return card;
}

function renderAutoProduct(container, item, idx) {
  const img = item.product_image
    ? `<img src="${escHtml(item.product_image)}" alt="" onerror="this.style.display='none'">`
    : `<div style="width:48px;height:48px;background:#f1f5f9;border-radius:4px;"></div>`;

  container.innerHTML = `
    <div class="auto-product">
      ${img}
      <span class="auto-product-name">${escHtml(item.product_name || "—")}</span>
      ${item.price ? `<span class="auto-product-price">${escHtml(item.price)}</span>` : ""}
      <button class="btn-secondary btn-sm btn-change" onclick="changeProduct(${idx})">Change</button>
    </div>
  `;
  // Pre-fill selectedItems
  if (item.asin) {
    selectedItems[item.key] = {
      asin: item.asin,
      product_name: item.product_name || "",
      product_image: item.product_image || "",
      price: item.price || "",
    };
  }
}

function renderSelectionArea(container, item, idx) {
  container.innerHTML = `
    <div class="selection-area" id="sel-${idx}">
      <div class="search-row">
        <input type="text" id="search-input-${idx}"
               value="${escHtml(item.notes ? item.name + " " + item.notes : item.name)}"
               placeholder="Search term…">
        <button class="btn-secondary btn-sm" onclick="searchForItemManual(${idx})">Search</button>
      </div>
      <div class="search-results" id="results-${idx}">
        <div class="searching-spinner">🔍 Searching…</div>
      </div>
    </div>
  `;
}

async function searchForItem(item, idx) {
  const query = item.notes ? `${item.name} ${item.notes}` : item.name;
  await runSearch(idx, query, item.key);
}

async function searchForItemManual(idx) {
  const input = document.getElementById(`search-input-${idx}`);
  const key = currentSession.items[idx].key;
  await runSearch(idx, input.value.trim(), key);
}

async function runSearch(idx, query, key) {
  const resultsEl = document.getElementById(`results-${idx}`);
  if (!resultsEl) return;
  resultsEl.innerHTML = `<div class="searching-spinner">🔍 Searching Amazon…</div>`;

  try {
    const data = await apiFetch("/api/search", "POST", {
      query,
      session_id: currentSession?.session_id,
    });
    renderSearchResults(resultsEl, data.results, key, idx);
  } catch (e) {
    resultsEl.innerHTML = `<div class="searching-spinner" style="color:var(--danger)">Search failed: ${escHtml(e.message)}</div>`;
  }
}

function renderSearchResults(container, results, key, idx) {
  if (!results || results.length === 0) {
    container.innerHTML = `<div class="searching-spinner">No results found. Try a different search term.</div>`;
    return;
  }

  container.innerHTML = "";
  results.forEach(r => {
    const opt = document.createElement("label");
    opt.className = "result-option";
    opt.dataset.asin = r.asin;
    opt.dataset.key = key;
    opt.innerHTML = `
      <input type="radio" name="item-${idx}" value="${escHtml(r.asin)}">
      <img src="${escHtml(r.image)}" alt="" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 1 1%22/>'">
      <div class="result-info">
        <div class="result-name" title="${escHtml(r.name)}">${escHtml(r.name)}</div>
        <div class="result-price">${r.price || ""}</div>
      </div>
    `;
    opt.addEventListener("click", () => {
      container.querySelectorAll(".result-option").forEach(o => o.classList.remove("selected"));
      opt.classList.add("selected");
      opt.querySelector("input").checked = true;
      selectedItems[key] = {
        asin: r.asin,
        product_name: r.name,
        product_image: r.image,
        price: r.price,
      };
      document.getElementById(`icon-${idx}`).textContent = "✅";
    });
    container.appendChild(opt);
  });
}

function changeProduct(idx) {
  const item = currentSession.items[idx];
  const body = document.getElementById(`item-body-${idx}`);
  renderSelectionArea(body, item, idx);
  document.getElementById(`icon-${idx}`).textContent = "🔍";
  delete selectedItems[item.key];
  searchForItem(item, idx);
}

// ── Add to cart ───────────────────────────────────────────────────────────────

document.getElementById("btn-add-cart")?.addEventListener("click", async () => {
  if (!currentSession) return;

  const items = currentSession.items;
  const unselected = items.filter(
    i => i.status === "needs_selection" && !selectedItems[i.key]
  );
  if (unselected.length > 0) {
    toast(
      `Please select a product for: ${unselected.map(i => i.name).join(", ")}`,
      "error"
    );
    return;
  }

  // Build choices list
  const choices = items.map(item => ({
    key: item.key,
    name: item.name,
    quantity: item.quantity,
    asin: (selectedItems[item.key] || {}).asin || item.asin || "",
    product_name: (selectedItems[item.key] || {}).product_name || item.product_name || "",
    product_image: (selectedItems[item.key] || {}).product_image || item.product_image || "",
    price: (selectedItems[item.key] || {}).price || item.price || "",
    save_preference: true,
  })).filter(c => c.asin);

  if (choices.length === 0) {
    toast("No items with a selected product to add.", "error");
    return;
  }

  try {
    await apiFetch("/api/confirm", "POST", {
      session_id: currentSession.session_id,
      choices,
    });
    showSection("progress-section");
    startProgressStream(currentSession.session_id, items.length);
  } catch (e) {
    toast("Failed to start cart addition: " + e.message, "error");
  }
});

function startProgressStream(sessionId, total) {
  const progressBar = document.getElementById("progress-bar");
  const progressLog = document.getElementById("progress-log");
  progressLog.innerHTML = "";

  let done = 0;

  const es = new EventSource(`${API}/api/cart-progress/${sessionId}`);
  es.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.type === "item_start") {
      appendLog(progressLog, `Adding: ${msg.name}…`, "log-info");
    } else if (msg.type === "item") {
      done++;
      progressBar.style.width = `${Math.round((done / total) * 100)}%`;
      if (msg.success) {
        appendLog(progressLog, `✅ ${msg.name}`, "log-ok");
      } else {
        appendLog(progressLog, `❌ ${msg.name} — ${msg.error}`, "log-fail");
      }
    } else if (msg.type === "done") {
      es.close();
      progressBar.style.width = "100%";
      appendLog(progressLog, `\nDone! ${msg.added}/${msg.total} items added to cart.`, "log-ok");
      toast(`${msg.added} items added to your Whole Foods cart!`, "success");
      document.getElementById("btn-open-cart").style.display = "inline-block";
    } else if (msg.type === "error") {
      es.close();
      appendLog(progressLog, `Error: ${msg.message}`, "log-fail");
      toast("Cart error: " + msg.message, "error");
    } else if (msg.type === "already_done") {
      es.close();
      progressBar.style.width = "100%";
      appendLog(progressLog, "Items were already added to cart.", "log-ok");
    }
  };
  es.onerror = () => {
    es.close();
    toast("Connection to server lost.", "error");
  };
}

function appendLog(el, text, cls) {
  const line = document.createElement("div");
  line.className = `log-line ${cls}`;
  line.textContent = text;
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}

document.getElementById("btn-open-cart")?.addEventListener("click", () => {
  window.open("https://www.amazon.com/gp/cart/view.html", "_blank");
});

document.getElementById("btn-new-list")?.addEventListener("click", () => {
  hideSection("progress-section");
  hideSection("items-section");
  previewWrap.classList.remove("visible");
  chosenFile = null;
  fileInput.value = "";
  currentSession = null;
  selectedItems = {};
  btnProcess.disabled = true;
  btnProcess.textContent = "Process List";
  document.getElementById("progress-bar").style.width = "0%";
  document.getElementById("progress-log").innerHTML = "";
  document.getElementById("btn-open-cart").style.display = "none";
});

// ── Preferences manager ───────────────────────────────────────────────────────

async function loadPreferences() {
  const list = document.getElementById("prefs-list");
  list.innerHTML = "<div style='color:var(--muted);font-size:.88rem;'>Loading…</div>";
  try {
    const data = await apiFetch("/api/preferences", "GET");
    const prefs = data.preferences;
    if (prefs.length === 0) {
      list.innerHTML = "<div style='color:var(--muted);font-size:.88rem;'>No saved preferences yet.</div>";
      return;
    }
    list.innerHTML = "";
    prefs.forEach(p => {
      const row = document.createElement("div");
      row.className = "pref-row";
      row.innerHTML = `
        <span class="pref-key">${escHtml(p.item_key)}</span>
        <span class="pref-product">${escHtml(p.product_name)}</span>
        <button class="btn-danger btn-sm" onclick="deletePreference('${escHtml(p.item_key)}', this)">Delete</button>
      `;
      list.appendChild(row);
    });
  } catch (e) {
    list.innerHTML = `<div style='color:var(--danger)'>Failed to load: ${escHtml(e.message)}</div>`;
  }
}

async function deletePreference(key, btn) {
  btn.disabled = true;
  try {
    await apiFetch(`/api/preferences/${encodeURIComponent(key)}`, "DELETE");
    btn.closest(".pref-row").remove();
    toast("Preference deleted.", "success");
  } catch (e) {
    toast("Delete failed: " + e.message, "error");
    btn.disabled = false;
  }
}

// ── Utilities ─────────────────────────────────────────────────────────────────

async function apiFetch(path, method = "GET", body = undefined) {
  const opts = {
    method,
    headers: body && method !== "GET" ? { "Content-Type": "application/json" } : {},
  };
  if (body !== undefined && method !== "GET") opts.body = JSON.stringify(body);
  const res = await fetch(`${API}${path}`, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  if (res.status === 204) return {};
  return res.json();
}

function showSection(id) {
  document.getElementById(id)?.classList.add("visible");
}
function hideSection(id) {
  document.getElementById(id)?.classList.remove("visible");
}

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let toastTimer;
function toast(msg, type = "") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = "show" + (type ? ` ${type}` : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ""; }, 4000);
}

// ── Init ──────────────────────────────────────────────────────────────────────

(async () => {
  try {
    await apiFetch("/api/health");
  } catch (e) {
    toast("Cannot reach backend — is the server running?", "error");
  }
})();
