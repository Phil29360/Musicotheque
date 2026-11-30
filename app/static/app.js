"use strict";

const $ = (sel) => document.querySelector(sel);
const content = $("#content");

const state = {
  view: "home",
  composer: "",
  albumFolder: "",
  workKey: "",
  playlistId: null,
  composerTab: "works",
  backView: "",
  q: "",
};

let playlist = [];
let playIndex = -1;
let plTrackId = null;

/* ---------- Utilitaires ---------- */

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function fmtTime(sec) {
  if (!sec || !isFinite(sec)) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function versionLabel(track) {
  const parts = [];
  if (track.conductor) parts.push(track.conductor);
  if (track.orchestra && track.orchestra !== track.conductor) parts.push(track.orchestra);
  if (!parts.length && track.artist && track.artist !== track.composer) parts.push(track.artist);
  if (!parts.length && track.album) parts.push(track.album);
  return parts.join(" · ");
}

async function api(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

function showToast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add("hidden"), 4000);
}

/* ---------- Lecteur ---------- */

const audio = $("#audio");

function playAt(i) {
  if (i < 0 || i >= playlist.length) return playIndex;
  playIndex = i;
  const t = playlist[i];
  audio.src = `/audio/${t.id}`;
  audio.play().catch(() => {});
  $("#player").classList.remove("hidden");
  $("#player-title").textContent = t.title || t.filename;
  $("#player-sub").textContent =
    [t.composer, versionLabel(t)].filter(Boolean).join(" — ");
  const cov = $("#player-cover");
  cov.style.visibility = "visible";
  cov.onerror = () => cov.style.visibility = "hidden";
  cov.src = `/cover/${t.id}`;
  document.querySelectorAll("tr.playing").forEach((r) => r.classList.remove("playing"));
  const row = document.querySelector(`tr[data-i="${i}"]`);
  if (row) row.classList.add("playing");
  return i;
}

$("#btn-play").addEventListener("click", () => {
  if (!audio.src) {
    if (playlist.length) playAt(0);
    return;
  }
  if (audio.paused) audio.play(); else audio.pause();
});
audio.addEventListener("play", () => $("#btn-play").textContent = "⏸");
audio.addEventListener("pause", () => $("#btn-play").textContent = "▶");
audio.addEventListener("ended", () => {
  if (playIndex < playlist.length - 1) playAt(playIndex + 1);
});
$("#btn-next").addEventListener("click", () => {
  if (playIndex < playlist.length - 1) playAt(playIndex + 1);
});
$("#btn-prev").addEventListener("click", () => {
  if (playIndex > 0) playAt(playIndex - 1);
});

audio.addEventListener("timeupdate", () => {
  if (!audio.duration || !isFinite(audio.duration)) return;
  $("#seek").value = Math.round((audio.currentTime / audio.duration) * 1000);
  $("#time-cur").textContent = fmtTime(audio.currentTime);
  $("#time-end").textContent = fmtTime(audio.duration);
});
$("#seek").addEventListener("input", (e) => {
  if (audio.duration && isFinite(audio.duration)) {
    audio.currentTime = (e.target.value / 1000) * audio.duration;
  }
});
$("#volume").addEventListener("input", (e) => {
  audio.volume = e.target.value / 100;
});
audio.volume = 0.9;

/* ---------- Listes de pistes ---------- */

function trackRow(track, i, opts = {}) {
  const sub = [track.composer, opts.showVersion ? versionLabel(track) : ""]
    .filter(Boolean).join(" — ");
  const star = track.favorite ? "★" : "☆";
  return `<tr data-i="${i}" class="${i === playIndex ? "playing" : ""}">
    <td class="t-play" data-play="${i}">▶</td>
    <td class="t-num">${track.track_no ?? ""}</td>
    <td class="t-title" data-play="${i}">
      <div>${esc(track.title)}</div>
      ${sub ? `<div class="t-sub">${esc(sub)}</div>` : ""}
    </td>
    ${opts.showAlbum ? `<td class="t-album">${esc(track.album)}</td>` : ""}
    <td class="t-fav ${track.favorite ? "fav-on" : ""}" data-fav="${i}"
        title="Ajouter aux favoris">${star}</td>
    <td class="t-add" data-add="${i}" title="Ajouter à une liste">＋</td>
    ${opts.showRemove
      ? `<td class="t-remove" data-remove="${i}" title="Retirer de la liste">✕</td>` : ""}
    <td class="t-dur">${fmtTime(track.duration)}</td>
  </tr>`;
}

