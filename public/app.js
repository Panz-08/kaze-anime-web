const $ = (s) => document.querySelector(s), app = $("#app");
const API = "";

// Daftar ini hanya cadangan. Saat halaman dimuat, daftar asli diambil dari
// /api/v1/providers supaya provider baru otomatis muncul di pemilih sumber.
const FALLBACK_PROVIDERS = [
  { id: "otakudesu", name: "Otakudesu" },
  { id: "kuramanime", name: "Kuramanime" },
  { id: "animeku", name: "AnimeKu" }
];

// Endpoint yang belum didukung tiap provider. Yang tidak tercantum di sini
// dianggap didukung. Batas ini juga ditegakkan di API (501
// PROVIDER_UNSUPPORTED), jadi tampilan hanya menyembunyikan menu yang pasti
// tidak berguna.
const LIMITS = {
  otakudesu: {},
  kuramanime: { schedule: "Jadwal rilis", directory: "Direktori A–Z" },
  animeku: { schedule: "Jadwal rilis", directory: "Direktori A–Z", genres: "Daftar genre" }
};

const NAV_FEATURE = {
  home: null,
  ongoing: null,
  completed: null,
  schedule: "schedule",
  genres: "genres",
  directory: "directory"
};

const PROVIDER_KEY = "kaze.provider";

let providers = FALLBACK_PROVIDERS.slice();
let provider = "otakudesu";
try {
  const saved = localStorage.getItem(PROVIDER_KEY);
  if (saved) provider = saved;
} catch {}
if (!FALLBACK_PROVIDERS.some((p) => p.id === provider)) provider = "otakudesu";

let currentPage = 1, currentGenre = null, currentNav = "home", lastSearch = "";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function providerLabel(id = provider) {
  return providers.find((p) => p.id === id)?.name || id;
}

function providerBase() {
  return `/api/v1/${encodeURIComponent(provider)}`;
}

function limitOf(feature) {
  return feature ? LIMITS[provider]?.[feature] || null : null;
}

function providerSupports(feature) {
  return !limitOf(feature);
}

async function api(path, opts = {}) {
  const response = await fetch(API + path, opts);
  let body = {};
  try { body = await response.json(); } catch {}
  if (!response.ok || body.success === false) {
    const error = new Error(body.message || `HTTP ${response.status}`);
    error.code = body?.error?.code || `HTTP_${response.status}`;
    error.status = response.status;
    throw error;
  }
  return body;
}

function dataOf(j) { return j?.data ?? j; }

function itemsOf(j) {
  const d = dataOf(j);
  if (Array.isArray(d)) return d;
  for (const k of ["items", "results", "anime", "ongoing", "completed", "genres", "schedule", "groups"]) {
    if (Array.isArray(d?.[k])) return d[k];
  }
  return [];
}

function posterCard(a) {
  const title = a.title || a.name || "Anime";
  return `<article class="card" data-anime="${esc(a.id)}"><img class="poster" loading="lazy" src="${esc(a.poster || "")}" onerror="this.outerHTML='<div class=&quot;poster poster-placeholder&quot;>風</div>'"><h3>${esc(title)}</h3><div class="meta">${esc(a.episode || a.totalEpisodes || a.status || a.score || "Anime")}</div></article>`;
}

function grid(items) {
  return items.length ? items.map(posterCard).join("") : `<div class="empty">Belum ada data untuk ditampilkan.</div>`;
}

function pageShell(kicker, title, body) {
  app.innerHTML = `<section class="page-wrap"><div class="eyebrow">${esc(kicker)} · ${esc(providerLabel().toUpperCase())}</div><h1 class="page-title">${title}</h1>${body}</section>`;
}

function providerSwitchLinks() {
  return providers
    .filter((p) => p.id !== provider)
    .map((p) => `<button class="chip" data-provider="${esc(p.id)}">Coba ${esc(p.name || p.id)}</button>`)
    .join("");
}

