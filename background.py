"""Musicotheque en arriere-plan : icone de notification, aucune fenetre.

Lance le serveur sans fenetre noire et affiche une icone pres de
l'horloge (menu : Ouvrir la musicotheque / Quitter).
Si l'icone n'est pas disponible, retombe sur le demarrage classique.
Toute erreur de demarrage est ecrite dans data/erreur-demarrage.log.
"""

import os
import socket
import threading
import traceback
import webbrowser


def log_erreur() -> None:
    try:
        from app.config import DATA_DIR
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        (DATA_DIR / "erreur-demarrage.log").write_text(
            traceback.format_exc(), encoding="utf-8"
        )
    except Exception:
        pass


def port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def main() -> None:
    try:
        _main()
    except Exception:
        log_erreur()
        raise


def _main() -> None:
    port = int(os.environ.get("PORT", "8765"))
    url = f"http://127.0.0.1:{port}"

    if port_open(port):
        webbrowser.open(url)
        return

    try:
        import pystray
        from PIL import Image, ImageDraw
    except Exception:
        pystray = None

    import uvicorn

    from app.config import ensure_dirs
    from app.db import init_db

    ensure_dirs()
    init_db()

    # pythonw n'a ni sys.stdout ni sys.stderr : la configuration de logs
    # par defaut d'uvicorn appelle sys.stdout.isatty() et plante. On la
    # desactive donc integralement dans ce mode.
    def make_config():
        return uvicorn.Config(
            "app.main:app", host="127.0.0.1", port=port,
            log_config=None, access_log=False,
        )

    if pystray is None:
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
        uvicorn.run("app.main:app", host="127.0.0.1", port=port,
                    log_config=None, access_log=False)
        return

    server = uvicorn.Server(make_config())
    threading.Thread(target=server.run, daemon=True).start()

    def make_icon():
        img = Image.new("RGBA", (64, 64), (20, 22, 28, 255))
        draw = ImageDraw.Draw(img)
        draw.ellipse([2, 2, 62, 62], outline=(212, 162, 78, 255), width=3)
        draw.ellipse([22, 36, 34, 48], fill=(212, 162, 78, 255))
        draw.line([32, 42, 32, 14], fill=(212, 162, 78, 255), width=4)
        draw.line([32, 14, 44, 19], fill=(212, 162, 78, 255), width=4)
        return img

    def open_app(icon=None, item=None):
        webbrowser.open(url)

    def quit_app(icon, item):
        icon.stop()
        os._exit(0)

    menu = pystray.Menu(
        pystray.MenuItem("Ouvrir la musicotheque", open_app, default=True),
        pystray.MenuItem("Quitter", quit_app),
    )
    icon = pystray.Icon("musicotheque", make_icon(), "Musicotheque", menu)
    threading.Timer(1.5, open_app).start()
    icon.run()


if __name__ == "__main__":
    main()
