"""Configuration de la musicotheque (dossier musical, base de donnees)."""

import json
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("MUSIOTHEQUE_DATA", BASE_DIR / "data"))
COVERS_DIR = DATA_DIR / "covers"
CONFIG_PATH = DATA_DIR / "config.json"
DB_PATH = DATA_DIR / "library.db"

DEFAULT_MUSIC_DIR = "E:/Musiques Classiques"

DEFAULTS = {
    "music_dir": DEFAULT_MUSIC_DIR,
}


def ensure_dirs() -> None:
    COVERS_DIR.mkdir(parents=True, exist_ok=True)


def load_config() -> dict:
    cfg = dict(DEFAULTS)
    if CONFIG_PATH.exists():
        try:
            cfg.update(json.loads(CONFIG_PATH.read_text(encoding="utf-8")))
        except (json.JSONDecodeError, OSError):
            pass
    env_dir = os.environ.get("MUSIC_DIR")
    if env_dir:
        cfg["music_dir"] = env_dir
    return cfg


def save_config(cfg: dict) -> None:
    ensure_dirs()
    CONFIG_PATH.write_text(
        json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8"
    )
