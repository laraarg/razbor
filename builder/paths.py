from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
SOURCES = CACHE / "sources"
REPORT = CACHE / "stress-disagreements.txt"
DATA = ROOT / "extension" / "data"