function trackTable(tracks, opts = {}) {
  if (!tracks.length) return `<div class="empty">Aucune piste.</div>`;
  return `<table class="tracklist"><tbody>
    ${tracks.map((t, i) => trackRow(t, i, opts)).join("")}
  </tbody></table>`;
}

function bindTable(rootEl, tracks, opts = {}) {
  rootEl.querySelectorAll("tr[data-i]").forEach((tr) => {
    const i = +tr.dataset.i;
    tr.querySelectorAll("[data-play]").forEach((el) => {
      el.addEventListener("click", () => {
        playlist = tracks;
        playAt(i);
      });
    });
    const fav = tr.querySelector("[data-fav]");
    if (fav) fav.addEventListener("click", async () => {
      try {
        const res = await fetch(`/api/track/${tracks[i].id}/favorite`,
          { method: "POST" });
        if (!res.ok) return;
        const d = await res.json();
        tracks[i].favorite = d.favorite;
        fav.textContent = d.favorite ? "★" : "☆";
        fav.classList.toggle("fav-on", !!d.favorite);
      } catch {}
    });
    const add = tr.querySelector("[data-add]");
    if (add) add.addEventListener("click", () => openPlaylistPicker(tracks[i].id));
    const rem = tr.querySelector("[data-remove]");
    if (rem) rem.addEventListener("click", async () => {
      try {
        await fetch(`/api/playlists/${opts.playlistId}/items/${tracks[i].id}`,
          { method: "DELETE" });
        if (opts.onChanged) opts.onChanged();
      } catch {}
    });
  });
}

/* ---------- Navigation ---------- */

document.querySelectorAll("#main-nav li").forEach((li) => {
  li.addEventListener("click", () => {
    state.view = li.dataset.view;
    state.composer = "";
    state.albumFolder = "";
    state.workKey = "";
    state.playlistId = null;
    $("#search").value = "";
    refreshSidebar();
    refreshPlaylists();
    render();
  });
});

$("#brand").addEventListener("click", () => {
  document.querySelector('#main-nav li[data-view="home"]').click();
});

async function refreshSidebar() {
  const composers = await api("/api/composers");
  const ul = $("#composer-list");
  ul.innerHTML = composers.map((c) =>
    `<li data-composer="${esc(c.name)}" class="${c.name === state.composer ? "active" : ""}">
      <span>${esc(c.name)}</span><span class="count">${c.track_count}</span>
    </li>`).join("");
  ul.querySelectorAll("li").forEach((li) => {
    li.addEventListener("click", () => {
      state.view = "composer";
      state.composer = li.dataset.composer;
      state.albumFolder = "";
      state.workKey = "";
      state.playlistId = null;
      state.composerTab = "works";
      $("#search").value = "";
      refreshSidebar();
      refreshPlaylists();
      render();
    });
  });
}

async function refreshPlaylists() {
  const pls = await api("/api/playlists");
  const ul = $("#playlist-list");
  ul.innerHTML = pls.map((p) =>
    `<li data-pid="${p.id}"
        class="${state.view === "playlist" && state.playlistId === p.id ? "active" : ""}">
      <span>${esc(p.name)}</span><span class="count">${p.track_count}</span>
    </li>`).join("");
  ul.querySelectorAll("li").forEach((li) => {
    li.addEventListener("click", () => {
      state.view = "playlist";
      state.playlistId = +li.dataset.pid;
      refreshSidebar();
      refreshPlaylists();
      render();
    });
  });
}

