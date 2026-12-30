from __future__ import annotations

import math
from typing import Any, Dict

from .types import CatalogItem, CatalogType

EARTH_RADIUS_KM = 6371.0
EARTH_MU = 398600.4418

TYPE_LABEL: Dict[CatalogType, str] = {
    "payload": "卫星载荷",
    "debris": "碎片",
    "rocketBody": "火箭残骸",
}

TYPE_COLOR: Dict[CatalogType, str] = {
    "payload": "#4caf50",
    "debris": "#ff4d4f",
    "rocketBody": "#ff9800",
}


def to_omm(item: CatalogItem) -> Dict[str, Any]:
    """转为 SGP4 需要的 OMM 字典，字段与 OMM 规范 / satellite.js 一致。"""
    epoch = item.epoch or ""
    return {
        "OBJECT_NAME": item.name,
        "OBJECT_ID": item.object_id or f"AOE-{item.norad}",
        "EPOCH": epoch,
        "MEAN_MOTION": item.mean_motion,
        "ECCENTRICITY": item.eccentricity,
        "INCLINATION": item.inclination,
        "RA_OF_ASC_NODE": item.raan,
        "ARG_OF_PERICENTER": item.arg_perigee,
        "MEAN_ANOMALY": item.mean_anomaly,
        "NORAD_CAT_ID": item.norad,
        "ELEMENT_SET_NO": 1,
        "BSTAR": item.bstar if item.bstar is not None else 0.00005,
        "MEAN_MOTION_DOT": item.mean_motion_dot,
        "REV_AT_EPOCH": item.rev_num,
        "MEAN_MOTION_DDOT": 0,
    }


def orbital_period_minutes(item: CatalogItem) -> float:
    """轨道周期（分钟）= 1440 / 平运动（圈/天）。"""
    if not item.mean_motion:
        return 0.0
    return 1440.0 / item.mean_motion


def semi_major_axis_km(item: CatalogItem) -> float:
    """半长轴（km），由开普勒第三定律从平运动反推。"""
    n = (item.mean_motion * math.pi * 2) / 86400.0
    if not math.isfinite(n) or n <= 0:
        return 0.0
    return math.cbrt(EARTH_MU / (n * n))


def approximate_altitude_km(item: CatalogItem) -> float:
    """平均轨道高度（km）：等效圆轨道高度。"""
    a = semi_major_axis_km(item)
    return a - EARTH_RADIUS_KM if a > 0 else 0.0


def perigee_altitude_km(item: CatalogItem) -> float:
    """近地点高度（km）。"""
    a = semi_major_axis_km(item)
    if not a:
        return 0.0
    return a * (1 - item.eccentricity) - EARTH_RADIUS_KM


def apogee_altitude_km(item: CatalogItem) -> float:
    """远地点高度（km）。"""
    a = semi_major_axis_km(item)
    if not a:
        return 0.0
    return a * (1 + item.eccentricity) - EARTH_RADIUS_KM
