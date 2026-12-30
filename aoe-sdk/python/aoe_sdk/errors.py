from __future__ import annotations

from typing import Optional


class AoeApiError(Exception):
    """AOE 接口调用与数据解析相关的统一错误类型。"""

    def __init__(
        self,
        message: str,
        hint: Optional[str] = None,
        status: Optional[int] = None,
        cause: Optional[BaseException] = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.hint = hint
        self.status = status
        self.cause = cause

    def __str__(self) -> str:
        return self.message
