from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from .types import CatalogItem, CatalogType, DatasetSummary, SnapshotMeta

TYPE_ALIAS: Dict[str, CatalogType] = {
    "PAYLOAD": "payload",
    "SATELLITE": "payload",
    "卫星": "payload",
    "DEBRIS": "debris",
    "碎片": "debris",
    "ROCKET BODY": "rocketBody",
    "ROCKET_BODY": "rocketBody",
    "ROCKETBODY": "rocketBody",
    "R/B": "rocketBody",
    "火箭残骸": "rocketBody",
}

SOURCE_TYPE_LABEL: Dict[CatalogType, str] = {
    "payload": "PAYLOAD",
    "debris": "DEBRIS",
    "rocketBody": "ROCKET BODY",
}

LIST_KEYS = ("data", "list", "records", "rows", "items", "result")

_ISO_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$",
    re.IGNORECASE,
)
_COMPACT16_RE = re.compile(r"^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{4})$")
_COMPACT14_RE = re.compile(r"^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$")
_COMPACT12_RE = re.compile(r"^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$")


def clean_token(value: str) -> str:
    """去掉首尾空白与误粘贴的 Bearer 前缀。"""
    text = str(value or "").strip()
    return re.sub(r"^Bearer\s+", "", text, flags=re.IGNORECASE).strip()


def normalize_base_url(value: Optional[str]) -> str:
    return (value or "https://spacemapper.cn").strip().rstrip("/")


def _pick(raw: Dict[str, Any], keys: Tuple[str, ...]) -> Any:
    for key in keys:
        value = raw.get(key)
        if value is not None and value != "":
            return value
    return None


def _to_num(value: Any, fallback: float = 0.0) -> float:
    if value is None or value == "":
        return fallback
    try:
        num = float(value)
    except (TypeError, ValueError):
        return fallback
    if num != num or num in (float("inf"), float("-inf")):
        return fallback
    return num