function showError(err) {
  const old = $("#errorBox");
  if (old) old.remove();
  const code = err.code || "";
  const hints = {
    SOURCE_BLOCKED: "Sumber menolak IP server ini. Coba provider lain di bawah.",
    PROVIDER_UNSUPPORTED: "Fitur ini belum ada di provider yang sedang dipakai.",
    UNAVAILABLE: "API sedang belum siap. Coba lagi beberapa saat lagi.",
    NOT_FOUND: "Data yang diminta tidak ada di sumber ini."
  };
  const el = document.createElement("div");
  el.id = "errorBox";
  el.className = "error";
  const canSwitch = code === "SOURCE_BLOCKED" || code === "NOT_FOUND";
  el.innerHTML = `<b>${esc(err.message || String(err))}</b>${code ? `<span class="error-code">${esc(code)}</span>` : ""}${hints[code] ? `<span class="error-hint">${esc(hints[code])}</span>` : ""}${canSwitch ? `<span class="toolbar error-actions">${providerSwitchLinks()}</span>` : ""}`;
  app.prepend(el);
}

function notice(title, message) {
  app.innerHTML = `<section class="page-wrap"><div class="eyebrow">INFORMASI · ${esc(providerLabel().toUpperCase())}</div><h1 class="page-title">${esc(title)}</h1><div class="empty">${message}</div></section>`;
}

async function health() {
  const el = $("#statusText");
  try {
    await api("/api/health");
    if (el) el.textContent = `API terhubung · ${providerLabel()}`;
  } catch {
    if (el) el.textContent = "API tidak terhubung";
  }
}

async function loadProviders() {
  try {
    const body = await api("/api/v1/providers");
    const list = (body.providers || body.data?.providers || []).filter((p) => p && p.id);
    if (list.length) {
      const known = FALLBACK_PROVIDERS.map((fallback) => {
        const found = list.find((p) => String(p.id) === fallback.id);
        return found ? { id: String(found.id), name: found.name || fallback.name } : fallback;
      });
      const extra = list
        .filter((p) => !FALLBACK_PROVIDERS.some((f) => f.id === String(p.id)))
        .map((p) => ({ id: String(p.id), name: p.name || String(p.id) }));
      providers = known.concat(extra);
    }
  } catch {
    // Tetap pakai daftar cadangan kalau endpoint provider tidak bisa dihubungi.
  }
  if (!providers.some((p) => p.id === provider)) provider = providers[0]?.id || "otakudesu";
  renderProviderOptions();
  syncNav();
}

function renderProviderOptions() {
  const select = $("#providerSelect");
  if (!select) return;
  select.innerHTML = providers.map((p) => `<option value="${esc(p.id)}">${esc(p.name || p.id)}</option>`).join("");
  select.value = provider;
}

function syncNav() {
  document.querySelectorAll(".nav-item").forEach((button) => {
    const limit = limitOf(NAV_FEATURE[button.dataset.nav]);
    button.disabled = Boolean(limit);
    button.classList.toggle("disabled", Boolean(limit));
    button.title = limit ? `${limit} belum tersedia di ${providerLabel()}` : "";
  });
  const status = $("#statusText");
  if (status && status.textContent.startsWith("API terhubung")) {
    status.textContent = `API terhubung · ${providerLabel()}`;
  }
}

function setProvider(id) {
  if (id === provider || !providers.some((p) => p.id === id)) return;
  provider = id;
  try { localStorage.setItem(PROVIDER_KEY, id); } catch {}
  renderProviderOptions();
  syncNav();
  currentGenre = null;
  currentPage = 1;
  if (currentNav === "search" && lastSearch) {
    search(lastSearch);
  } else if (["home", "ongoing", "completed", "schedule", "genres", "directory"].includes(currentNav)) {
    navigate(currentNav);
  } else {
    // ID anime/episode berbeda antar provider, jadi jangan diteruskan.
    navigate("home");
  }
}

