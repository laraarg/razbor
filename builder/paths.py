from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / ".cache" / "sources"
REPORT = ROOT / ".cache" / "stress-disagreements.txt"
DATA = ROOT / "extension" / "data"
