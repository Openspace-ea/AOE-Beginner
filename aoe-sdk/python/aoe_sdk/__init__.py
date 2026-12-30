"""SpaceMapper AOE 轨道数据 SDK（Python）。"""

from .catalog import (
    TYPE_COLOR,
    TYPE_LABEL,
    apogee_altitude_km,
    approximate_altitude_km,
    orbital_period_minutes,
    perigee_altitude_km,
    semi_major_axis_km,
    to_omm,
)
from .client import AoeClient
from .errors import AoeApiError
from .fields import FIELD_DOCS, format_field_value, get_field_doc
from .normalize import (
    clean_token,
    extract_api_message,
    extract_list,
    infer_type,
    normalize_base_url,
    normalize_records,
    parse_dataset_payload,
    summarize_items,
    to_epoch,
)
from .types import (
    CatalogItem,
    ConnectionTestResult,
    DatasetSnapshot,
    DatasetSummary,
    PullProgress,
    PullResult,
    SnapshotMeta,
)

__version__ = "0.1.0"

__all__ = [
    "AoeClient",
    "AoeApiError",
    "CatalogItem",
    "ConnectionTestResult",
    "DatasetSnapshot",
    "DatasetSummary",
    "FIELD_DOCS",
    "PullProgress",
    "PullResult",
    "SnapshotMeta",
    "TYPE_COLOR",
    "TYPE_LABEL",
    "apogee_altitude_km",
    "approximate_altitude_km",
    "clean_token",
    "extract_api_message",
    "extract_list",
    "format_field_value",
    "get_field_doc",
    "infer_type",
    "normalize_base_url",
    "normalize_records",
    "orbital_period_minutes",
    "parse_dataset_payload",
    "perigee_altitude_km",
    "semi_major_axis_km",
    "summarize_items",
    "to_epoch",
    "to_omm",
]
