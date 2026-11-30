"use strict";

const $ = (sel) => document.querySelector(sel);
const content = $("#content");

const state = {
  view: "home",
  composer: "",
  albumFolder: "",
  workKey: "",
  composerTab: "works",
};

let playlist = [];
let playIndex = -1;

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

function coverImg(trackId, cls) {
  return `<img class="${cls}" src="/cover/${trackId}" loading="lazy"
    onerror="this.style.visibility='hidden'">`;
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

/* ---------- Liste de pistes ---------- */

function trackRow(track, i, showAlbum, showVersion) {
  const sub = [track.composer, showVersion ? versionLabel(track) : ""].filter(Boolean).join(" — ");
  return `<tr data-i="${i}" class="${i === playIndex ? "playing" : ""}">
    <td class="t-play" data-play="${i}">▶</td>
    <td class="t-num">${track.track_no ?? ""}</td>
    <td class="t-title" data-play="${i}">
      <div>${esc(track.title)}</div>
      ${sub ? `<div class="t-sub">${esc(sub)}</div>` : ""}
    </td>
    ${showAlbum ? `<td class="t-album">${esc(track.album)}</td>` : ""}
    <td class="t-dur">${fmtTime(track.duration)}</td>
  </tr>`;
}

function trackTable(tracks, showAlbum = false, showVersion = false) {
  playlist = tracks;
  if (!tracks.length) return `<div class="empty">Aucune piste.</div>`;
  return `<table class="tracklist"><tbody>
    ${tracks.map((t, i) => trackRow(t, i, showAlbum, showVersion)).join("")}
  </tbody></table>`;
}

function bindTrackClicks(container) {
  container.querySelectorAll("[data-play]").forEach((el) => {
    el.addEventListener("click", () => playIndex = playAt(+el.dataset.play));
  });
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

/* ---------- Navigation ---------- */

document.querySelectorAll("#main-nav li").forEach((li) => {
  li.addEventListener("click", () => {
    state.view = li.dataset.view;
    state.composer = "";
    state.albumFolder = "";
    state.workKey = "";
    $("#search").value = "";
    refreshSidebar();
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
      state.composerTab = "works";
      $("#search").value = "";
      refreshSidebar();
      render();
    });
  });
}

/* ---------- Vues ---------- */

async function render() {
  document.querySelectorAll("#main-nav li").forEach((li) =>
    li.classList.toggle("active", li.dataset.view === state.view));

  if (state.view === "home") return renderHome();
  if (state.view === "albums") return renderAlbums();
  if (state.view === "works") return renderAllWorks();
  if (state.view === "composer") return renderComposer();
  if (state.view === "album") return renderAlbum();
  if (state.view === "search") return renderSearch();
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
    <div id="recent">${trackTable(recent, true, true)}</div>`;
  bindTrackClicks($("#recent"));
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

async function renderAlbums() {
  const albums = await api("/api/albums");
  content.innerHTML = `<h1>Albums <span class="dim">(${albums.length})</span></h1>
    ${albums.length ? `<div class="album-grid">${albums.map((a) => `
      <div class="album-card" data-folder="${esc(a.album_folder)}">
        <img src="/cover/${a.cover_track_id}" loading="lazy"
             onerror="this.outerHTML='<div class=\\'ph\\'>♪</div>'">
        <div class="meta">
          <div class="a-name">${esc(a.album)}</div>
          <div class="a-sub">${esc(a.composer)}${a.conductor ? `<br>${esc(a.conductor)}` : ""}
            <br>${a.track_count} piste${a.track_count > 1 ? "s" : ""}</div>
        </div>
      </div>`).join("")}</div>` : `<div class="empty">Aucun album. Lancez « Analyser ».</div>`}`;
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
    <div id="album-tracks">${trackTable(tracks, false, false)}</div>`;
  bindTrackClicks($("#album-tracks"));
  $("#back").addEventListener("click", () => {
    state.view = "albums";
    render();
  });
}

async function renderAllWorks() {
  const works = await api("/api/works");
  content.innerHTML = `<h1>Œuvres &amp; versions <span class="dim">(${works.length})</span></h1>
    <p class="t-sub">Chaque œuvre regroupe ses différentes versions (chef d'orchestre, orchestre, album).</p>
    <div id="works">${renderWorkItems(works)}</div>`;
  bindWorkItems($("#works"));
}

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
      <div class="versions hidden"></div>
    </div>`).join("");
}

function bindWorkItems(container) {
  container.querySelectorAll(".work-head").forEach((head) => {
    head.addEventListener("click", async () => {
      const item = head.parentElement;
      const box = item.querySelector(".versions");
      if (!box.classList.contains("hidden")) {
        box.classList.add("hidden");
        return;
      }
      if (!box.dataset.loaded) {
        const composer = item.dataset.composer;
        const key = item.dataset.key;
        const tracks = await api(
          `/api/work?composer=${encodeURIComponent(composer)}&work_key=${encodeURIComponent(key)}`);
        box.innerHTML = groupVersions(tracks).join("");
        bindVersionClicks(box);
        box.dataset.loaded = "1";
      }
      box.classList.remove("hidden");
    });
  });
}

function groupVersions(tracks) {
  const byFolder = new Map();
  tracks.forEach((t) => {
    if (!byFolder.has(t.album_folder)) byFolder.set(t.album_folder, []);
    byFolder.get(t.album_folder).push(t);
  });
  return [...byFolder.values()].map((list) => {
    const label = versionLabel(list[0]) || "Version";
    const sorted = list.slice().sort((a, b) =>
      (a.disc_no ?? 0) - (b.disc_no ?? 0) || (a.track_no ?? 0) - (b.track_no ?? 0));
    return `<div class="version-block">
      <div class="version-label">${esc(label)} · ${list.length} pistes</div>
      ${trackTable(sorted, false, false)}
    </div>`;
  });
}

function bindVersionClicks(container) {
  container.querySelectorAll("table.tracklist").forEach((table) => {
    const rows = [...table.querySelectorAll("tr[data-i]")];
    const tracks = rows.map((r) => playlist[+r.dataset.i]);
    rows.forEach((r) => {
      r.querySelectorAll("[data-play]").forEach((el) => {
        el.addEventListener("click", () => {
          playlist = tracks;
          playAt(+el.dataset.play);
        });
      });
    });
  });
}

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
    body.innerHTML = `<div class="album-grid">${albums.map((a) => `
      <div class="album-card" data-folder="${esc(a.album_folder)}">
        <img src="/cover/${a.cover_track_id}" loading="lazy"
             onerror="this.outerHTML='<div class=\\'ph\\'>♪</div>'">
        <div class="meta">
          <div class="a-name">${esc(a.album)}</div>
          <div class="a-sub">${a.conductor ? esc(a.conductor) + "<br>" : ""}${a.track_count} pistes</div>
        </div>
      </div>`).join("")}</div>`;
    body.querySelectorAll(".album-card").forEach((card) => {
      card.addEventListener("click", () => {
        state.view = "album";
        state.albumFolder = card.dataset.folder;
        render();
      });
    });
  } else {
    const tracks = await api(`/api/tracks?composer=${encodeURIComponent(composer)}&limit=2000`);
    body.innerHTML = trackTable(tracks, true, true);
    bindTrackClicks(body);
  }
}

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
    <div id="search-tracks">${trackTable(tracks, true, true)}</div>`;
  if (matchedWorks.length) bindWorkItems($("#works"));
  bindTrackClicks($("#search-tracks"));
}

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
      render();
      return;
    }
    btn.textContent = `Analyse… ${st.scanned}/${st.total}`;
  }, 800);
}

$("#scan-btn").addEventListener("click", startScan);

/* ---------- Démarrage ---------- */

refreshSidebar();
render();