async function home() {
  currentNav = "home";
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.toggle("active", x.dataset.nav === "home"));
  app.innerHTML = `<section class="hero"><div class="hero-copy"><div class="eyebrow"><i></i> ANIME DISCOVERY · ${esc(providerLabel().toUpperCase())}</div><h1>Temukan cerita<br>yang <em>berarti.</em></h1><p>Jelajahi anime favoritmu, ikuti episode terbaru, dan temukan tontonan berikutnya.</p><div class="hero-actions"><button class="btn primary" data-nav="ongoing">Jelajahi anime ↗</button><button class="btn ghost" data-nav="schedule">Lihat jadwal</button></div></div><div class="hero-art"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="hero-symbol">風</div><div class="hero-caption">YOUR NEXT<br>FAVORITE STORY</div></div></section><section class="content-section"><div class="section-head"><div><div class="eyebrow">SEDANG TAYANG</div><h2>Ongoing anime</h2></div><button class="text-link" data-nav="ongoing">Lihat semua ↗</button></div><div class="grid" id="ongoingGrid"><div class="loading">Memuat katalog...</div></div></section><section class="content-section"><div class="section-head"><div><div class="eyebrow">SELESAI TAYANG</div><h2>Completed anime</h2></div><button class="text-link" data-nav="completed">Lihat semua ↗</button></div><div class="grid" id="completedGrid"><div class="loading">Memuat katalog...</div></div></section><footer><span class="brand small"><span class="brand-mark">K</span>KAZE</span><span>Antarmuka komunitas Kaze Anime API · sumber ${esc(providerLabel())}.</span><span class="footer-status"><i></i><b id="statusText">Menghubungkan API</b></span></footer>`;
  try {
    const body = await api(`${providerBase()}/home`);
    const data = dataOf(body);
    $("#ongoingGrid").innerHTML = grid(data.ongoing || []);
    $("#completedGrid").innerHTML = grid(data.completed || []);
  } catch (error) {
    const extra = error.code === "SOURCE_BLOCKED"
      ? `<span class="error-hint">Coba provider lain:</span><div class="toolbar error-actions">${providerSwitchLinks()}</div>`
      : "";
    $("#ongoingGrid").innerHTML = `<div class="error"><b>${esc(error.message)}</b><span class="error-code">${esc(error.code || "")}</span>${extra}</div>`;
    $("#completedGrid").innerHTML = `<div class="empty">Data tidak tersedia dari ${esc(providerLabel())}.</div>`;
  }
  health();
}

async function listing(type, page = 1) {
  currentNav = type;
  currentPage = page;
  const names = { ongoing: "Anime Ongoing", completed: "Anime Completed" };
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.toggle("active", x.dataset.nav === type));
  pageShell("KATALOG", names[type], `<div class="grid"><div class="loading">Memuat...</div></div><div class="toolbar" id="pagination"></div>`);
  try {
    const body = await api(`${providerBase()}/${type}?page=${page}`);
    const data = dataOf(body);
    $(".grid").innerHTML = grid(itemsOf(body));
    const pagination = body.meta?.pagination || data.pagination;
    if (pagination) {
      $("#pagination").innerHTML = `<button class="chip" ${!pagination.hasPrevPage ? "disabled" : ""} data-page="${pagination.prevPage}">← Sebelumnya</button><span class="chip">Halaman ${pagination.currentPage} / ${pagination.totalPages}</span><button class="chip" ${!pagination.hasNextPage ? "disabled" : ""} data-page="${pagination.nextPage}">Selanjutnya →</button>`;
    }
  } catch (error) {
    showError(error);
  }
}

async function search(q) {
  currentNav = "search";
  lastSearch = q;
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.remove("active"));
  pageShell("PENCARIAN", `Hasil untuk “${esc(q)}”`, `<div class="grid"><div class="loading">Mencari anime...</div></div>`);
  try {
    const body = await api(`${providerBase()}/search?q=${encodeURIComponent(q)}`);
    $(".grid").innerHTML = grid(itemsOf(body));
  } catch (error) {
    showError(error);
  }
}

async function genres() {
  currentNav = "genres";
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.toggle("active", x.dataset.nav === "genres"));
  if (!providerSupports("genres")) {
    notice("Daftar genre belum tersedia", `Provider <b>${esc(providerLabel())}</b> belum punya endpoint daftar genre. Genre masih bisa dibuka dari halaman detail anime, atau pilih provider lain di menu sumber.`);
    return;
  }
  pageShell("JELAJAHI", "Pilih genre", `<div class="toolbar"><span class="loading">Memuat genre...</span></div><div class="grid" id="genreResults"></div>`);
  try {
    const body = await api(`${providerBase()}/genres`);
    const list = itemsOf(body);
    $(".toolbar").innerHTML = list.map((g) => `<button class="chip" data-genre="${esc(g.id)}">${esc(g.title)}</button>`).join("") || "Genre kosong";
  } catch (error) {
    showError(error);
  }
}

