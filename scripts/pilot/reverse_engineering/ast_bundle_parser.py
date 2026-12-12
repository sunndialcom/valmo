"""Metro module de-multiplexer and parser for React Native Android bundles.

Reads `assets/index.android.bundle` from base APK or raw bundle file,
identifies Metro module boundaries defined via `__d(...)`, and indexes them
into accessible structured representations.
"""

from __future__ import annotations

import re
import zipfile
from pathlib import Path
from typing import Any

# Global module cache for parsed modules
_GLOBAL_MODULE_CACHE: dict[int, dict[str, Any]] = {}


def load_bundle_from_apk(
    apk_path: str | Path, bundle_entry: str = "assets/index.android.bundle"
) -> str:
    """Extract and decode JavaScript bundle directly from APK zip container."""
    path = Path(apk_path)
    if not path.exists():
        raise FileNotFoundError(f"Target APK does not exist: {path}")

    with zipfile.ZipFile(path, "r") as apk_zip:
        if bundle_entry not in apk_zip.namelist():
            raise KeyError(f"Bundle entry '{bundle_entry}' not found in {path}")
        raw_bytes = apk_zip.read(bundle_entry)
        return raw_bytes.decode("utf-8", errors="replace")


def slice_metro_modules(bundle_text: str) -> dict[int, dict[str, Any]]:
    """Slice flat Metro JavaScript bundle into discrete modules indexed by module ID.

    Metro bundler format:
    __d(function(g,r,i,a,m,e,d){ ... }, <mod_id>, [<deps>]);
    or with optional module name string at the end:
    __d(function(...){ ... }, <mod_id>, [<deps>], "verbose_name");
    """
    global _GLOBAL_MODULE_CACHE

    start_pattern = re.compile(r"__d\(function\(([^\)]*)\)\{")
    end_pattern = re.compile(
        r"\}\s*,\s*(\d+)\s*,\s*\[([^\]]*)\](?:\s*,\s*\"[^\"]*\")?\s*\);?"
    )

    starts = list(start_pattern.finditer(bundle_text))
    ends = list(end_pattern.finditer(bundle_text))

    modules: dict[int, dict[str, Any]] = {}

    if len(starts) == len(ends) and starts:
        # Fast 1:1 zip alignment
        for s, e in zip(starts, ends, strict=False):
            mod_id = int(e.group(1))
            deps_str = e.group(2).strip()
            deps = [int(x.strip()) for x in deps_str.split(",") if x.strip().isdigit()]
            body = bundle_text[s.end() : e.start()]
            modules[mod_id] = {
                "id": mod_id,
                "params": [p.strip() for p in s.group(1).split(",") if p.strip()],
                "deps": deps,
                "body": body,
                "start": s.start(),
                "end": e.end(),
            }
    else:
        # Fallback iteration over start boundaries for non-aligned or synthetic snippets
        for i, s in enumerate(starts):
            chunk_end = (
                starts[i + 1].start() if i + 1 < len(starts) else len(bundle_text)
            )
            chunk = bundle_text[s.start() : chunk_end]
            h_match = start_pattern.match(chunk)
            if not h_match:
                continue
            body_start = h_match.end()
            t_match = end_pattern.search(chunk[body_start:])
            if t_match:
                body = chunk[body_start : body_start + t_match.start()]
                mod_id = int(t_match.group(1))
                deps_str = t_match.group(2).strip()
                deps = [
                    int(x.strip()) for x in deps_str.split(",") if x.strip().isdigit()
                ]
                modules[mod_id] = {
                    "id": mod_id,
                    "params": [
                        p.strip() for p in h_match.group(1).split(",") if p.strip()
                    ],
                    "deps": deps,
                    "body": body,
                    "start": s.start(),
                    "end": s.start() + body_start + t_match.end(),
                }

    _GLOBAL_MODULE_CACHE = modules
    return modules


def get_module(
    module_id: int, modules: dict[int, dict[str, Any]] | None = None
) -> dict[str, Any]:
    """Retrieve module metadata and source body by ID."""
    source = modules if modules is not None else _GLOBAL_MODULE_CACHE
    if module_id not in source:
        raise KeyError(f"Module ID {module_id} not found in parsed Metro bundle.")
    return source[module_id]
