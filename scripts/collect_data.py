#!/usr/bin/env python3
"""采集中证 A500、恒生指数和标普 500 的日收盘数据。"""

from __future__ import annotations

import argparse
import json
import os
import tempfile
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "public" / "data" / "market-data.json"
START_DATE = "2024-09-23"
USER_AGENT = "index-compare-data-collector/0.1 (+https://github.com/index-compare)"

INDEX_CONFIG = (
    {"key": "a500", "name": "中证 A500", "shortName": "A500", "symbol": "000510", "currency": "CNY", "timezone": "Asia/Shanghai", "source": "中证指数"},
    {"key": "hsi", "name": "恒生指数", "shortName": "恒生", "symbol": "^HSI", "currency": "HKD", "timezone": "Asia/Hong_Kong", "source": "Yahoo Finance"},
    {"key": "sp500", "name": "标普 500", "shortName": "标普 500", "symbol": "^GSPC", "currency": "USD", "timezone": "America/New_York", "source": "Yahoo Finance"},
)


class CollectionError(RuntimeError):
    """数据采集或校验失败。"""


def http_json(url: str, attempts: int = 3, opener=urlopen) -> Any:
    """带退避重试读取 JSON。"""
    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            request = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
            with opener(request, timeout=30) as response:
                if getattr(response, "status", 200) >= 400:
                    raise CollectionError(f"HTTP {response.status}: {url}")
                return json.loads(response.read().decode("utf-8"))
        except Exception as exc:  # noqa: BLE001 - retries must handle network-library errors
            last_error = exc
            if attempt < attempts - 1:
                time.sleep(2**attempt)
    raise CollectionError(f"请求失败: {url}: {last_error}")


def parse_csindex(payload: Any) -> list[dict[str, Any]]:
    """解析中证指数官网返回的交易日和官方收盘点位。"""
    rows = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(rows, list):
        raise CollectionError("中证响应缺少 data 数组")
    points: list[dict[str, Any]] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        raw_date = str(row.get("tradeDate", ""))
        close = row.get("close")
        if len(raw_date) == 8 and close is not None:
            points.append({"date": f"{raw_date[:4]}-{raw_date[4:6]}-{raw_date[6:]}", "close": float(close)})
    return sorted(points, key=lambda point: point["date"])


def timestamp_to_local_date(timestamp: int | float, timezone_name: str) -> str:
    """将 Yahoo 时间戳转换为交易所本地日期。"""
    return datetime.fromtimestamp(float(timestamp), tz=timezone.utc).astimezone(ZoneInfo(timezone_name)).date().isoformat()


def parse_yahoo(payload: Any, timezone_name: str) -> list[dict[str, Any]]:
    """解析 Yahoo chart v8 的时间戳和官方 close 字段。"""
    try:
        result = payload["chart"]["result"][0]
        timestamps = result["timestamp"]
        closes = result["indicators"]["quote"][0]["close"]
    except (KeyError, IndexError, TypeError) as exc:
        raise CollectionError("Yahoo 响应缺少 chart result") from exc
    points = []
    for timestamp, close in zip(timestamps, closes):
        if timestamp is not None and close is not None:
            points.append({"date": timestamp_to_local_date(timestamp, timezone_name), "close": float(close)})
    return sorted(points, key=lambda point: point["date"])


