"""Integrity gate for Supply Chain Atlas product bundles (schemas 2.0, 2.1 and 2.2)."""

from scv_validator.jsonio import strict_json_loads
from scv_validator.report import Finding, Report
from scv_validator.validate import validate_bundle

__version__ = "0.2.0"

__all__ = ["Finding", "Report", "__version__", "strict_json_loads", "validate_bundle"]
