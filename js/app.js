// ===== Покедекс: все поколения, пагинация, Shiny/Mega в карточке =====
const BASE = "https://pokeapi.co/api/v2";
const DEX_MAX = 1025;
const PAGE_SIZE = 49;
const ART = (id) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
const ART_SHINY = (id) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${id}.png`;
const PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='34' fill='none' stroke='%23cfd3da' stroke-width='6'/%3E%3Cline x1='16' y1='50' x2='84' y2='50' stroke='%23cfd3da' stroke-width='6'/%3E%3Ccircle cx='50' cy='50' r='10' fill='%23fff' stroke='%23cfd3da' stroke-width='6'/%3E%3C/svg%3E";

const EN_STATS = {
  hp: "HP", attack: "Attack", defense: "Defense",
  "special-attack": "Sp. Atk", "special-defense": "Sp. Def", speed: "Speed"
};
const TYPE_COLORS = {
  normal:"#A8A77A", fire:"#EE8130", water:"#6390F0", electric:"#F7D02C", grass:"#7AC74C",
  ice:"#96D9D6", fighting:"#C22E28", poison:"#A33EA1", ground:"#E2BF65", flying:"#A98FF3",
  psychic:"#F95587", bug:"#A6B91A", rock:"#B6A136", ghost:"#735797", dragon:"#6F35FC",
  dark:"#705746", steel:"#B7B7CE", fairy:"#D685AD"
};
const typeName = (t) => t.charAt(0).toUpperCase() + t.slice(1);

let all = [];                       // базовые {id, name, display}
const megaOf = new Map();           // baseId -> [{id, label}] (все мегаформы)
let activeType = "all";
let currentTypeSet = null;
let currentPage = 1;
const detailCache = new Map();
const typeCache = new Map();

const grid = document.getElementById("grid");
const statusEl = document.getElementById("status");
const emptyEl = document.getElementById("empty");
const pagerEl = document.getElementById("pager");
const searchEl = document.getElementById("search");
const filtersEl = document.getElementById("type-filters");
const modal = document.getElementById("modal");
const modalBody = document.getElementById("modal-body");

const idFromUrl = (url) => Number(url.split("/").filter(Boolean).pop());
const prettify = (name) => name.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
function megaLabel(name) {                       // "charizard-mega-x" -> "Mega X"
  const parts = name.split("-");
  const rest = parts.slice(parts.indexOf("mega") + 1).map((w) => w.toUpperCase()).join(" ");
  return "Mega" + (rest ? " " + rest : "");
}

// Хаотичный фон: россыпь плавающих покеболов
function pokeballSVG(color) {
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="46" fill="#fff" stroke="#141414" stroke-width="5"/>
    <path d="M4 50 A46 46 0 0 1 96 50 Z" fill="${color}"/>
    <line x1="6" y1="50" x2="94" y2="50" stroke="#141414" stroke-width="6"/>
    <circle cx="50" cy="50" r="13" fill="#fff" stroke="#141414" stroke-width="6"/>
  </svg>`;
}
function buildBackground() {
  const colors = ["#EF4040", "#3B82F6", "#F7D02C", "#22C55E", "#A855F7", "#EC4899", "#14B8A6", "#F97316"];
  const layer = document.createElement("div");
  layer.id = "bg";
  let html = "";
  for (let i = 0; i < 26; i++) {
    const size = 24 + Math.random() * 82;
    const dur = 8 + Math.random() * 15, delay = -Math.random() * 25, rot = Math.random() * 360;
    html += `<span class="pb" style="top:${Math.random() * 100}%;left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${dur}s;animation-delay:${delay}s;--rot:${rot}deg">${pokeballSVG(colors[i % colors.length])}</span>`;
  }
  layer.innerHTML = html;
  document.body.prepend(layer);
}

function getDetail(id) {
  if (!detailCache.has(id)) {
    detailCache.set(id, fetch(`${BASE}/pokemon/${id}`).then((r) => r.json()).catch(() => null));
  }
  return detailCache.get(id);
}

const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    io.unobserve(e.target);
    fillCardTypes(e.target);
  }
}, { rootMargin: "150px" });

async function fillCardTypes(card) {
  const d = await getDetail(Number(card.dataset.id));
  if (!d || !card.isConnected) return;
  const types = d.types.map((t) => t.type.name);
  const box = card.querySelector(".types");
  if (box) box.innerHTML = types.map(badge).join("");
  const tint = TYPE_COLORS[types[0]];
  if (tint) card.querySelector(".card__imgwrap").style.background = `linear-gradient(160deg, ${tint}22, ${tint}0f)`;
}

