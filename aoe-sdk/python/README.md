# aoe-sdk

太空地图 AOE 轨道数据接口的 Python SDK，仅依赖标准库，支持 Python 3.9+。

字段词典、格式与坐标系速查、OpenAPI 规范与 Postman 集合见 [AOE 文档站](https://openspace-ea.com/aoe-docs/)。

## 安装

```bash
pip install aoe-sdk
```

本地开发：

```bash
cd python
pip install -e .
```

## 使用

```python
import os
from aoe_sdk import AoeClient

client = AoeClient(
    token=os.environ["AOE_TOKEN"],
    # base_url="https://spacemapper.cn",
    # channel="KY",
    # timeout=60.0,
)

# 测试连接
print(client.test_connection())

# 拉取全量数据（带进度回调）
result = client.list(on_progress=lambda p: print(p.stage, p.label, p.detail or ""))
print(result.meta.count, result.items[0].name)

# 单个目标
iss = client.get_by_norad(25544)
print(iss.name, iss.inclination)

# 带统计摘要的快照
snapshot = client.snapshot()
print(snapshot.summary.counts)
```

## 工具函数

```python
from aoe_sdk import (
    to_omm,
    orbital_period_minutes,
    semi_major_axis_km,
    approximate_altitude_km,
    perigee_altitude_km,
    apogee_altitude_km,
    TYPE_LABEL,
    FIELD_DOCS,
    format_field_value,
    normalize_records,
    summarize_items,
)

item = result.items[0]
to_omm(item)                       # 可直接用于 sgp4 库的 OMM / 轨道根数
orbital_period_minutes(item)       # 轨道周期（分钟）
approximate_altitude_km(item)      # 平均高度（km）
format_field_value(item, "inclination")  # '51.6400°'
```

## 错误处理

接口与解析错误统一抛出 `AoeApiError`，包含 `message`、`hint`、`status`。

```python
from aoe_sdk import AoeApiError

try:
    client.list()
except AoeApiError as error:
    print(error.message, error.hint, error.status)
```

## 测试

```bash
python -m unittest discover -s tests -v
```

完整字段说明见仓库根目录 [docs/FIELDS.md](../docs/FIELDS.md)。