async function genre(id, title, page = 1) {
  currentNav = "genre";
  currentGenre = { id, title };
  pageShell("GENRE", esc(title), `<div class="grid"><div class="loading">Memuat anime...</div></div><div class="toolbar" id="pagination"></div>`);
  try {
    const body = await api(`${providerBase()}/genres/${encodeURIComponent(id)}?page=${page}`);
    $(".grid").innerHTML = grid(itemsOf(body));
    const pagination = body.meta?.pagination;
    if (pagination) {
      $("#pagination").innerHTML = `<button class="chip" data-genre-page="${pagination.prevPage}" ${!pagination.hasPrevPage ? "disabled" : ""}>←</button><span class="chip">${pagination.currentPage} / ${pagination.totalPages}</span><button class="chip" data-genre-page="${pagination.nextPage}" ${!pagination.hasNextPage ? "disabled" : ""}>→</button>`;
    }
  } catch (error) {
    showError(error);
  }
}

async function schedule() {
  currentNav = "schedule";
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.toggle("active", x.dataset.nav === "schedule"));
  if (!providerSupports("schedule")) {
    notice("Jadwal belum tersedia", `Provider <b>${esc(providerLabel())}</b> belum menyediakan jadwal rilis. Coba provider lain lewat menu sumber.`);
    return;
  }
  pageShell("JADWAL RILIS", "Anime setiap hari", `<div class="list"><div class="loading">Memuat jadwal...</div></div>`);
  try {
    const body = await api(`${providerBase()}/schedule`);
    const days = itemsOf(body);
    $(".list").innerHTML = days.map((day) => `<div class="row"><b>${esc(day.day)}</b><span>${(day.anime || []).map((x) => esc(x.title)).join(" · ") || "Tidak ada jadwal"}</span></div>`).join("") || `<div class="empty">Jadwal kosong.</div>`;
  } catch (error) {
    showError(error);
  }
}

async function directory() {
  currentNav = "directory";
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.toggle("active", x.dataset.nav === "directory"));
  if (!providerSupports("directory")) {
    notice("Direktori belum tersedia", `Provider <b>${esc(providerLabel())}</b> belum punya direktori A–Z. Coba provider lain lewat menu sumber.`);
    return;
  }
  pageShell("DIREKTORI", "Anime A–Z", `<div class="list"><div class="loading">Memuat direktori...</div></div>`);
  try {
    const body = await api(`${providerBase()}/anime`);
    const groups = itemsOf(body);
    $(".list").innerHTML = groups.map((group) => `<div><div class="eyebrow" style="margin:20px 0 9px">${esc(group.letter || "#")}</div>${(group.anime || []).map((x) => `<div class="row" data-anime="${esc(x.id)}">${esc(x.title)}<span>↗</span></div>`).join("")}</div>`).join("") || `<div class="empty">Direktori kosong.</div>`;
  } catch (error) {
    showError(error);
  }
}

function factList(data) {
  const facts = [data.score, data.status, data.animeType, data.totalEpisodes, data.studios, data.aired]
    .map((v) => (Array.isArray(v) ? v.join(", ") : v))
    .filter(Boolean);
  return facts.map((x) => `<span class="fact">${esc(x)}</span>`).join("");
}

async function detail(id) {
  currentNav = "detail";
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.remove("active"));
  pageShell("DETAIL ANIME", "Memuat detail...", `<div class="loading">Mengambil informasi anime...</div>`);
  try {
    const body = await api(`${providerBase()}/anime/${encodeURIComponent(id)}`);
    const data = dataOf(body);
    const synopsis = Array.isArray(data.synopsis) ? data.synopsis : [data.synopsis].filter(Boolean);
    const episodeList = Array.isArray(data.episodeList) ? data.episodeList : [];
    pageShell("DETAIL ANIME", esc(data.title), `<div class="detail"><img class="detail-poster" src="${esc(data.poster || "")}" onerror="this.style.display='none'"><div><h1>${esc(data.title)}</h1><div class="facts">${factList(data)}</div>${synopsis.map((p) => `<p>${esc(p)}</p>`).join("")}<div class="toolbar">${(data.genres || []).map((g) => `<button class="chip" data-genre="${esc(g.id)}" data-genre-title="${esc(g.title)}">${esc(g.title)}</button>`).join("")}</div></div></div><h2>Daftar Episode</h2><div class="list">${episodeList.map((ep, i) => `<div class="row" data-episode="${esc(ep.id)}"><span>${esc(ep.title || `Episode ${i + 1}`)}</span><span>▶</span></div>`).join("") || '<div class="empty">Daftar episode tidak tersedia.</div>'}</div>`);
  } catch (error) {
    showError(error);
  }
}