async function load() {
  try {
    const list = await (await fetch(`${BASE}/pokemon?limit=2000`)).json();
    const raw = list.results.map((r) => ({ id: idFromUrl(r.url), name: r.name }));
    all = raw.filter((p) => p.id <= DEX_MAX).map((p) => ({ ...p, display: prettify(p.name) })).sort((a, b) => a.id - b.id);
    // связь базовый -> мегаформа
    for (const m of raw.filter((p) => /-mega/.test(p.name))) {
      const base = all.find((p) => p.name === m.name.replace(/-mega.*/, ""));
      if (!base) continue;
      if (!megaOf.has(base.id)) megaOf.set(base.id, []);
      megaOf.get(base.id).push({ id: m.id, label: megaLabel(m.name) });
    }
    statusEl.hidden = true;
    buildFilters();
    render();
  } catch (e) {
    statusEl.textContent = "Не удалось загрузить данные. Проверьте интернет и обновите страницу.";
  }
}

function buildFilters() {
  const types = ["all", ...Object.keys(TYPE_COLORS).sort()];
  filtersEl.innerHTML = "";
  for (const t of types) {
    const btn = document.createElement("button");
    btn.className = "chip" + (t === "all" ? " is-active" : "");
    btn.textContent = t === "all" ? "All" : typeName(t);
    btn.addEventListener("click", () => setType(t, btn));
    filtersEl.appendChild(btn);
  }
}

async function setType(t, btn) {
  activeType = t;
  [...filtersEl.children].forEach((c) => { c.classList.remove("is-active"); c.style.background = "#fff"; });
  btn.classList.add("is-active");
  if (t !== "all") btn.style.background = TYPE_COLORS[t];

  if (t !== "all" && !typeCache.has(t)) {
    statusEl.hidden = false; statusEl.textContent = "Фильтруем…";
    try {
      const data = await (await fetch(`${BASE}/type/${t}`)).json();
      typeCache.set(t, new Set(data.pokemon.map((x) => idFromUrl(x.pokemon.url))));
    } catch { typeCache.set(t, new Set()); }
    statusEl.hidden = true;
  }
  currentTypeSet = t === "all" ? null : typeCache.get(t);
  currentPage = 1;
  render();
}

function badge(t) {
  return `<span class="type-badge" style="background:${TYPE_COLORS[t] || "#777"}">${typeName(t)}</span>`;
}

function filteredItems() {
  const q = searchEl.value.trim().toLowerCase();
  return all.filter((p) => {
    const matchType = activeType === "all" || (currentTypeSet && currentTypeSet.has(p.id));
    const matchQ = !q || p.name.includes(q) || String(p.id) === q || String(p.id).padStart(4, "0") === q;
    return matchType && matchQ;
  });
}

function render() {
  const items = filteredItems();
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);
  const pageItems = items.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  emptyEl.hidden = items.length !== 0;
  grid.innerHTML = pageItems.map(cardHTML).join("");
  grid.querySelectorAll(".card").forEach((el) => {
    io.observe(el);
    el.addEventListener("click", () => openModal(Number(el.dataset.id)));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openModal(Number(el.dataset.id)); }
    });
  });
  renderPager(totalPages);
}

function renderPager(totalPages) {
  if (totalPages <= 1) { pagerEl.innerHTML = ""; return; }
  const want = new Set([1, totalPages, currentPage, currentPage - 1, currentPage + 1]);
  const list = [...want].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  let html = `<button data-p="${currentPage - 1}" ${currentPage === 1 ? "disabled" : ""} aria-label="Назад">←</button>`;
  let prev = 0;
  for (const n of list) {
    if (n - prev > 1) html += `<span class="pager__dots">…</span>`;
    html += `<button data-p="${n}" class="${n === currentPage ? "is-current" : ""}">${n}</button>`;
    prev = n;
  }
  html += `<button data-p="${currentPage + 1}" ${currentPage === totalPages ? "disabled" : ""} aria-label="Вперёд">→</button>`;
  pagerEl.innerHTML = html;
  pagerEl.querySelectorAll("button[data-p]").forEach((b) => {
    b.addEventListener("click", () => {
      const p = Number(b.dataset.p);
      if (p >= 1 && p <= totalPages && p !== currentPage) { currentPage = p; render(); window.scrollTo({ top: 0, behavior: "smooth" }); }
    });
  });
}

