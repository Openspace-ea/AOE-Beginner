from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

from .catalog import (
    TYPE_LABEL,
    apogee_altitude_km,
    approximate_altitude_km,
    orbital_period_minutes,
    perigee_altitude_km,
)
from .types import CatalogItem

FIELD_DOCS: List[Dict[str, Any]] = [
    {
        "key": "name",
        "label": "目标名称",
        "rawKeys": ["OBJECT_NAME", "NAME", "name"],
        "group": "identity",
        "summary": "空间目标的名称。",
        "detail": "AOE 接口的 OBJECT_NAME 字段。名称可能重复（同一批次卫星名称相近），真正唯一标识一个目标的是 NORAD ID / AOE ID。",
        "reading": "名称里常带线索：含 DEB 多为碎片，含 R/B 多为火箭残骸，含 STARLINK 则是星链卫星。",
    },
    {
        "key": "norad",
        "label": "编目编号（NORAD / AOE ID）",
        "rawKeys": ["NORAD_CAT_ID", "NORAD_ID", "norad_id", "NORAD", "SSC", "CAT_ID"],
        "group": "identity",
        "summary": "目标的数字编号，全球通用、唯一标识一个空间物体。",
        "detail": "由北美防空司令部（NORAD）维护的编目编号；太空地图的 AOE 编目里，AOE ID 与 NORAD ID 通常一致。",
        "reading": "记住两个常见编号：国际空间站 25544，中国空间站（天和核心舱）48274。",
    },
    {
        "key": "type",
        "label": "目标类型",
        "rawKeys": ["OBJECT_TYPE", "type"],
        "group": "identity",
        "summary": "卫星载荷、碎片或火箭残骸。",
        "detail": "接口不一定直接返回类型字段，SDK 会优先读取接口的类型字段；没有时按名称后缀推断（R/B → 火箭残骸，DEB → 碎片，其余视为卫星载荷）。",
        "reading": "碎片和火箭残骸占近地轨道物体的大多数，也是空间碎片治理关注的重点。",
    },
    {
        "key": "objectId",
        "label": "国际编号",
        "rawKeys": ["OBJECT_ID", "INTLDES", "intlDesig"],
        "group": "identity",
        "summary": "记录发射年份、批次和件号，如 2024-169A。",
        "detail": "前面的数字是发射年份与当年第几次发射，最后 1~3 位字母区分同一批次中的物体：A 通常是主卫星，B、C… 是搭载星或碎片，R/B 表示火箭箭体。",
        "reading": "看到 2026-293B，就知道它来自 2026 年第 293 次发射的 B 物体。",
    },
    {
        "key": "epoch",
        "label": "轨道历元",
        "unit": "UTC 时间",
        "rawKeys": ["EPOCH", "epoch", "EPOCH_UTC"],
        "group": "identity",
        "summary": "这组轨道根数对应的精确时刻。",
        "detail": "轨道根数不是永恒不变的，它们描述的是历元那一瞬间的轨道状态。历元距离当前越远，用 SGP4 推算出的位置误差越大。",
        "reading": "对比不同目标的历元时间，可以判断数据的新旧程度。",
    },
    {
        "key": "meanMotion",
        "label": "平运动",
        "unit": "圈/天",
        "rawKeys": ["MEAN_MOTION", "meanMotion"],
        "group": "orbit",
        "summary": "目标平均每天绕地球飞多少圈。",
        "detail": "平运动由开普勒第三定律决定轨道半长轴：平运动越大，轨道越低、飞得越快。轨道周期（分钟）= 1440 ÷ 平运动。",
        "reading": "约 15.5 圈/天 ≈ 400 km 的低地球轨道；约 1 圈/天 ≈ 35786 km 的地球静止轨道。",
    },
    {
        "key": "meanMotionDot",
        "label": "平运动一阶导数",
        "unit": "圈/天²",
        "rawKeys": ["MEAN_MOTION_DOT", "meanMotionDot"],
        "group": "orbit",
        "summary": "平运动随时间的变化率，反映轨道衰减或抬升的趋势。",
        "detail": "正值表示平运动在变大，通常意味着轨道因大气阻力在缓慢衰减；数值本身通常很小。",
        "reading": "常见值在 10⁻⁶ ~ 10⁻⁴ 量级，例如 0.00002060 属于正常范围。",
    },
    {
        "key": "eccentricity",
        "label": "偏心率",
        "unit": "0 ~ 1",
        "rawKeys": ["ECCENTRICITY", "eccentricity"],
        "group": "orbit",
        "summary": "描述轨道形状有多扁。",
        "detail": "0 是正圆轨道，越接近 1 越扁长。偏心率决定近地点与远地点的高度差。",
        "reading": "0.001 左右接近正圆；0.1 以上椭圆明显，近远地点高度可能相差上千公里。",
    },
    {
        "key": "inclination",
        "label": "轨道倾角",
        "unit": "度（°）",
        "rawKeys": ["INCLINATION", "inclination"],
        "group": "orbit",
        "summary": "轨道平面与地球赤道面的夹角。",
        "detail": "倾角决定轨道面相对赤道倾斜多少：0° 沿赤道飞行，90° 经过南北极（极轨道）。",
        "reading": "卫星能到达的最高纬度约等于倾角：倾角 51.6° 的国际空间站不会飞越南北极。",
    },
    {
        "key": "raan",
        "label": "升交点赤经",
        "unit": "度（°）",
        "rawKeys": ["RA_OF_ASC_NODE", "RA_OF_ASC", "RAAN", "raan"],
        "group": "orbit",
        "summary": "轨道从南半球穿到北半球的升交点，相对春分点的经度。",
        "detail": "它决定轨道平面朝哪个方向摆放。倾角相同、升交点赤经不同的卫星，轨道面彼此错开。",
        "reading": "同一个轨道面内运行的卫星（如星链壳层）往往倾角、升交点赤经都很接近。",
    },
    {
        "key": "argPerigee",
        "label": "近地点幅角",
        "unit": "度（°）",
        "rawKeys": ["ARG_OF_PERIGEE", "ARG_OF_PER", "ARG_OF_PERICENTER", "argPerigee"],
        "group": "orbit",
        "summary": "沿轨道从升交点量到近地点的角度。",
        "detail": "它描述椭圆轨道在轨道面内的朝向；对接近正圆的轨道，这个角度对形状几乎没有影响。",
        "reading": "圆轨道目标（偏心率接近 0）的近地点幅角参考意义不大。",
    },
    {
        "key": "meanAnomaly",
        "label": "平近点角",
        "unit": "度（°）",
        "rawKeys": ["MEAN_ANOMALY", "meanAnomaly"],
        "group": "orbit",
        "summary": "历元时刻卫星在轨道上的位置。",
        "detail": "从近地点起算的平均角度，用来定位卫星在轨道上的位置：0° 在近地点附近，180° 在远地点附近。",
        "reading": "它和历元、平运动一起决定卫星此刻在哪里。",
    },
    {
        "key": "bstar",
        "label": "B* 阻力项",
        "unit": "1/地球半径",
        "rawKeys": ["BSTAR", "bstar"],
        "group": "orbit",
        "summary": "大气阻力系数，反映目标受大气拖拽的程度。",
        "detail": "B* 综合了目标面质比与大气密度的影响，数值越大轨道衰减越快。AOE 规范里以紧凑科学计数法给出（如 98593-4 表示 0.98593×10⁻⁴）。",
        "reading": "低轨、大面质比目标（如星链）通常 B* 更大，寿命也更短。",
    },
    {
        "key": "revNum",
        "label": "历元轨道圈数",
        "unit": "圈",
        "rawKeys": ["REV_AT_EPOCH", "revAtEpoch"],
        "group": "orbit",
        "summary": "从发射到历元时刻，目标累计绕地球的圈数。",
        "detail": "每绕地球一圈加 1，可用来粗略估算目标在轨时间与轨道周期。",
        "reading": "圈数很大（几万圈）通常说明它在轨时间较长。",
    },
    {
        "key": "sourceObjectType",
        "label": "原始类型标注",
        "rawKeys": ["OBJECT_TYPE（接口原文）"],
        "group": "identity",
        "summary": "数据源给出的对象类型原文，便于与中文类型对照。",
        "detail": "例如 PAYLOAD、DEBRIS、ROCKET BODY。使用整理过的快照时该字段来自整理结果；实时接口未返回时会按名称推断。",
        "reading": "用于核对表格中的中文类型是否合理。",
    },
    {
        "key": "period",
        "label": "轨道周期",
        "unit": "分钟",
        "rawKeys": ["由 MEAN_MOTION 换算"],
        "group": "derived",
        "summary": "绕地球一圈需要的时间。",
        "detail": "轨道周期 = 1440 ÷ 平运动（圈/天）。它是理解卫星快慢最直观的指标。",
        "reading": "约 90 分钟是低地球轨道的典型值；约 1436 分钟是地球静止轨道。",
    },
    {
        "key": "altitude",
        "label": "平均轨道高度",
        "unit": "km",
        "rawKeys": ["由 MEAN_MOTION 换算"],
        "group": "derived",
        "summary": "按平运动换算出的等效圆轨道高度。",
        "detail": "先用开普勒第三定律从平运动求出半长轴 a，再减去地球半径 6371 km。偏心率较大的目标，平均高度只能作为参考。",
        "reading": "低地球轨道（LEO）一般 200~2000 km；中轨道（MEO）约 20000 km；地球静止轨道约 35786 km。",
    },
    {
        "key": "perigee",
        "label": "近地点高度",
        "unit": "km",
        "rawKeys": ["由 MEAN_MOTION、ECCENTRICITY 换算"],
        "group": "derived",
        "summary": "椭圆轨道上离地球最近的点的高度。",
        "detail": "近地点高度 = 半长轴 × (1 − 偏心率) − 地球半径。",
        "reading": "近地点低于约 200 km 的目标，大气阻力明显，可能很快再入大气层。",
    },
    {
        "key": "apogee",
        "label": "远地点高度",
        "unit": "km",
        "rawKeys": ["由 MEAN_MOTION、ECCENTRICITY 换算"],
        "group": "derived",
        "summary": "椭圆轨道上离地球最远的点的高度。",
        "detail": "远地点高度 = 半长轴 × (1 + 偏心率) − 地球半径。",
        "reading": "近地点与远地点高度差越大，轨道越扁。",
    },
]