$("#new-playlist").addEventListener("click", async () => {
  const name = (prompt("Nom de la nouvelle liste :", "Ma liste") || "").trim();
  if (!name) return;
  const res = await fetch("/api/playlists", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    showToast("⚠ " + (data.detail || "Erreur"));
    return;
  }
  refreshPlaylists();
  showToast(`Liste « ${name} » créée.`);
});

/* ---------- Vues ---------- */

async function render() {
  document.querySelectorAll("#main-nav li").forEach((li) =>
    li.classList.toggle("active", li.dataset.view === state.view));

  switch (state.view) {
    case "home": return renderHome();
    case "albums": return renderAlbums();
    case "works": return renderAllWorks();
    case "favorites": return renderFavorites();
    case "filters": return renderFilters();
    case "composer": return renderComposer();
    case "album": return renderAlbum();
    case "work": return renderWork();
    case "playlist": return renderPlaylist();
    case "search": return renderSearch();
  }
}

async function renderHome() {
  const stats = await api("/api/stats");
  const cfg = await api("/api/config");
  const recent = await api("/api/recent?limit=15");
  content.innerHTML = `
    <h1>Accueil</h1>
    <div class="stats">
      <div class="stat-card"><div class="num">${stats.tracks ?? 0}</div><div class="lbl">pistes</div></div>
      <div class="stat-card"><div class="num">${stats.composers ?? 0}</div><div class="lbl">compositeurs</div></div>
      <div class="stat-card"><div class="num">${stats.works ?? 0}</div><div class="lbl">œuvres</div></div>
      <div class="stat-card"><div class="num">${stats.albums ?? 0}</div><div class="lbl">albums / versions</div></div>
    </div>
    <div class="config-box">
      <label>Dossier musical :</label>
      <input id="music-dir" value="${esc(cfg.music_dir)}">
      <button class="primary" id="browse-dir">Parcourir…</button>
      <button class="primary" id="save-dir">Enregistrer</button>
      ${cfg.music_dir_exists ? "" : `<div class="warn">⚠ Dossier introuvable sur ce disque. Utilisez « Parcourir… » pour le sélectionner.</div>`}
    </div>
    <h1>Derniers ajouts <span class="dim">(${recent.length})</span></h1>
    <div id="recent">${trackTable(recent, { showAlbum: true, showVersion: true })}</div>`;
  bindTable($("#recent"), recent);
  $("#save-dir").addEventListener("click", async () => {
    const dir = $("#music-dir").value.trim().replace(/^["']+|["']+$/g, "");
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ music_dir: dir }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("⚠ " + (data.detail || "Dossier introuvable. Utilisez « Parcourir… »."));
        return;
      }
      await renderHome();
      showToast("Dossier enregistré. Analyse en cours…");
      startScan();
    } catch (err) {
      showToast("Erreur : " + err.message);
    }
  });
  $("#browse-dir").addEventListener("click", () =>
    openDirPicker($("#music-dir").value.trim()));
}

/* ---------- Albums ---------- */

function albumCard(a) {
  return `<div class="album-card" data-folder="${esc(a.album_folder)}">
    <img src="/cover/${a.cover_track_id}" loading="lazy"
         onerror="this.outerHTML='<div class=\\'ph\\'>♪</div>'">
    <div class="meta">
      <div class="a-name">${esc(a.album)}</div>
      <div class="a-sub">${esc(a.composer)}${a.conductor ? `<br>${esc(a.conductor)}` : ""}
        <br>${a.track_count} piste${a.track_count > 1 ? "s" : ""}</div>
    </div>
  </div>`;
}

async function renderAlbums() {
  const albums = await api("/api/albums");
  content.innerHTML = `<h1>Albums <span class="dim">(${albums.length})</span></h1>
    ${albums.length ? `<div class="album-grid">${albums.map(albumCard).join("")}</div>`
      : `<div class="empty">Aucun album. Lancez « Analyser ».</div>`}`;
  content.querySelectorAll(".album-card").forEach((card) => {
    card.addEventListener("click", () => {
      state.view = "album";
      state.albumFolder = card.dataset.folder;
      render();
    });
  });
}