function playerNotice(html) {
  const box = $("#player");
  if (box) box.innerHTML = `<div class="player-message">${html}</div>`;
}

function playerFallback(url, message, embedUrl) {
  playerNotice(`<b>${esc(message)}</b><p>Kamu masih bisa membuka video di tab baru atau memakai player embed.</p><div class="player-actions"><a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener">Buka video ↗</a>${embedUrl ? `<button class="btn ghost" data-embed="${esc(embedUrl)}">Pakai player embed</button>` : ""}<button class="btn ghost" data-retry="${esc(url)}">Coba lagi</button></div>`);
}

function playEmbed(url) {
  const box = $("#player");
  if (!box) return;
  box.innerHTML = `<div class="embed-wrap"><iframe src="${esc(url)}" title="Player streaming" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="origin"></iframe><a class="embed-open" href="${esc(url)}" target="_blank" rel="noopener">Buka player ↗</a></div>`;
}

function playMedia(url, kind, embedUrl) {
  const box = $("#player");
  if (!box) return;
  box.innerHTML = "";
  const video = document.createElement("video");
  video.controls = true;
  video.autoplay = true;
  video.playsInline = true;
  video.preload = "metadata";
  box.appendChild(video);
  video.addEventListener("error", () => playerFallback(url, "Browser tidak bisa memutar video ini secara langsung.", embedUrl));
  if (kind === "hls" && window.Hls && window.Hls.isSupported()) {
    const hls = new window.Hls({ enableWorker: true });
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
    hls.on(window.Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) playerFallback(url, "Stream HLS gagal diputar oleh browser.", embedUrl);
    });
  } else {
    video.src = url;
    video.play().catch(() => {});
  }
}

async function loadStream(url) {
  if (!url) return playerNotice("<b>URL video tidak ditemukan.</b>");
  playerNotice('<span class="loading-inline">Menyiapkan video...</span>');
  try {
    const response = await fetch(`/api/video-resolve?url=${encodeURIComponent(url)}`);
    const body = await response.json().catch(() => ({}));
    if (response.ok && body.data?.url) {
      playMedia(body.data.url, body.data.kind, url);
      return;
    }
    playEmbed(body.embedUrl || url);
  } catch (error) {
    playerFallback(url, error.message || "Gagal memuat video.", url);
  }
}

function episodeLink(ep, direction) {
  if (!ep) return "";
  const label = ep.title || `Episode ${direction === "prev" ? "sebelumnya" : "berikutnya"}`;
  return `<button class="chip" data-episode="${esc(ep.id)}">${direction === "prev" ? "←" : ""} ${esc(label)} ${direction === "next" ? "→" : ""}</button>`;
}

async function episode(id) {
  currentNav = "episode";
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.remove("active"));
  pageShell("PEMUTARAN", "Memuat episode...", `<div class="loading">Mengambil server streaming...</div>`);
  try {
    const body = await api(`${providerBase()}/episode/${encodeURIComponent(id)}`);
    const data = dataOf(body);
    const groups = Array.isArray(data.servers) ? data.servers : [];
    const buttons = groups
      .flatMap((group) => (group.servers || []).map((server) => ({ quality: group.quality, ...server })))
      .filter((server) => server.token);
    const downloads = Array.isArray(data.downloads) ? data.downloads : [];
    const hasStream = Boolean(data.defaultStreamUrl) || buttons.length > 0;
    const info = data.info || {};
    const episodeList = Array.isArray(info.episodeList) ? info.episodeList : [];

    pageShell("NOW PLAYING", esc(data.title), `
      <div class="player" id="player">${hasStream ? '<div class="loading">Menyiapkan video...</div>' : `<div class="player-message"><b>Streaming belum tersedia di provider ini.</b><p>${esc(providerLabel())} belum mengirim tautan video langsung untuk episode ini. Daftar episode dan informasi lain tetap bisa dipakai.</p></div>`}</div>
      ${buttons.length ? `<div class="toolbar" id="servers">${buttons.map((server) => `<button class="chip" data-token="${esc(server.token)}">${esc(server.name)} · ${esc(server.quality)}</button>`).join("")}</div>` : ""}
      <div class="toolbar">${episodeLink(data.previousEpisode, "prev")}${episodeLink(data.nextEpisode, "next")}</div>
      <div class="facts">${[info.duration, info.animeType, data.releasedAt].filter(Boolean).map((x) => `<span class="fact">${esc(x)}</span>`).join("")}</div>
      ${downloads.length ? `<h2>Download</h2><div class="list">${downloads.map((group) => `<div class="row"><b>${esc(group.quality)} · ${esc(group.size)}</b><span>${(group.links || []).map((link) => `<a href="${esc(link.url)}" target="_blank" rel="noopener" style="color:#c5f36b;margin-left:10px">${esc(link.host)}</a>`).join("")}</span></div>`).join("")}</div>` : ""}
      ${episodeList.length ? `<h2>Episode lain</h2><div class="list">${episodeList.filter((ep) => ep.id !== data.id).map((ep) => `<div class="row" data-episode="${esc(ep.id)}"><span>${esc(ep.title)}</span><span>▶</span></div>`).join("")}</div>` : ""}
    `);

    if (data.defaultStreamUrl) loadStream(data.defaultStreamUrl);
  } catch (error) {
    showError(error);
  }
}

