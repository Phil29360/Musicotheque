"""Acces SQLite a la bibliotheque musicale."""

import sqlite3

from .config import DB_PATH, ensure_dirs

SCHEMA = """
CREATE TABLE IF NOT EXISTS tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT UNIQUE NOT NULL,
    folder TEXT,
    filename TEXT,
    title TEXT DEFAULT '',
    composer TEXT DEFAULT '',
    work TEXT DEFAULT '',
    work_key TEXT DEFAULT '',
    album TEXT DEFAULT '',
    album_folder TEXT DEFAULT '',
    album_artist TEXT DEFAULT '',
    artist TEXT DEFAULT '',
    conductor TEXT DEFAULT '',
    orchestra TEXT DEFAULT '',
    genre TEXT DEFAULT '',
    year TEXT DEFAULT '',
    track_no INTEGER,
    disc_no INTEGER,
    duration REAL,
    size INTEGER DEFAULT 0,
    mtime REAL DEFAULT 0,
    has_cover INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_tracks_composer ON tracks(composer);
CREATE INDEX IF NOT EXISTS idx_tracks_album_folder ON tracks(album_folder);
CREATE INDEX IF NOT EXISTS idx_tracks_work_key ON tracks(work_key);
CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
);
"""


def connect() -> sqlite3.Connection:
    ensure_dirs()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db() -> None:
    with connect() as conn:
        conn.executescript(SCHEMA)


def get_meta(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def set_meta(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )
