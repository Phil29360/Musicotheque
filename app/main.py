"""Serveur local de la musicotheque."""

import os
import re
import string
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from . import scanner
from .config import BASE_DIR, COVERS_DIR, ensure_dirs, load_config, save_config
from .db import connect, init_db

STATIC_DIR = BASE_DIR / "app" / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_dirs()
    init_db()
    if scanner.library_is_empty():
        scanner.start_scan_async()
    yield


app = FastAPI(title="Musicotheque", lifespan=lifespan)


def fetch_all(query: str, params=()) -> list[dict]:
    conn = connect()
    try:
        return [dict(r) for r in conn.execute(query, params).fetchall()]
    finally:
        conn.close()


def fetch_one(query: str, params=()):
    conn = connect()
    try:
        row = conn.execute(query, params).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


@app.get("/api/config")
def api_config():
    cfg = load_config()
    return {**cfg, "music_dir_exists": Path(cfg["music_dir"]).is_dir()}


@app.get("/api/drives")
def api_drives():
    if os.name == "nt":
        dirs = [
            {"name": f"{d}:\\", "path": f"{d}:\\"}
            for d in string.ascii_uppercase
            if Path(f"{d}:\\").exists()
        ]
    else:
        dirs = [
            {"name": p.name or str(p), "path": str(p)}
            for p in Path("/").iterdir() if p.is_dir()
        ]
    return {"path": "", "parent": "", "dirs": dirs}


@app.get("/api/browse")
def api_browse(path: str = ""):
    p = Path(path)
    if not path or not p.is_dir():
        raise HTTPException(400, f"Dossier introuvable : {path}")
    try:
        dirs = [
            {"name": e.name, "path": str(e)}
            for e in sorted(p.iterdir(), key=lambda x: x.name.lower())
            if e.is_dir()
        ]
    except PermissionError:
        dirs = []
    parent = str(p.parent) if p.parent != p else ""
    return {"path": str(p), "parent": parent, "dirs": dirs}


@app.post("/api/config")
async def api_set_config(request: Request):
    body = dict(await request.json())
    music_dir = (body.get("music_dir") or "").strip().strip('"').strip("'")
    if not music_dir:
        raise HTTPException(400, "music_dir requis")
    if not Path(music_dir).is_dir():
        raise HTTPException(400, f"Dossier introuvable : {music_dir}")
    cfg = load_config()
    cfg["music_dir"] = music_dir
    save_config(cfg)
    return {**cfg, "music_dir_exists": True}


@app.post("/api/rescan")
def api_rescan():
    if not scanner.start_scan_async():
        return {"started": False, **scanner.scan_status()}
    return {"started": True, **scanner.scan_status()}


@app.get("/api/scan")
def api_scan():
    return scanner.scan_status()


@app.get("/api/stats")
def api_stats():
    row = fetch_one(
        """
        SELECT COUNT(*) AS tracks,
               COUNT(DISTINCT composer) AS composers,
               COUNT(DISTINCT album_folder) AS albums,
               COUNT(DISTINCT composer || '|' || work_key) AS works,
               SUM(duration) AS total_duration
        FROM tracks
        """
    )
    return row or {}


@app.get("/api/composers")
def api_composers():
    return fetch_all(
        """
        SELECT composer AS name, COUNT(*) AS track_count,
               COUNT(DISTINCT album_folder) AS album_count,
               COUNT(DISTINCT work_key) AS work_count,
               MIN(id) AS cover_track_id
        FROM tracks
        WHERE composer != ''
        GROUP BY composer
        ORDER BY composer COLLATE NOCASE
        """
    )


@app.get("/api/albums")
def api_albums(composer: str = ""):
    params: list = []
    where = ""
    if composer:
        where = "WHERE composer = ?"
        params.append(composer)
    return fetch_all(
        f"""
        SELECT album_folder, MAX(album) AS album, MAX(composer) AS composer,
               MAX(conductor) AS conductor, MAX(orchestra) AS orchestra,
               MAX(artist) AS artist, MAX(year) AS year,
               COUNT(*) AS track_count, SUM(duration) AS total_duration,
               MIN(id) AS cover_track_id
        FROM tracks
        {where}
        GROUP BY album_folder
        ORDER BY MAX(composer) COLLATE NOCASE, MAX(album) COLLATE NOCASE
        """,
        params,
    )