async function resolve(token) {
  try {
    playerNotice('<span class="loading-inline">Menghubungkan server...</span>');
    const body = await api(`${providerBase()}/server/${encodeURIComponent(token)}`, { method: "POST" });
    const url = dataOf(body).url;
    if (!url) throw new Error("URL video tidak ditemukan");
    loadStream(url);
  } catch (error) {
    playerNotice(`<b>${esc(error.message || error)}</b><p>Coba server lain di daftar.</p>`);
  }
}

function navigate(where) {
  currentNav = where;
  document.querySelectorAll(".nav-item").forEach((x) => x.classList.toggle("active", x.dataset.nav === where));
  const limit = limitOf(NAV_FEATURE[where]);
  if (limit) {
    notice(`${limit} belum tersedia`, `Provider <b>${esc(providerLabel())}</b> belum mendukung ${esc(limit.toLowerCase())}. Pilih provider lain lewat menu sumber di atas.`);
    return;
  }
  ({ home, ongoing: () => listing("ongoing"), completed: () => listing("completed"), schedule, genres, directory }[where] || home)();
}

document.addEventListener("click", (event) => {
  const nav = event.target.closest("[data-nav]");
  if (nav) {
    navigate(nav.dataset.nav);
    $("#nav")?.classList.remove("open");
    return;
  }
  const pick = event.target.closest("[data-provider]");
  if (pick) {
    setProvider(pick.dataset.provider);
    return;
  }
  const card = event.target.closest("[data-anime]");
  if (card) {
    detail(card.dataset.anime);
    return;
  }
  const ep = event.target.closest("[data-episode]");
  if (ep) {
    episode(ep.dataset.episode);
    return;
  }
  const embed = event.target.closest("[data-embed]");
  if (embed) {
    playEmbed(embed.dataset.embed);
    return;
  }
  const retry = event.target.closest("[data-retry]");
  if (retry) {
    loadStream(retry.dataset.retry);
    return;
  }
  const token = event.target.closest("[data-token]");
  if (token) {
    document.querySelectorAll("#servers .chip").forEach((button) => button.classList.remove("active"));
    token.classList.add("active");
    resolve(token.dataset.token);
    return;
  }
  const genreButton = event.target.closest("[data-genre]");
  if (genreButton) {
    genre(genreButton.dataset.genre, genreButton.dataset.genreTitle || genreButton.textContent.trim());
    return;
  }
  const page = event.target.closest("[data-page]");
  if (page && !page.disabled) {
    const active = document.querySelector(".nav-item.active")?.dataset.nav || currentNav;
    listing(active, Number(page.dataset.page));
    return;
  }
  const genrePage = event.target.closest("[data-genre-page]");
  if (genrePage && !genrePage.disabled && currentGenre) {
    genre(currentGenre.id, currentGenre.title, Number(genrePage.dataset.genrePage));
  }
});

$("#searchForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const query = $("#searchInput").value.trim();
  if (query) search(query);
});
$("#mobileMenu").addEventListener("click", () => document.querySelector(".nav").classList.toggle("open"));
$("#providerSelect")?.addEventListener("change", (event) => setProvider(event.target.value));

renderProviderOptions();
syncNav();
loadProviders();
home();
