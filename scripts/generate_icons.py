from pathlib import Path
import shutil
import struct

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / "public" / "favicon"
OUT = ROOT / "site" / "favicon"
OUT.mkdir(parents=True, exist_ok=True)

for target, source in (
    ("favicon.ico", "reference-icon.ico"),
    ("favicon-32x32.png", "reference-32x32.png"),
    ("apple-touch-icon.png", "reference-icon.png"),
):
    shutil.copyfile(REFERENCE / source, OUT / target)

for name, size in (("favicon-32x32.png", 32), ("apple-touch-icon.png", 180)):
    header = (OUT / name).read_bytes()[:24]
    assert header[:8] == b"\x89PNG\r\n\x1a\n"
    assert struct.unpack(">II", header[16:24]) == (size, size)

assert (OUT / "favicon.ico").read_bytes()[:4] == struct.pack("<HH", 0, 1)

for obsolete in ("favicon.svg", "favicon-16x16.png", "favicon-48x48.png"):
    (OUT / obsolete).unlink(missing_ok=True)
