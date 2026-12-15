#!/usr/bin/env python3
"""Recompute sw.js VERSION.

VERSION is the first 12 hex chars of SHA-256 over each precache file except
sw.js (relative path, NUL, 8-byte big-endian length, bytes) and over sw.js
with the VERSION line set to an empty string. The "./" precache entry is the
directory URL, not a file, so it is not hashed.
"""
import hashlib
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
PRECACHE = [
    "css/app.css",
    "data/content.json",
    "data/local-protocols.json",
    "icons/CERT_LOGO_RGB.svg",
    "icons/apple-touch-icon.png",
    "icons/favicon-32.png",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/icon-maskable-512.png",
    "index.html",
    "js/app.js",
    "manifest.webmanifest",
]


def frame(rel: str, data: bytes) -> bytes:
    return rel.encode() + b"\0" + len(data).to_bytes(8, "big") + data


def main() -> None:
    sw_path = ROOT / "sw.js"
    sw = sw_path.read_text()
    sw_empty = re.sub(r"const VERSION = '[^']*';", "const VERSION = '';", sw, count=1).encode()
    h = hashlib.sha256()
    for rel in PRECACHE:
        h.update(frame(rel, (ROOT / rel).read_bytes()))
    h.update(frame("sw.js", sw_empty))
    version = h.hexdigest()[:12]
    updated = re.sub(r"const VERSION = '[^']*';", f"const VERSION = '{version}';", sw, count=1)
    sw_path.write_text(updated)
    print(version)


if __name__ == "__main__":
    main()
