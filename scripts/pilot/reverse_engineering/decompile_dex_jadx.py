"""Automated Android DEX to Java Decompiler using JADX CLI.

Locates JADX installation and decompiles classes*.dex / APK files into clean Java source code.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path


def locate_jadx_executable() -> Path | None:
    """Finds jadx executable from PATH, WinGet, or common local install directories."""
    # 1. Check WinGet JAR directly
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        winget_pkg_dir = Path(local_app_data) / "Microsoft" / "WinGet" / "Packages"
        if winget_pkg_dir.exists():
            for p in winget_pkg_dir.glob("Skylot.jadx*/**/jadx*all.jar"):
                if p.exists():
                    return p

    # 2. Check system PATH
    found = shutil.which("jadx") or shutil.which("jadx.bat")
    if found:
        return Path(found)

    # 3. Check WinGet standard install locations on Windows
    if local_app_data:
        winget_link = Path(local_app_data) / "Microsoft" / "WinGet" / "Links" / "jadx.bat"
        if winget_link.exists():
            return winget_link

    # 3. Check common program files / portable tools
    candidates = [
        Path(r"C:\Program Files\jadx\bin\jadx.bat"),
        Path(r"C:\Program Files (x86)\jadx\bin\jadx.bat"),
        Path.home() / "jadx" / "bin" / "jadx.bat",
        Path.home() / "tools" / "jadx" / "bin" / "jadx.bat",
    ]
    for c in candidates:
        if c.exists():
            return c

    return None


def execute_jadx_decompile(
    target_path: str | Path,
    output_dir: str | Path,
    jadx_path: str | Path | None = None,
    timeout_sec: int = 600,
    show_bad_code: bool = True,
) -> bool:
    """Runs JADX CLI to decompile target APK or DEX files into Java source files.

    Args:
        target_path: Path to APK or classes.dex file.
        output_dir: Destination folder for decompiled Java code.
        jadx_path: Explicit path to jadx executable if known.
        timeout_sec: Maximum time allowed for decompilation before timeout.
        show_bad_code: Whether to include inconsistent/bad code structures.

    Returns:
        True if decompilation succeeded, False otherwise.
    """
    jadx_bin = Path(jadx_path) if jadx_path else locate_jadx_executable()
    if not jadx_bin or not jadx_bin.exists():
        print(
            "[-] JADX executable not found. Install via 'winget install Skylot.jadx' "
            "or download from https://github.com/skylot/jadx/releases."
        )
        return False

    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)

    if jadx_bin.suffix.lower() == ".jar":
        cmd = [
            "java",
            "-jar",
            str(jadx_bin),
            "-d",
            str(out.resolve()),
            "-r",
        ]
    else:
        cmd = [
            str(jadx_bin),
            "-d",
            str(out.resolve()),
            "-r",
        ]
    if show_bad_code:
        cmd.append("--show-bad-code")
    cmd.append(str(Path(target_path).resolve()))

    print(f"[*] Executing JADX decompilation on {target_path} -> {out}...")
    try:
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout_sec,
        )
        if res.returncode == 0:
            print("[+] JADX decompilation completed successfully.")
            return True
        else:
            print(f"[-] JADX completed with exit code {res.returncode}.")
            if res.stderr:
                print(f"    Stderr preview: {res.stderr[:400]}")
            return False
    except subprocess.TimeoutExpired:
        print(f"[-] JADX decompilation timed out after {timeout_sec} seconds.")
        return False
    except (OSError, ValueError) as e:
        print(f"[-] Error invoking JADX: {e}")
        return False
