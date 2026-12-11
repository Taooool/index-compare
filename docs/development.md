# 开发与发布

## 环境

- Node.js 22 或兼容的现代 LTS
- Python 3.12+
- npm

## 常用命令

```bash
npm install
npm run dev
npm run build
npm test
python3 scripts/collect_data.py --start-date 2024-09-23 --end-date 2026-12-11
```

采集器失败时不会写入新数据。运行真实采集前应确认外部数据源可访问，并检查生成 JSON 的日期顺序和点位范围。

## 发布流程

推送 `main` 会构建并发布当前仓库数据。定时和手动运行会先采集数据，校验成功后提交变更，再构建 Pages。GitHub Pages Source 需要设置为 GitHub Actions。

## 变更规范

涉及数据格式、采集来源、归一化算法或部署权限时，同步更新架构文档、接口文档和 ADR。不要提交 API 密钥、个人令牌或其他凭据。