function cardHTML(p) {
  return `
    <article class="card" data-id="${p.id}" tabindex="0">
      <span class="card__num">#${String(p.id).padStart(4, "0")}</span>
      <div class="card__imgwrap">
        <img src="${ART(p.id)}" data-id="${p.id}" alt="${p.display}" loading="lazy">
      </div>
      <h3 class="card__name">${p.display}</h3>
      <div class="types"></div>
    </article>`;
}

async function openModal(baseId) {
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  const megas = megaOf.get(baseId) || [];
  let activeMega = null;   // id активной мегаформы или null (базовая)
  let shinyOn = false;
  modalBody.innerHTML = `<div class="m-hero" style="background:#e5e7eb"><div class="m-hero__name" style="color:#6b7280">Загрузка…</div></div>`;
  await paint();

  async function paint() {
    const id = activeMega || baseId;
    const d = await getDetail(id);
    if (!d) { modalBody.innerHTML = `<div class="m-body"><p class="status">Не удалось загрузить.</p></div>`; return; }
    const types = d.types.map((t) => t.type.name);
    const tint = TYPE_COLORS[types[0]] || "#777";
    const src = shinyOn ? ART_SHINY(id) : ART(id);
    const num = activeMega ? megas.find((m) => m.id === activeMega).label.toUpperCase() : "#" + String(baseId).padStart(4, "0");
    const stats = d.stats.map((s) => {
      const pct = Math.min(100, Math.round((s.base_stat / 200) * 100));
      return `
        <div class="stat">
          <span class="stat__label">${EN_STATS[s.stat.name] || s.stat.name}</span>
          <span class="stat__val">${s.base_stat}</span>
          <span class="stat__bar"><span class="stat__fill" style="width:0%;background:${tint}" data-w="${pct}"></span></span>
        </div>`;
    }).join("");
    const megaBtns = megas.map((m) =>
      `<button class="m-toggle m-toggle--mega${activeMega === m.id ? " is-on" : ""}" data-mega="${m.id}" type="button">${m.label}</button>`
    ).join("");

    modalBody.innerHTML = `
      <div class="m-hero" style="background:linear-gradient(160deg, ${tint}, ${tint}cc)">
        <div class="m-hero__num">${num}${shinyOn ? " · ✨" : ""}</div>
        <div class="m-hero__name">${prettify(d.name)}</div>
        <img src="${src}" data-id="${id}" alt="${d.name}">
        <div class="types">${types.map(badge).join("")}</div>
        <div class="m-actions">
          <button class="m-toggle m-toggle--shiny${shinyOn ? " is-on" : ""}" id="m-shiny" type="button">Shiny</button>
          ${megaBtns}
        </div>
      </div>
      <div class="m-body">
        <div class="m-facts">
          <div class="m-fact"><b>${d.height / 10} m</b><span>Height</span></div>
          <div class="m-fact"><b>${d.weight / 10} kg</b><span>Weight</span></div>
        </div>
        <p class="m-sec-title">Stats</p>
        ${stats}
        <p class="m-sec-title" style="margin-top:18px">Abilities</p>
        <div class="abilities">${d.abilities.map((a) => `<span class="ability">${prettify(a.ability.name)}</span>`).join("")}</div>
      </div>`;

    requestAnimationFrame(() => {
      modalBody.querySelectorAll(".stat__fill").forEach((f) => { f.style.width = f.dataset.w + "%"; });
    });
    modalBody.querySelector("#m-shiny").addEventListener("click", () => { shinyOn = !shinyOn; paint(); });
    modalBody.querySelectorAll("[data-mega]").forEach((b) => b.addEventListener("click", () => {
      const mid = Number(b.dataset.mega);
      activeMega = activeMega === mid ? null : mid;
      paint();
    }));
  }
}

function closeModal() {
  modal.hidden = true;
  document.body.style.overflow = "";
}

// Резервная картинка: shiny → обычная → заглушка
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!img || img.tagName !== "IMG" || !img.dataset.id) return;
  if (img.src.includes("/shiny/")) img.src = ART(img.dataset.id);
  else if (!img.dataset.ph) { img.dataset.ph = "1"; img.src = PLACEHOLDER; }
}, true);

let searchTimer;
searchEl.addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { currentPage = 1; render(); }, 130); });
modal.addEventListener("click", (e) => { if (e.target.dataset.close !== undefined) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

buildBackground();
load();
