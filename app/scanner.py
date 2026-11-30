"""Scan du dossier musical, lecture des tags ID3 et indexation SQLite.

Heuristiques adaptees a la musique classique :
- Le compositeur vient du tag TCOM, sinon du premier sous-dossier
  (ex. "E:/Musiques Classiques/Mozart/...").
- L'album vient du tag TALB, sinon du dossier contenant le fichier.
- Chaque dossier = une version d'album (permet plusieurs versions
  d'une meme oeuvre : Les 4 Saisons par Karajan, par Mutter, ...).
- L'oeuvre (groupement des versions) est deduite du titre normalise,
  avec repli sur le nom d'album pour les pistes type "I. Allegro".
"""

import re
import sqlite3
import threading
import unicodedata
from pathlib import Path

from mutagen.id3 import ID3, ID3NoHeaderError
from mutagen import File as MutagenFile

from .config import COVERS_DIR, load_config
from .db import connect, get_meta, init_db, set_meta

SCAN_EXT = {".mp3"}

TRACKNUM_RE = re.compile(r"^\s*(?:piste|track)?\s*\d{1,3}\s*[-._)\s]+", re.IGNORECASE)
MOVEMENT_RE = re.compile(r"^\s*(?:[ivxlcdm]+|\d{1,2})\s*[\.\:\-–]", re.IGNORECASE)


class ScanState:
    def __init__(self):
        self.lock = threading.Lock()
        self.running = False
        self.scanned = 0
        self.total = 0
        self.last_error = ""

    def as_dict(self):
        with self.lock:
            return {
                "running": self.running,
                "scanned": self.scanned,
                "total": self.total,
                "last_error": self.last_error,
            }


state = ScanState()


def strip_accents(text: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)
    )


