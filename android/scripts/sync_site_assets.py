"""Copy weather.wenxuanxu.uk static files into Android bundled offline shell assets.

Only files served by `site/` are copied. Run before Gradle builds (also wired into
GitHub Actions). The bundled copy is used whenever the device is offline or the
live origin cannot be reached, preserving the https://weather.wenxuanxu.uk origin.
"""
from pathlib import Path
import shutil

ANDROID = Path(__file__).resolve().parents[1]
SITE = ANDROID.parent / "site"
DEST = ANDROID / "app" / "src" / "main" / "assets" / "site"


def main():
    if DEST.exists():
        shutil.rmtree(DEST)
    DEST.mkdir(parents=True)

    for item in SITE.rglob("*"):
        if item.is_dir():
            continue
        rel = item.relative_to(SITE)
        if rel.parts[0] == ".." or rel.name in (".nojekyll",):
            continue
        target = DEST / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(item, target)

    count = sum(1 for p in DEST.rglob("*") if p.is_file())
    print(f"Synced {count} site files into {DEST}")


if __name__ == "__main__":
    main()