async function renderAlbum() {
  const tracks = await api(`/api/tracks?album_folder=${encodeURIComponent(state.albumFolder)}`);
  const albums = await api(`/api/albums?composer=${encodeURIComponent(tracks[0]?.composer ?? "")}`);
  const album = albums.find((a) => a.album_folder === state.albumFolder) || tracks[0] || {};
  content.innerHTML = `
    <button class="primary" id="back">← Retour</button>
    <h1>${esc(album.album || "Album")}</h1>
    <p class="t-sub">${esc([album.composer, album.conductor, album.orchestra, album.year].filter(Boolean).join(" · "))}</p>
    <div id="album-tracks">${trackTable(tracks)}</div>`;
  bindTable($("#album-tracks"), tracks);
  $("#back").addEventListener("click", () => {
    state.view = "albums";
    render();
  });
}

/* ---------- Œuvres ---------- */

function renderWorkItems(works) {
  if (!works.length) return `<div class="empty">Aucune œuvre indexée. Lancez « Analyser ».</div>`;
  return works.map((w) => `
    <div class="work-item" data-composer="${esc(w.composer)}" data-key="${esc(w.work_key)}">
      <div class="work-head">
        <div>
          <div class="w-name">${esc(w.work)}</div>
          <div class="w-comp">${esc(w.composer)}</div>
        </div>
        <div class="w-badge">${w.version_count} version${w.version_count > 1 ? "s" : ""} · ${w.track_count} pistes</div>
      </div>
    </div>`).join("");
}

function bindWorkItems(container) {
  container.querySelectorAll(".work-head").forEach((head) => {
    head.addEventListener("click", () => {
      const item = head.parentElement;
      state.backView = state.view;
      state.backComposer = state.composer;
      state.view = "work";
      state.composer = item.dataset.composer;
      state.workKey = item.dataset.key;
      render();
    });
  });
}

async function renderAllWorks() {
  const works = await api("/api/works");
  content.innerHTML = `<h1>Œuvres &amp; versions <span class="dim">(${works.length})</span></h1>
    <p class="t-sub">Cliquez sur une œuvre pour voir toutes ses versions côte à côte.</p>
    <div id="works">${renderWorkItems(works)}</div>`;
  bindWorkItems($("#works"));
}

async function renderWork() {
  const tracks = await api(
    `/api/work?composer=${encodeURIComponent(state.composer)}&work_key=${encodeURIComponent(state.workKey)}`);
  const byFolder = new Map();
  tracks.forEach((t) => {
    if (!byFolder.has(t.album_folder)) byFolder.set(t.album_folder, []);
    byFolder.get(t.album_folder).push(t);
  });
  const versions = [...byFolder.values()].map((list) =>
    list.slice().sort((a, b) =>
      (a.disc_no ?? 0) - (b.disc_no ?? 0) || (a.track_no ?? 0) - (b.track_no ?? 0)));
  const workName = tracks[0]?.work || "Œuvre";
  content.innerHTML = `
    <button class="primary" id="back">← Retour</button>
    <h1>${esc(workName)}</h1>
    <p class="t-sub">${esc(state.composer)} · ${versions.length} version${versions.length > 1 ? "s" : ""} · ${tracks.length} pistes</p>
    <div class="work-columns">
      ${versions.map((list, ci) => `
        <div class="version-col">
          <div class="version-label">${esc(versionLabel(list[0]) || "Version")}</div>
          <img class="cover" src="/cover/${list[0].id}" loading="lazy"
               onerror="this.style.display='none'">
          <div id="wcol-${ci}">${trackTable(list)}</div>
        </div>`).join("")}
    </div>`;
  versions.forEach((list, ci) =>
    bindTable(content.querySelector(`#wcol-${ci}`), list));
  $("#back").addEventListener("click", () => {
    if (state.backView === "composer" && state.backComposer) {
      state.view = "composer";
      state.composer = state.backComposer;
    } else {
      state.view = "works";
    }
    render();
  });
}

