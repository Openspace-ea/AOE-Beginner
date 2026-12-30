"""运行示例：先 pip install -e .，再设置环境变量 AOE_TOKEN，然后 python examples/basic.py"""

import os

from aoe_sdk import AoeClient, TYPE_LABEL, approximate_altitude_km, orbital_period_minutes

token = os.environ.get("AOE_TOKEN")
if not token:
    raise SystemExit("请先设置环境变量 AOE_TOKEN")

client = AoeClient(token=token)

test = client.test_connection()
print("连接测试:", test.message)
if not test.ok:
    raise SystemExit(1)

result = client.list(
    on_progress=lambda p: print(f"[{p.stage}] {p.label} - {p.detail}")
    if p.detail
    else None
)

print(f"\n共 {result.meta.count} 个目标，跳过 {result.meta.skipped} 条")
for item in result.items[:10]:
    altitude = approximate_altitude_km(item)
    period = orbital_period_minutes(item)
    print(
        f"{item.norad:<6} {TYPE_LABEL[item.type]:<5} {item.name[:24]:<26} "
        f"高度 {altitude:6.0f} km  周期 {period:5.1f} min"
    )
