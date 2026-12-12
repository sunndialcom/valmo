"""Reverse engineering and dynamic emulation tracing package."""

from __future__ import annotations

from scripts.reverse_engineering.ast_bundle_parser import (
    get_module,
    load_bundle_from_apk,
    slice_metro_modules,
)
from scripts.reverse_engineering.export_static_openapi import run_pipeline
from scripts.reverse_engineering.extract_api_actions import (
    extract_action_creators,
    find_all_api_action_modules,
)
from scripts.reverse_engineering.generate_openapi_spec import (
    build_openapi_spec,
    save_spec_files,
)
from scripts.reverse_engineering.infer_action_schemas import (
    infer_headers,
    infer_path_params,
    infer_query_params,
    infer_request_body_schema,
)

__all__: list[str] = [
    "build_openapi_spec",
    "extract_action_creators",
    "find_all_api_action_modules",
    "get_module",
    "infer_headers",
    "infer_path_params",
    "infer_query_params",
    "infer_request_body_schema",
    "load_bundle_from_apk",
    "run_pipeline",
    "save_spec_files",
    "slice_metro_modules",
]