/* ---------- Compositeur ---------- */

async function renderComposer() {
  const composer = state.composer;
  content.innerHTML = `
    <h1>${esc(composer)}</h1>
    <div id="composer-tabs">
      <button class="primary" data-tab="works">Œuvres</button>
      <button class="primary" data-tab="albums">Albums</button>
      <button class="primary" data-tab="tracks">Toutes les pistes</button>
    </div>
    <div id="composer-body"></div>`;
  renderComposerTab();
  content.querySelectorAll("#composer-tabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.composerTab = btn.dataset.tab;
      renderComposerTab();
    });
  });
}

async function renderComposerTab() {
  const body = $("#composer-body");
  const composer = state.composer;
  if (state.composerTab === "works") {
    const works = await api(`/api/works?composer=${encodeURIComponent(composer)}`);
    body.innerHTML = `<div id="works">${renderWorkItems(works)}</div>`;
    bindWorkItems($("#works"));
  } else if (state.composerTab === "albums") {
    const albums = await api(`/api/albums?composer=${encodeURIComponent(composer)}`);
    body.innerHTML = `<div class="album-grid">${albums.map(albumCard).join("")}</div>`;
    body.querySelectorAll(".album-card").forEach((card) => {
      card.addEventListener("click", () => {
        state.view = "album";
        state.albumFolder = card.dataset.folder;
        render();
      });
    });
  } else {
    const tracks = await api(`/api/tracks?composer=${encodeURIComponent(composer)}&limit=2000`);
    body.innerHTML = trackTable(tracks, { showAlbum: true, showVersion: true });
    bindTable(body, tracks);
  }
}

/* ---------- Favoris ---------- */

async function renderFavorites() {
  const tracks = await api("/api/tracks?favorite=1&limit=2000");
  content.innerHTML = `
    <h1>Favoris <span class="dim">(${tracks.length})</span></h1>
    <p class="t-sub">Cliquez sur l'étoile d'une piste pour l'ajouter ou la retirer.</p>
    <div id="fav-tracks">${trackTable(tracks, { showAlbum: true, showVersion: true })}</div>`;
  bindTable($("#fav-tracks"), tracks);
}

/* ---------- Listes de lecture ---------- */

async function renderPlaylist() {
  const pls = await api("/api/playlists");
  const pl = pls.find((p) => p.id === state.playlistId);
  const tracks = await api(`/api/playlists/${state.playlistId}`);
  content.innerHTML = `
    <button class="primary" id="back">← Retour</button>
    <h1>${esc(pl?.name || "Liste")} <span class="dim">(${tracks.length})</span></h1>
    <button class="primary" id="pl-del">Supprimer cette liste</button>
    <div id="pl-tracks">${trackTable(tracks, { showAlbum: true, showVersion: true, showRemove: true })}</div>`;
  bindTable($("#pl-tracks"), tracks, {
    playlistId: state.playlistId,
    onChanged: renderPlaylist,
  });
  $("#back").addEventListener("click", () => {
    state.view = "home";
    state.playlistId = null;
    refreshPlaylists();
    render();
  });
  $("#pl-del").addEventListener("click", async () => {
    if (!confirm(`Supprimer définitivement la liste « ${pl?.name} » ?`)) return;
    await fetch(`/api/playlists/${state.playlistId}`, { method: "DELETE" });
    state.view = "home";
    state.playlistId = null;
    refreshPlaylists();
    render();
  });
}

/* ---------- Ajouter à une liste ---------- */

