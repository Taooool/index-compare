# 数据接口契约

正式数据文件为 `public/data/market-data.json`。

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-11T15:30:00+00:00",
  "status": "ok",
  "commonLatestDate": "2026-12-10",
  "indices": [
    {
      "key": "a500",
      "name": "中证 A500",
      "shortName": "A500",
      "symbol": "000510",
      "currency": "CNY",
      "timezone": "Asia/Shanghai",
      "source": "中证指数",
      "points": [
        {"date": "2024-09-23", "close": 1000.0, "change": 0.0, "changePct": 0.0}
      ]
    }
  ]
}
```

`date` 是交易所本地交易日。`close` 是官方收盘点位。`change` 与 `changePct` 相对同一指数的前一个交易日计算。`commonLatestDate` 是三个指数都存在点位的最后日期，只用于页面同步状态。

空状态文件的 `status` 为 `empty`，`indices` 为空，前端显示等待采集状态。
