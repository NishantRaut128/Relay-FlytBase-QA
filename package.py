"""Package only reviewed source paths, with no repository or runtime state."""

from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parent
paths = [
    ".gitignore",
    "README.md",
    "ENGINEERING.md",
    "requirements.txt",
    "package.py",
    "backend/*.py",
    "backend/tests/*.py",
    "frontend/index.html",
    "frontend/package*.json",
    "frontend/tsconfig.json",
    "frontend/*.config.js",
    "frontend/src/*.ts",
    "frontend/src/*.tsx",
    "frontend/src/*.css",
    "frontend/tests/*.js",
]
with ZipFile(root / "Relay.zip", "w", ZIP_DEFLATED) as archive:
    for pattern in paths:
        for path in sorted(root.glob(pattern)):
            if path.is_file() and not path.is_symlink():
                archive.write(path, Path("Relay") / path.relative_to(root))