def normalize_work(title: str) -> str:
    if not title:
        return ""
    text = re.sub(r"[\(\[].*?[\)\]]", " ", title)
    text = TRACKNUM_RE.sub("", text)
    if " - " in text:
        text = text.split(" - ")[0]
    elif " – " in text:
        text = text.split(" – ")[0]
    text = strip_accents(text).lower()
    text = re.sub(r"[^\w\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def normalize_name(name: str) -> str:
    return re.sub(r"\s+", " ", strip_accents(name or "").lower()).strip()


def _names_compatible(short_norm: str, long_norm: str) -> bool:
    short = short_norm.split()
    long = long_norm.split()
    if not short or not long or short[-1] != long[-1]:
        return False
    for token in short[:-1]:
        if len(token) == 1:
            if not any(lt.startswith(token) for lt in long[:-1]):
                return False
        elif token not in long[:-1]:
            return False
    return True


def dedupe_composers(conn: sqlite3.Connection) -> None:
    """Fusionne les orthographes d'un meme compositeur dans les tags
    (ex. "Vivaldi" / "Antonio Vivaldi" / "A. Vivaldi")."""
    names = [r[0] for r in conn.execute(
        "SELECT DISTINCT composer FROM tracks WHERE composer != ''")]
    norm = {n: normalize_name(n) for n in names}
    canonical: dict[str, str] = {}
    for name in sorted(names, key=lambda n: (-len(n.split()), n)):
        merged = False
        for canon in canonical:
            a, b = sorted((norm[name], norm[canon]), key=len)
            if _names_compatible(a, b):
                canonical[name] = canon
                merged = True
                break
        if not merged:
            canonical[name] = name
    updates = [(canonical[n], n) for n in names if canonical[n] != n]
    if updates:
        conn.executemany("UPDATE tracks SET composer = ? WHERE composer = ?", updates)


def _text(tag, frame_id: str) -> str:
    frames = tag.getall(frame_id)
    if not frames:
        return ""
    value = str(frames[0])
    return value.strip()


def _split_slash(value: str):
    if not value:
        return None
    return int(value.split("/")[0]) if value.split("/")[0].isdigit() else None


def _year(tag) -> str:
    for frame in ("TDRC", "TYER", "TDAT"):
        value = _text(tag, frame)
        if value:
            return str(value)[:4] if len(value) >= 4 else value
    return ""


def read_id3(path: Path) -> dict:
    data = {
        "title": "", "composer": "", "album": "", "album_artist": "",
        "artist": "", "conductor": "", "orchestra": "", "genre": "",
        "year": "", "track_no": None, "disc_no": None, "duration": None,
        "cover": None,
    }
    try:
        tag = ID3(str(path))
    except ID3NoHeaderError:
        return data
    except Exception:
        return data

    data["title"] = _text(tag, "TIT2")
    data["artist"] = _text(tag, "TPE1")
    data["album"] = _text(tag, "TALB")
    data["album_artist"] = _text(tag, "TPE2")
    data["conductor"] = _text(tag, "TPE3")
    data["composer"] = _text(tag, "TCOM")
    data["genre"] = _text(tag, "TCON")
    data["year"] = _year(tag)
    data["track_no"] = _split_slash(_text(tag, "TRCK"))
    data["disc_no"] = _split_slash(_text(tag, "TPOS"))

    if not data["conductor"]:
        for frame in tag.getall("TXXX"):
            desc = (frame.desc or "").lower()
            if desc in ("conductor", "chef", "chef d'orchestre"):
                data["conductor"] = str(frame).strip()
                break
    if not data["orchestra"]:
        for frame in tag.getall("TXXX"):
            desc = (frame.desc or "").lower()
            if desc in ("orchestra", "orchestre", "ensemble"):
                data["orchestra"] = str(frame).strip()
                break

    for frame in tag.getall("APIC"):
        data["cover"] = frame.data
        break

    audio = MutagenFile(str(path))
    if audio is not None and audio.info is not None:
        try:
            data["duration"] = audio.info.length
        except Exception:
            pass
    return data


def index_track(conn: sqlite3.Connection, path: Path, music_dir: Path) -> None:
    stat = path.stat()
    rel = path.relative_to(music_dir)
    parts = rel.parts

    row = conn.execute(
        "SELECT id, mtime, size, has_cover FROM tracks WHERE path = ?",
        (str(path),),
    ).fetchone()
    if row and row["mtime"] == stat.st_mtime and row["size"] == stat.st_size:
        return

    tags = read_id3(path)

    composer = tags["composer"]
    if not composer and len(parts) > 1:
        composer = parts[0]

    folder = parts[-2] if len(parts) > 1 else ""
    album = tags["album"] or folder or music_dir.name
    album_folder = str(path.parent)

    title = tags["title"] or path.stem
    orchestra = tags["orchestra"] or tags["album_artist"]

    work_key = normalize_work(title)
    if not work_key or MOVEMENT_RE.match(title):
        work_key = normalize_work(album)
    work = title if work_key == normalize_work(title) else album
    if not work:
        work = album

    duration = tags["duration"]
    if duration is None:
        duration = None

    has_cover = bool(row["has_cover"]) if row else False
    if tags["cover"] and not has_cover:
        has_cover = True

    values = (
        str(path), album_folder, folder, path.name, title, composer, work,
        work_key, album, tags["album_artist"], tags["artist"],
        tags["conductor"], orchestra, tags["genre"], tags["year"],
        tags["track_no"], tags["disc_no"], duration, stat.st_size,
        stat.st_mtime, int(has_cover),
    )
    conn.execute(
        """
        INSERT INTO tracks (
            path, album_folder, folder, filename, title, composer, work,
            work_key, album, album_artist, artist, conductor, orchestra,
            genre, year, track_no, disc_no, duration, size, mtime, has_cover
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(path) DO UPDATE SET
            album_folder=excluded.album_folder, folder=excluded.folder,
            filename=excluded.filename, title=excluded.title,
            composer=excluded.composer, work=excluded.work,
            work_key=excluded.work_key, album=excluded.album,
            album_artist=excluded.album_artist, artist=excluded.artist,
            conductor=excluded.conductor, orchestra=excluded.orchestra,
            genre=excluded.genre, year=excluded.year,
            track_no=excluded.track_no, disc_no=excluded.disc_no,
            duration=excluded.duration, size=excluded.size,
            mtime=excluded.mtime, has_cover=excluded.has_cover
        """,
        values,
    )

    track_id = conn.execute(
        "SELECT id FROM tracks WHERE path = ?", (str(path),)
    ).fetchone()["id"]

    if tags["cover"]:
        existing = list(COVERS_DIR.glob(f"{track_id}.*"))
        if not existing:
            ext = "jpg"
            (COVERS_DIR / f"{track_id}.{ext}").write_bytes(tags["cover"])


def run_scan() -> tuple[int, str]:
    """Scanne le dossier musical. Retourne (nb_pistes, message)."""
    cfg = load_config()
    music_dir = Path(cfg["music_dir"])
    if not music_dir.is_dir():
        return 0, f"Dossier introuvable : {music_dir}"

    init_db()
    conn = connect()
    try:
        files = sorted(p for p in music_dir.rglob("*") if p.suffix.lower() in SCAN_EXT)
        total = len(files)
        state.total = total
        state.scanned = 0

        for path in files:
            try:
                index_track(conn, path, music_dir)
            except Exception:
                pass
            state.scanned += 1

        existing = {str(p) for p in files}
        to_delete = [
            r["id"]
            for r in conn.execute(
                "SELECT id, path FROM tracks"
            ).fetchall()
            if r["path"] not in existing
        ]
        conn.executemany(
            "DELETE FROM tracks WHERE id = ?", [(i,) for i in to_delete]
        )

        dedupe_composers(conn)

        count = conn.execute("SELECT COUNT(*) AS n FROM tracks").fetchone()["n"]
        set_meta(conn, "last_scan_music_dir", str(music_dir))
        conn.commit()
        return count, ""
    finally:
        conn.close()


def start_scan_async() -> bool:
    """Lance un scan en tache de fond. Retourne False si deja en cours."""
    with state.lock:
        if state.running:
            return False
        state.running = True
        state.scanned = 0
        state.total = 0
        state.last_error = ""

    def worker():
        try:
            _, error = run_scan()
            state.last_error = error
        except Exception as exc:
            state.last_error = str(exc)
        finally:
            with state.lock:
                state.running = False

    threading.Thread(target=worker, daemon=True).start()
    return True


def scan_status() -> dict:
    return state.as_dict()


def library_is_empty() -> bool:
    conn = connect()
    try:
        count = conn.execute("SELECT COUNT(*) AS n FROM tracks").fetchone()["n"]
        last_dir = get_meta(conn, "last_scan_music_dir")
        return count == 0 and not last_dir
    finally:
        conn.close()
