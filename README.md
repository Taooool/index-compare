# 全球市场三大指数

一个部署在 GitHub Pages 上的静态指数比较面板，展示中证 A500、恒生指数和标普 500 的日线收盘数据。

## 本地开发

```bash
npm install
npm run dev
```

生产构建与 Python 采集器测试：

```bash
npm run build
npm test
```

## 数据口径

- 中证 A500 使用中证指数官网的 `000510` 官方收盘点位。
- 恒生指数和标普 500 使用 Yahoo Finance chart 接口的 `^HSI`、`^GSPC` 官方 `close` 字段。
- 日期按各交易所本地时区保存为 ISO 日期。A 股和港股使用亚洲本地日期，美股使用纽约本地日期。
- 每个区间内各指数的首个可用点位归一化为 100。缺失交易日保留为空值，曲线断开。
- 页面使用静态 JSON，不在浏览器端请求行情接口。数据由 GitHub Actions 工作日 23:30 UTC 更新。

## 首次回填

在 GitHub Actions 中手动运行 `Collect data and deploy Pages`，可选填写 `start_date` 和 `end_date`。不填写时默认从中证 A500 发布日 2024-09-23 开始回填。

## GitHub Pages

创建名为 `index-compare` 的公开仓库后，将本目录推送到 `main`，在仓库设置中将 Pages 的 Source 设为 GitHub Actions。工作流会负责采集、提交数据、构建和部署。

数据源可能存在一到两个交易日延迟。项目用于市场数据观察，不构成投资建议。

## 文档

- [架构说明](docs/architecture.md)
- [数据接口契约](docs/api.md)
- [开发与发布](docs/development.md)
- [ADR 001](docs/adr/001-static-index-data-pipeline.md)

## 许可证

MIT