def dedupe_points(points: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """按日期去重，后出现的点位覆盖旧点位。"""
    by_date = {point["date"]: point for point in points}
    return [by_date[key] for key in sorted(by_date)]


def merge_points(old: Iterable[dict[str, Any]], new: Iterable[dict[str, Any]], start: str, end: str) -> list[dict[str, Any]]:
    """将指定区间的新数据合并到旧序列。"""
    retained = [point for point in old if point["date"] < start or point["date"] > end]
    return dedupe_points([*retained, *new])


def validate_points(points: list[dict[str, Any]], today: str | None = None, max_jump_pct: float = 20.0) -> None:
    """校验日期、正数收盘点和单日异常跳变。"""
    previous_date = ""
    previous_close: float | None = None
    today = today or date.today().isoformat()
    for point in points:
        current_date = point.get("date", "")
        close = point.get("close")
        try:
            datetime.strptime(current_date, "%Y-%m-%d")
            close = float(close)
        except (TypeError, ValueError) as exc:
            raise CollectionError(f"非法数据点: {point}") from exc
        if current_date <= previous_date or current_date > today or close <= 0:
            raise CollectionError(f"数据顺序、日期或点位无效: {point}")
        if previous_close is not None and abs(close / previous_close - 1) * 100 > max_jump_pct:
            raise CollectionError(f"单日跳变超过 {max_jump_pct:.0f}%: {point}")
        previous_date, previous_close = current_date, close


def enrich_changes(points: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """计算每个交易日相对前一交易日的点位变化。"""
    result = []
    previous: float | None = None
    for point in points:
        current = float(point["close"])
        item = dict(point)
        if previous is not None:
            item["change"] = round(current - previous, 6)
            item["changePct"] = round((current / previous - 1) * 100, 6)
        result.append(item)
        previous = current
    return result


def load_existing() -> dict[str, Any]:
    if not DATA_PATH.exists():
        return {"schemaVersion": 1, "status": "empty", "indices": []}
    try:
        return json.loads(DATA_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise CollectionError(f"无法读取已有数据文件: {DATA_PATH}") from exc


def request_points(config: dict[str, str], start: str, end: str) -> list[dict[str, Any]]:
    if config["key"] == "a500":
        query = urlencode({"indexCode": config["symbol"], "startDate": start.replace("-", ""), "endDate": end.replace("-", "")})
        url = f"https://www.csindex.com.cn/csindex-home/perf/index-perf?{query}"
        return parse_csindex(http_json(url))
    period1 = int(datetime.strptime(start, "%Y-%m-%d").replace(tzinfo=ZoneInfo(config["timezone"])).timestamp())
    period2 = int((datetime.strptime(end, "%Y-%m-%d") + timedelta(days=1)).replace(tzinfo=ZoneInfo(config["timezone"])).timestamp())
    query = urlencode({"period1": period1, "period2": period2, "interval": "1d", "events": "history", "includeAdjustedClose": "false"})
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{config['symbol']}?{query}"
    return parse_yahoo(http_json(url), config["timezone"])


def collect(start: str, end: str) -> dict[str, Any]:
    """采集、合并和校验完整数据集。"""
    existing = load_existing()
    old_by_key = {item.get("key"): item for item in existing.get("indices", [])}
    indices = []
    for config in INDEX_CONFIG:
        points = request_points(config, start, end)
        merged = merge_points(old_by_key.get(config["key"], {}).get("points", []), points, start, end)
        validate_points(merged)
        indices.append({**config, "points": enrich_changes(merged)})
    common_dates = set(indices[0]["points"][i]["date"] for i in range(len(indices[0]["points"])))
    for index in indices[1:]:
        common_dates &= {point["date"] for point in index["points"]}
    return {"schemaVersion": 1, "generatedAt": datetime.now(timezone.utc).isoformat(), "status": "ok", "commonLatestDate": max(common_dates) if common_dates else None, "indices": indices}


def write_if_changed(payload: dict[str, Any]) -> bool:
    """原子写入数据文件，并返回内容是否发生变化。"""
    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    if DATA_PATH.exists():
        existing = json.loads(DATA_PATH.read_text(encoding="utf-8"))
        comparable_existing = {key: value for key, value in existing.items() if key != "generatedAt"}
        comparable_payload = {key: value for key, value in payload.items() if key != "generatedAt"}
        if comparable_existing == comparable_payload:
            return False
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=DATA_PATH.parent, delete=False) as handle:
        handle.write(serialized)
        temp_path = Path(handle.name)
    os.replace(temp_path, DATA_PATH)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start-date", default=None)
    parser.add_argument("--end-date", default=None)
    args = parser.parse_args()
    existing = load_existing()
    latest = max((point["date"] for index in existing.get("indices", []) for point in index.get("points", [])), default=None)
    end = args.end_date or date.today().isoformat()
    start = args.start_date or ((date.fromisoformat(latest) - timedelta(days=7)).isoformat() if latest else START_DATE)
    payload = collect(start, end)
    changed = write_if_changed(payload)
    print(json.dumps({"changed": changed, "start": start, "end": end, "commonLatestDate": payload["commonLatestDate"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
