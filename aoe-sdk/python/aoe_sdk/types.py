from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, Literal, Optional

CatalogType = Literal["payload", "debris", "rocketBody"]


@dataclass
class CatalogItem:
    """归一化后的空间目标。"""

    id: str
    norad: int
    name: str
    type: CatalogType
    object_id: str = ""
    epoch: str = ""
    mean_motion: float = 0.0
    mean_motion_dot: float = 0.0
    eccentricity: float = 0.0
    inclination: float = 0.0
    raan: float = 0.0
    arg_perigee: float = 0.0
    mean_anomaly: float = 0.0
    bstar: float = 0.0
    rev_num: int = 0
    source_object_type: str = ""
    raw: Optional[Dict[str, Any]] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "norad": self.norad,
            "name": self.name,
            "type": self.type,
            "objectId": self.object_id,
            "epoch": self.epoch,
            "meanMotion": self.mean_motion,
            "meanMotionDot": self.mean_motion_dot,
            "eccentricity": self.eccentricity,
            "inclination": self.inclination,
            "raan": self.raan,
            "argPerigee": self.arg_perigee,
            "meanAnomaly": self.mean_anomaly,
            "bstar": self.bstar,
            "revNum": self.rev_num,
            "sourceObjectType": self.source_object_type,
            "raw": self.raw,
        }


@dataclass
class SnapshotMeta:
    source: str = ""
    exported_at: str = ""
    fetched_at: str = ""
    count: int = 0
    source_count: int = 0
    skipped: int = 0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "source": self.source,
            "exportedAt": self.exported_at,
            "fetchedAt": self.fetched_at,
            "count": self.count,
            "sourceCount": self.source_count,
            "skipped": self.skipped,
        }


@dataclass
class PullProgress:
    stage: str
    label: str
    detail: Optional[str] = None
    bytes: Optional[int] = None
    elapsed_ms: Optional[float] = None


@dataclass
class PullResult:
    items: list[CatalogItem]
    meta: SnapshotMeta
    raw_sample: Any = None


@dataclass
class DatasetSummary:
    total: int
    counts: Dict[str, int] = field(
        default_factory=lambda: {"payload": 0, "debris": 0, "rocketBody": 0}
    )
    epoch_min: Optional[str] = None
    epoch_max: Optional[str] = None
    starlink_count: int = 0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "total": self.total,
            "counts": self.counts,
            "epochMin": self.epoch_min,
            "epochMax": self.epoch_max,
            "starlinkCount": self.starlink_count,
        }


@dataclass
class DatasetSnapshot:
    items: list[CatalogItem]
    meta: SnapshotMeta
    summary: DatasetSummary


@dataclass
class ConnectionTestResult:
    ok: bool
    message: str
    status: Optional[int] = None
    item_count: int = 0