async function openPlaylistPicker(trackId) {
  plTrackId = trackId;
  $("#pl-modal").classList.remove("hidden");
  $("#pl-name").value = "";
  const pls = await api("/api/playlists");
  $("#pl-list").innerHTML = pls.length
    ? pls.map((p) =>
        `<li data-pid="${p.id}">${esc(p.name)} <span class="count">${p.track_count}</span></li>`).join("")
    : `<li class="dir-empty">Aucune liste — créez-en une ci-dessous.</li>`;
  $("#pl-list").querySelectorAll("li[data-pid]").forEach((li) => {
    li.addEventListener("click", async () => {
      await fetch(`/api/playlists/${li.dataset.pid}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ track_id: plTrackId }),
      });
      $("#pl-modal").classList.add("hidden");
      showToast("Ajouté à la liste.");
      refreshPlaylists();
    });
  });
}

async function createPlaylistAndAdd() {
  const name = $("#pl-name").value.trim();
  if (!name) return;
  const res = await fetch("/api/playlists", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    showToast("⚠ " + (data.detail || "Erreur"));
    return;
  }
  await fetch(`/api/playlists/${data.id}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ track_id: plTrackId }),
  });
  $("#pl-modal").classList.add("hidden");
  showToast(`Liste « ${name} » créée, morceau ajouté.`);
  refreshPlaylists();
}

$("#pl-create").addEventListener("click", createPlaylistAndAdd);
$("#pl-name").addEventListener("keydown", (e) => {
  if (e.key === "Enter") createPlaylistAndAdd();
});
$("#pl-cancel").addEventListener("click", () =>
  $("#pl-modal").classList.add("hidden"));
$("#pl-modal").addEventListener("click", (e) => {
  if (e.target.id === "pl-modal") $("#pl-modal").classList.add("hidden");
});

/* ---------- Explorer & trier ---------- */

async function renderFilters() {
  const facets = await api("/api/facets");
  const opts = (arr) => arr.map((v) =>
    `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  content.innerHTML = `
    <h1>Explorer &amp; trier</h1>
    <div class="filter-bar">
      <select id="f-conductor"><option value="">Chef d'orchestre : tous</option>${opts(facets.conductors)}</select>
      <select id="f-orchestra"><option value="">Orchestre : tous</option>${opts(facets.orchestras)}</select>
      <select id="f-genre"><option value="">Genre : tous</option>${opts(facets.genres)}</select>
      <select id="f-year"><option value="">Année : toutes</option>${opts(facets.years)}</select>
      <select id="f-sort">
        <option value="">Ordre : bibliothèque</option>
        <option value="title">Titre</option>
        <option value="composer">Compositeur</option>
        <option value="album">Album</option>
        <option value="year">Année</option>
        <option value="duration">Durée</option>
      </select>
      <select id="f-order">
        <option value="asc">Croissant</option>
        <option value="desc">Décroissant</option>
      </select>
      <button class="primary" id="f-reset">Réinitialiser</button>
    </div>
    <div id="filter-results"><div class="empty">Choisissez des filtres ci-dessus.</div></div>`;
  const ids = ["f-conductor", "f-orchestra", "f-genre", "f-year", "f-sort", "f-order"];
  ids.forEach((id) => $("#" + id).addEventListener("change", loadFilters));
  $("#f-reset").addEventListener("click", () => {
    ids.forEach((id) => $("#" + id).value = id === "f-order" ? "asc" : "");
    loadFilters();
  });
}

async function loadFilters() {
  const p = new URLSearchParams();
  const map = {
    conductor: "f-conductor",
    orchestra: "f-orchestra",
    genre: "f-genre",
    year: "f-year",
    sort: "f-sort",
    order: "f-order",
  };
  for (const [key, id] of Object.entries(map)) {
    const v = $("#" + id).value;
    if (v) p.set(key, v);
  }
  p.set("limit", "1000");
  const tracks = await api(`/api/tracks?${p.toString()}`);
  const box = $("#filter-results");
  box.innerHTML = `
    <h1>Résultats <span class="dim">(${tracks.length})</span></h1>
    ${trackTable(tracks, { showAlbum: true, showVersion: true })}`;
  bindTable(box, tracks);
}

/* ---------- Recherche ---------- */

let searchTimer = null;
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const q = e.target.value.trim();
    if (!q) {
      state.view = "home";
      render();
      return;
    }
    state.view = "search";
    state.q = q;
    renderSearch();
  }, 300);
});

async function renderSearch() {
  const q = state.q || "";
  const tracks = await api(`/api/tracks?q=${encodeURIComponent(q)}&limit=300`);
  const works = await api(`/api/works`);
  const ql = q.toLowerCase();
  const matchedWorks = works.filter((w) =>
    w.work.toLowerCase().includes(ql) || w.composer.toLowerCase().includes(ql)).slice(0, 30);
  content.innerHTML = `
    <h1>Recherche <span class="dim">« ${esc(q)} »</span></h1>
    ${matchedWorks.length ? `<h1>Œuvres</h1><div id="works">${renderWorkItems(matchedWorks)}</div>` : ""}
    <h1>Pistes <span class="dim">(${tracks.length})</span></h1>
    <div id="search-tracks">${trackTable(tracks, { showAlbum: true, showVersion: true })}</div>`;
  if (matchedWorks.length) bindWorkItems($("#works"));
  bindTable($("#search-tracks"), tracks);
}

/* ---------- Sélecteur de dossiers ---------- */

let dirCurrent = "";

async function dirLoad(path) {
  let data = null;
  if (path) {
    try {
      data = await api(`/api/browse?path=${encodeURIComponent(path)}`);
    } catch {}
  }
  if (!data) {
    try {
      data = await api("/api/drives");
    } catch {}
  }
  if (!data) {
    dirCurrent = "";
    $("#dir-path").textContent = "";
    $("#dir-list").innerHTML =
      `<li class="dir-empty">Impossible de lire les dossiers. Fermez la fenêtre noire de l'application et relancez start.bat pour charger la nouvelle version.</li>`;
    return;
  }
  dirCurrent = data.path;
  $("#dir-path").textContent = data.path || "Lecteurs disponibles — cliquez sur un disque";
  const rows = [];
  if (data.parent) {
    rows.push(`<li data-path="${esc(data.parent)}">📁 ..</li>`);
  }
  for (const d of data.dirs) {
    rows.push(`<li data-path="${esc(d.path)}">📁 ${esc(d.name)}</li>`);
  }
  $("#dir-list").innerHTML =
    rows.join("") || `<li class="dir-empty">Aucun sous-dossier</li>`;
  document.querySelectorAll("#dir-list li[data-path]").forEach((li) => {
    li.addEventListener("click", () => dirLoad(li.dataset.path));
  });
}

async function openDirPicker(start = "") {
  $("#dir-modal").classList.remove("hidden");
  await dirLoad(start);
}

$("#dir-cancel").addEventListener("click", () =>
  $("#dir-modal").classList.add("hidden"));
$("#dir-select").addEventListener("click", () => {
  if (dirCurrent) $("#music-dir").value = dirCurrent;
  $("#dir-modal").classList.add("hidden");
});
$("#dir-modal").addEventListener("click", (e) => {
  if (e.target.id === "dir-modal") $("#dir-modal").classList.add("hidden");
});

/* ---------- Analyse (scan) ---------- */

async function startScan() {
  try {
    await fetch("/api/rescan", { method: "POST" });
  } catch (err) {
    showToast("Erreur de lancement : " + err.message);
    return;
  }
  const btn = $("#scan-btn");
  btn.disabled = true;
  const poll = setInterval(async () => {
    let st;
    try {
      st = await api("/api/scan");
    } catch {
      return;
    }
    if (!st.running) {
      clearInterval(poll);
      btn.disabled = false;
      btn.textContent = "⟳ Analyser";
      if (st.last_error) showToast("Analyse : " + st.last_error);
      else showToast("Analyse terminée.");
      refreshSidebar();
      refreshPlaylists();
      render();
      return;
    }
    btn.textContent = `Analyse… ${st.scanned}/${st.total}`;
  }, 800);
}

$("#scan-btn").addEventListener("click", startScan);

/* ---------- Démarrage ---------- */

refreshSidebar();
refreshPlaylists();
render();