@app.get("/api/works")
def api_works(composer: str = ""):
    params: list = []
    where = ""
    if composer:
        where = "WHERE composer = ?"
        params.append(composer)
    rows = fetch_all(
        f"""
        SELECT composer, work_key, MAX(work) AS work,
               COUNT(*) AS track_count,
               COUNT(DISTINCT album_folder) AS version_count,
               GROUP_CONCAT(DISTINCT album) AS albums,
               MIN(id) AS cover_track_id
        FROM tracks
        {where}
        GROUP BY composer, work_key
        ORDER BY composer COLLATE NOCASE, MAX(work) COLLATE NOCASE
        """,
        params,
    )
    for row in rows:
        row["albums"] = sorted({a for a in (row.pop("albums") or "").split(",") if a})
    return rows


@app.get("/api/work")
def api_work(composer: str, work_key: str):
    return fetch_all(
        """
        SELECT * FROM tracks
        WHERE composer = ? AND work_key = ?
        ORDER BY album COLLATE NOCASE, disc_no, track_no, title COLLATE NOCASE
        """,
        (composer, work_key),
    )


@app.get("/api/tracks")
def api_tracks(
    composer: str = "",
    album_folder: str = "",
    q: str = "",
    limit: int = 500,
    offset: int = 0,
):
    params: list = []
    clauses = []
    if composer:
        clauses.append("composer = ?")
        params.append(composer)
    if album_folder:
        clauses.append("album_folder = ?")
        params.append(album_folder)
    if q:
        like = f"%{q}%"
        clauses.append(
            "(title LIKE ? OR album LIKE ? OR composer LIKE ? OR artist LIKE ? "
            "OR conductor LIKE ? OR orchestra LIKE ? OR filename LIKE ? OR work LIKE ?)"
        )
        params.extend([like] * 8)
    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    params.extend([min(limit, 2000), offset])
    return fetch_all(
        f"""
        SELECT * FROM tracks {where}
        ORDER BY composer COLLATE NOCASE, album COLLATE NOCASE,
                 disc_no, track_no, title COLLATE NOCASE
        LIMIT ? OFFSET ?
        """,
        params,
    )


@app.get("/api/track/{track_id}")
def api_track(track_id: int):
    row = fetch_one("SELECT * FROM tracks WHERE id = ?", (track_id,))
    if not row:
        raise HTTPException(404, "Piste introuvable")
    return row


@app.get("/api/recent")
def api_recent(limit: int = 20):
    return fetch_all(
        "SELECT * FROM tracks ORDER BY id DESC LIMIT ?", (min(limit, 100),)
    )


@app.get("/audio/{track_id}")
def audio(track_id: int, request: Request):
    row = fetch_one("SELECT path FROM tracks WHERE id = ?", (track_id,))
    if not row:
        raise HTTPException(404, "Piste introuvable")
    path = Path(row["path"])
    if not path.is_file():
        raise HTTPException(404, "Fichier introuvable sur le disque")
    size = path.stat().st_size

    range_header = request.headers.get("range") or ""
    match = re.match(r"bytes=(\d*)-(\d*)", range_header)
    if match:
        start = int(match.group(1)) if match.group(1) else 0
        end = int(match.group(2)) if match.group(2) else size - 1
        end = min(end, size - 1)
        length = end - start + 1
        if start >= size or length <= 0:
            raise HTTPException(416, "Plage invalide")

        def chunk_iter():
            with open(path, "rb") as fh:
                fh.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = fh.read(min(65536, remaining))
                    if not chunk:
                        break
                    remaining -= len(chunk)
                    yield chunk

        return StreamingResponse(
            chunk_iter(),
            status_code=206,
            media_type="audio/mpeg",
            headers={
                "Content-Range": f"bytes {start}-{end}/{size}",
                "Accept-Ranges": "bytes",
                "Content-Length": str(length),
            },
        )

    return FileResponse(path, media_type="audio/mpeg",
                        headers={"Accept-Ranges": "bytes"})


@app.get("/cover/{track_id}")
def cover(track_id: int):
    files = sorted(COVERS_DIR.glob(f"{track_id}.*"))
    if not files:
        raise HTTPException(404)
    return FileResponse(files[0])


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(STATIC_DIR / "index.html")


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