def to_epoch(value: Any) -> str:
    """把接口返回的历元时间统一成 ISO UTC；兼容 ISO 字符串与紧凑时间戳。"""
    if value is None or value == "":
        return ""
    text = str(value).strip()

    iso = _ISO_RE.match(text)
    if iso:
        base = f"{iso.group(1)}T{iso.group(2)}"
        try:
            dt = datetime.strptime(base, "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc)
        except ValueError:
            return ""
        tz = iso.group(3)
        if tz and tz.upper() != "Z":
            sign = 1 if tz[0] == "+" else -1
            digits = tz[1:].replace(":", "")
            if len(digits) == 4:
                offset_minutes = sign * (int(digits[:2]) * 60 + int(digits[2:]))
                dt -= timedelta(minutes=offset_minutes)
        return dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    compact16 = _COMPACT16_RE.match(text)
    if compact16:
        year = 2000 + int(compact16.group(1))
        return (
            f"{year:04d}-{compact16.group(2)}-{compact16.group(3)}"
            f"T{compact16.group(4)}:{compact16.group(5)}:{compact16.group(6)}Z"
        )

    compact14 = _COMPACT14_RE.match(text)
    if compact14:
        return (
            f"{compact14.group(1)}-{compact14.group(2)}-{compact14.group(3)}"
            f"T{compact14.group(4)}:{compact14.group(5)}:{compact14.group(6)}Z"
        )

    compact12 = _COMPACT12_RE.match(text)
    if compact12:
        year = 2000 + int(compact12.group(1))
        return (
            f"{year:04d}-{compact12.group(2)}-{compact12.group(3)}"
            f"T{compact12.group(4)}:{compact12.group(5)}:{compact12.group(6)}Z"
        )

    if not re.search(r"[-T ]", text):
        return ""
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return ""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def infer_type(raw: Dict[str, Any], name: str) -> Tuple[CatalogType, str]:
    """优先读取接口返回的类型字段；没有时按名称后缀推断。"""
    declared = _pick(raw, ("OBJECT_TYPE", "objectType", "sourceObjectType", "TYPE", "type"))
    if isinstance(declared, str) and declared.strip():
        mapped = TYPE_ALIAS.get(declared.strip().upper())
        if mapped:
            return mapped, SOURCE_TYPE_LABEL[mapped]
    upper = name.upper()
    if re.search(r"R/B\b|ROCKET[ _-]?BODY", upper):
        return "rocketBody", "ROCKET BODY"
    if re.search(r"\bDEB\b|\bDEBRIS\b", upper):
        return "debris", "DEBRIS"
    return "payload", "PAYLOAD"


def extract_list(payload: Any) -> List[Any]:
    """接口返回可能是数组，也可能包在 data / list / records / rows / items / result 里。"""
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in LIST_KEYS:
            value = payload.get(key)
            if isinstance(value, list):
                return value
            if isinstance(value, dict):
                for inner_key in LIST_KEYS:
                    inner = value.get(inner_key)
                    if isinstance(inner, list):
                        return inner
    return []


def extract_api_message(payload: Any) -> Tuple[Optional[int], Optional[str]]:
    """读取接口返回中的业务错误（如 code=1 且 msg 提示需要登录）。"""
    if not isinstance(payload, dict):
        return None, None
    code = payload.get("code") if isinstance(payload.get("code"), int) else None
    msg = payload.get("msg") if isinstance(payload.get("msg"), str) else None
    if msg is None and isinstance(payload.get("message"), str):
        msg = payload["message"]
    return code, msg


def normalize_records(records: List[Any]) -> Tuple[List[CatalogItem], int, int]:
    """把原始记录数组归一化为统一结构（去重、校验、类型推断）。

    返回 (items, total, skipped)。
    """
    by_norad: Dict[int, CatalogItem] = {}
    skipped = 0
    for entry in records:
        if not isinstance(entry, dict):
            skipped += 1
            continue
        raw: Dict[str, Any] = entry
        norad = int(
            _to_num(
                _pick(
                    raw,
                    (
                        "NORAD_CAT_ID",
                        "NORAD_ID",
                        "norad_id",
                        "NORAD",
                        "SSC",
                        "CAT_ID",
                        "catId",
                        "norad",
                    ),
                ),
                0.0,
            )
        )
        epoch = to_epoch(_pick(raw, ("EPOCH", "epoch", "EPOCH_UTC")))
        mean_motion = _to_num(_pick(raw, ("MEAN_MOTION", "meanMotion")), 0.0)
        if norad <= 0 or not epoch or mean_motion <= 0:
            skipped += 1
            continue
        name = str(_pick(raw, ("OBJECT_NAME", "objectName", "NAME", "name")) or "").strip()
        if not name:
            name = f"NORAD {norad}"
        object_id = str(
            _pick(raw, ("OBJECT_ID", "INTLDES", "intlDesig", "objectId")) or ""
        ).strip()
        item_type, source_type = infer_type(raw, name)
        item = CatalogItem(
            id=f"aoe-{norad}",
            norad=norad,
            name=name,
            type=item_type,
            object_id=object_id,
            epoch=epoch,
            mean_motion=mean_motion,
            mean_motion_dot=_to_num(_pick(raw, ("MEAN_MOTION_DOT", "meanMotionDot"))),
            eccentricity=_to_num(_pick(raw, ("ECCENTRICITY", "eccentricity"))),
            inclination=_to_num(_pick(raw, ("INCLINATION", "inclination"))),
            raan=_to_num(_pick(raw, ("RA_OF_ASC", "RA_OF_ASC_NODE", "RAAN", "raan"))),
            arg_perigee=_to_num(
                _pick(raw, ("ARG_OF_PER", "ARG_OF_PERICENTER", "ARG_PERIGEE", "argPerigee"))
            ),
            mean_anomaly=_to_num(_pick(raw, ("MEAN_ANOMALY", "meanAnomaly"))),
            bstar=_to_num(_pick(raw, ("BSTAR", "bstar"))),
            rev_num=int(_to_num(_pick(raw, ("REV_AT_EPOCH", "revAtEpoch")))),
            source_object_type=source_type,
            raw=raw,
        )
        by_norad[norad] = item
    items = sorted(by_norad.values(), key=lambda item: item.norad)
    return items, len(records), skipped


def summarize_items(items: List[CatalogItem]) -> DatasetSummary:
    counts: Dict[str, int] = {"payload": 0, "debris": 0, "rocketBody": 0}
    epoch_min: Optional[str] = None
    epoch_max: Optional[str] = None
    starlink_count = 0
    for item in items:
        counts[item.type] = counts.get(item.type, 0) + 1
        if re.search(r"STARLINK", item.name, re.IGNORECASE):
            starlink_count += 1
        if item.epoch:
            if epoch_min is None or item.epoch < epoch_min:
                epoch_min = item.epoch
            if epoch_max is None or item.epoch > epoch_max:
                epoch_max = item.epoch
    return DatasetSummary(
        total=len(items),
        counts=counts,
        epoch_min=epoch_min,
        epoch_max=epoch_max,
        starlink_count=starlink_count,
    )


def parse_dataset_payload(payload: Any) -> Tuple[List[Any], SnapshotMeta]:
    """兼容三种输入：快照 {items,meta}、接口原始响应、直接是记录数组。"""
    if isinstance(payload, list):
        return payload, SnapshotMeta()
    if isinstance(payload, dict) and isinstance(payload.get("items"), list):
        meta = SnapshotMeta(
            source=payload.get("source") if isinstance(payload.get("source"), str) else "",
            exported_at=(
                payload.get("exportedAt") if isinstance(payload.get("exportedAt"), str) else ""
            ),
            count=payload.get("count") if isinstance(payload.get("count"), int) else 0,
            source_count=(
                payload.get("sourceCount") if isinstance(payload.get("sourceCount"), int) else 0
            ),
        )
        return payload["items"], meta
    return extract_list(payload), SnapshotMeta()
