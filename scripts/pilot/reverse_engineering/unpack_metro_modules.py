"""Metro JavaScript Bundle Module Unpacker.

Extracts, isolates, and indexes every individual Metro module from
`assets/index.android.bundle` into discrete, well-formed JavaScript files.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from scripts.pilot.reverse_engineering.ast_bundle_parser import (
    load_bundle_from_apk,
    slice_metro_modules,
)


def unpack_all_modules(
    bundle_source: str | Path,
    output_dir: str | Path,
    is_apk: bool = False,
    bundle_entry: str = "assets/index.android.bundle",
) -> dict[int, dict[str, Any]]:
    """Unpacks all Metro modules to individual .js files in output_dir.

    Args:
        bundle_source: File path to APK or raw bundle file, or direct bundle text string.
        output_dir: Destination directory for extracted module files.
        is_apk: Whether bundle_source is a path to an APK archive.
        bundle_entry: Entry name inside APK if is_apk is True.

    Returns:
        Mapping of module ID to module metadata dictionary.
    """
    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    if is_apk:
        bundle_text = load_bundle_from_apk(bundle_source, bundle_entry=bundle_entry)
    elif isinstance(bundle_source, Path) or (
        isinstance(bundle_source, str) and len(bundle_source) < 1000 and Path(bundle_source).exists()
    ):
        bundle_text = Path(bundle_source).read_text(encoding="utf-8", errors="replace")
    else:
        bundle_text = str(bundle_source)

    modules = slice_metro_modules(bundle_text)

    for mid, data in modules.items():
        mod_file = out_path / f"module_{mid}.js"
        params_str = ", ".join(data.get("params", []))
        deps_str = ", ".join(str(d) for d in data.get("deps", []))
        header = (
            f"/**\n"
            f" * Metro Module ID: {mid}\n"
            f" * Parameters: ({params_str})\n"
            f" * Dependencies: [{deps_str}]\n"
            f" */\n\n"
        )
        body = data.get("body", "")
        mod_file.write_text(header + body, encoding="utf-8")

    generate_module_index(modules, out_path / "module_index.json")
    return modules


def generate_module_index(
    modules: dict[int, dict[str, Any]], index_path: str | Path
) -> None:
    """Generates an index manifest file summarizing all modules."""
    index_file = Path(index_path)
    index_file.parent.mkdir(parents=True, exist_ok=True)

    catalog: dict[str, Any] = {
        "total_modules": len(modules),
        "modules": {},
    }

    for mid, data in sorted(modules.items(), key=lambda x: x[0]):
        body = data.get("body", "")
        # Detect key reverse-engineering signatures
        tags: list[str] = []
        if "cancelTask" in body or "/helix/transistion/cancelTask" in body:
            tags.append("TASK_CANCELLATION")
        if "completeTask" in body or "/helix/transistion/completeTask" in body:
            tags.append("TASK_COMPLETION")
        if "validateOTP" in body or "/auth/sendOtp" in body or "/auth/login" in body:
            tags.append("AUTH_OTP")
        if "contact-number/customer" in body or "placeCustomerCall" in body:
            tags.append("TELEPHONY_BRIDGE")
        if "valmo-event" in body or "CALL_STATE_OFFHOOK" in body:
            tags.append("TELEMETRY_EVENTS")
        if "isDirectCallNativeAvailable" in body or "CallDetector" in body:
            tags.append("DIRECT_CALL_DETECTOR")
        if "create/pod" in body or "markTampered" in body:
            tags.append("POD_PROOF_OF_DELIVERY")

        catalog["modules"][str(mid)] = {
            "id": mid,
            "params": data.get("params", []),
            "deps": data.get("deps", []),
            "size_bytes": len(body),
            "tags": tags,
        }

    index_file.write_text(json.dumps(catalog, indent=2), encoding="utf-8")