_DOC_MAP: Dict[str, Dict[str, Any]] = {doc["key"]: doc for doc in FIELD_DOCS}


def get_field_doc(key: str) -> Optional[Dict[str, Any]]:
    return _DOC_MAP.get(key)


def _format_number(value: float, digits: int = 2) -> str:
    if not math.isfinite(value):
        return "—"
    return f"{value:.{digits}f}"


def _format_scientific(value: float) -> str:
    if not math.isfinite(value):
        return "—"
    if value == 0:
        return "0"
    return f"{value:.4e}"


def format_field_value(item: CatalogItem, key: str) -> str:
    """读取归一化字段的展示文本。"""
    if key == "name":
        return item.name
    if key == "norad":
        return str(item.norad)
    if key == "type":
        return TYPE_LABEL[item.type]
    if key == "objectId":
        return item.object_id or "—"
    if key == "epoch":
        return item.epoch.replace("T", " ").replace("Z", " UTC") if item.epoch else "—"
    if key == "meanMotion":
        return f"{item.mean_motion:.5f}"
    if key == "meanMotionDot":
        return _format_scientific(item.mean_motion_dot)
    if key == "eccentricity":
        return f"{item.eccentricity:.7f}"
    if key == "inclination":
        return f"{item.inclination:.4f}°"
    if key == "raan":
        return f"{item.raan:.4f}°"
    if key == "argPerigee":
        return f"{item.arg_perigee:.4f}°"
    if key == "meanAnomaly":
        return f"{item.mean_anomaly:.4f}°"
    if key == "bstar":
        return _format_scientific(item.bstar)
    if key == "revNum":
        return str(item.rev_num)
    if key == "sourceObjectType":
        return item.source_object_type or "—"
    if key == "period":
        return _format_number(orbital_period_minutes(item), 1)
    if key == "altitude":
        return _format_number(approximate_altitude_km(item), 0)
    if key == "perigee":
        return _format_number(perigee_altitude_km(item), 0)
    if key == "apogee":
        return _format_number(apogee_altitude_km(item), 0)
    return "—"
