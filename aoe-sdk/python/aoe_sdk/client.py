from __future__ import annotations

import json
import time
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from .errors import AoeApiError
from .normalize import (
    clean_token,
    extract_api_message,
    extract_list,
    normalize_base_url,
    normalize_records,
    summarize_items,
)
from .types import (
    CatalogItem,
    ConnectionTestResult,
    DatasetSnapshot,
    PullProgress,
    PullResult,
    SnapshotMeta,
)

Transport = Callable[[str, Dict[str, str], float], Tuple[int, str]]


def _default_transport(url: str, headers: Dict[str, str], timeout: float) -> Tuple[int, str]:
    request = Request(url, headers=headers, method="GET")
    try:
        with urlopen(request, timeout=timeout) as response:  # noqa: S310 - 固定访问 AOE 接口
            status = response.getcode()
            text = response.read().decode("utf-8", errors="replace")
            return status, text
    except HTTPError as error:
        text = error.read().decode("utf-8", errors="replace") if error.fp else ""
        return error.code, text


class AoeClient:
    """AOE 轨道数据客户端。"""

    def __init__(
        self,
        token: str,
        base_url: str = "https://spacemapper.cn",
        channel: str = "KY",
        timeout: float = 60.0,
        transport: Optional[Transport] = None,
    ) -> None:
        self.token = clean_token(token)
        self.base_url = normalize_base_url(base_url)
        self.channel = (channel or "KY").strip()
        self.timeout = timeout
        self._transport = transport or _default_transport

    def build_list_url(self, params: Optional[Dict[str, Any]] = None) -> str:
        """生成列表接口 URL，便于调试。"""
        query: List[Tuple[str, str]] = [("channel", self.channel), ("format", "json")]
        for key, value in (params or {}).items():
            if value is not None and value != "":
                query.append((key, str(value)))
        return f"{self.base_url}/cgi/orbital/aoe/list?{urlencode(query)}"

    def _assert_token(self) -> None:
        if not self.token:
            raise AoeApiError("还没有填写 API Key，请传入 token。")
        if any(ch.isspace() for ch in self.token):
            raise AoeApiError("API Key 中间包含空白字符，请检查是否复制完整。")

    def _request(self, params: Dict[str, Any]) -> Any:
        url = self.build_list_url(params)
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/json",
            "User-Agent": "aoe-sdk-python/0.1.0",
        }
        try:
            status, text = self._transport(url, headers, self.timeout)
        except (TimeoutError, OSError, URLError) as cause:
            raise AoeApiError(
                f"无法连接到 AOE 接口，请检查网络连接或 base_url 是否正确。",
                hint=str(cause),
                cause=cause,
            ) from cause

        if status in (401, 403):
            raise AoeApiError(
                f"鉴权失败（HTTP {status}）：API Key 无效、已过期，或 Token 申请尚未通过审核。",
                hint="请确认 Token 是否完整，以及是否已开通 AOE 接口权限。",
                status=status,
            )
        if status < 200 or status >= 300:
            raise AoeApiError(
                f"接口返回异常状态 HTTP {status}",
                hint=text[:200] if text else None,
                status=status,
            )
        try:
            return json.loads(text)
        except ValueError as cause:
            raise AoeApiError(
                "接口返回的内容不是合法 JSON，可能被网关拦截或 Token 权限不足。",
                hint=text[:200],
                cause=cause,
            ) from cause

    def _fetch_records(self, params: Dict[str, Any]) -> List[Any]:
        self._assert_token()
        payload = self._request(params)
        records = extract_list(payload)
        if not records:
            code, msg = extract_api_message(payload)
            if msg and (code is None or code != 0):
                raise AoeApiError(
                    f"接口返回提示：{msg}",
                    hint="常见原因：API Key 无效、未登录授权、或该通道暂无数据。",
                )
        return records

    def list(
        self,
        params: Optional[Dict[str, Any]] = None,
        on_progress: Optional[Callable[[PullProgress], None]] = None,
    ) -> PullResult:
        """拉取 AOE 列表并归一化。"""
        started = time.perf_counter()

        def report(progress: PullProgress) -> None:
            if on_progress is not None:
                on_progress(progress)

        report(PullProgress(stage="validate", label="校验 API Key 与接口地址"))
        self._assert_token()
        url = self.build_list_url(params)

        report(PullProgress(stage="request", label="发起请求", detail=url))
        payload = self._request(params or {})

        elapsed_ms = (time.perf_counter() - started) * 1000
        report(
            PullProgress(
                stage="download",
                label="数据接收完成",
                detail=f"耗时 {elapsed_ms / 1000:.1f} 秒",
                elapsed_ms=elapsed_ms,
            )
        )

        report(PullProgress(stage="parse", label="解析 JSON 数据"))
        records = extract_list(payload)
        if not records:
            _, msg = extract_api_message(payload)
            raise AoeApiError(
                f"接口返回提示：{msg}" if msg else "接口返回了空列表，请检查参数或稍后重试。",
                hint="常见原因：API Key 无效、未登录授权、或该通道暂无数据。" if msg else None,
            )

        report(
            PullProgress(
                stage="normalize",
                label="清洗与归一化字段",
                detail=f"共 {len(records)} 条原始记录",
            )
        )
        items, _, skipped = normalize_records(records)
        if not items:
            raise AoeApiError(
                "接口有返回数据，但没有一条包含有效的轨道根数（NORAD 编号、历元、平运动）。",
                hint="请确认请求的是 AOE 轨道列表接口，且 format=json。",
            )

        fetched_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        report(
            PullProgress(
                stage="done",
                label="完成",
                detail=f"有效 {len(items)} 条，跳过 {skipped} 条",
            )
        )
        meta = SnapshotMeta(
            source="AOE (spacemapper) 实时接口",
            exported_at=fetched_at,
            fetched_at=fetched_at,
            count=len(items),
            source_count=len(records),
            skipped=skipped,
        )
        return PullResult(items=items, meta=meta, raw_sample=records[0])

    def test_connection(self, norad: int = 25544) -> ConnectionTestResult:
        """用单个目标（默认国际空间站 25544）探测 Token 是否可用。"""
        if not self.token:
            return ConnectionTestResult(ok=False, message="请先填写 API Key。")
        try:
            records = self._fetch_records({"catId": str(norad)})
            if records:
                return ConnectionTestResult(
                    ok=True,
                    message=f"连接成功：已取到目标 {norad} 的轨道数据。",
                    item_count=len(records),
                )
            return ConnectionTestResult(
                ok=True,
                message=f"连接成功：接口可访问（未返回 {norad}，可继续拉取全量列表）。",
            )
        except AoeApiError as error:
            message = f"{error.message}（{error.hint}）" if error.hint else error.message
            return ConnectionTestResult(ok=False, message=message, status=error.status)

    def get_by_norad(self, norad: int) -> Optional[CatalogItem]:
        """按 NORAD 编号查询单个目标；未找到返回 None。"""
        records = self._fetch_records({"catId": str(norad)})
        items, _, _ = normalize_records(records)
        for item in items:
            if item.norad == norad:
                return item
        return items[0] if items else None

    def snapshot(
        self,
        params: Optional[Dict[str, Any]] = None,
        on_progress: Optional[Callable[[PullProgress], None]] = None,
    ) -> DatasetSnapshot:
        """拉取并返回带统计摘要的快照。"""
        result = self.list(params, on_progress=on_progress)
        return DatasetSnapshot(
            items=result.items,
            meta=result.meta,
            summary=summarize_items(result.items),
        )
