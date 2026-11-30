"""Lanceur de la musicotheque.

Ouvre l'interface dans le navigateur par defaut et demarre le serveur
local (accessible uniquement depuis ce PC).
"""

import os
import threading
import webbrowser

import uvicorn

from app.config import ensure_dirs
from app.db import init_db


def main() -> None:
    ensure_dirs()
    init_db()

    port = int(os.environ.get("PORT", "8765"))
    url = f"http://127.0.0.1:{port}"

    threading.Timer(1.5, lambda: webbrowser.open(url)).start()

    uvicorn.run("app.main:app", host="127.0.0.1", port=port, log_level="info")


if __name__ == "__main__":
    main()
