# 架构说明

## 系统边界

项目由静态 React 前端、仓库内单一 JSON 数据文件和 GitHub Actions 采集发布任务组成。浏览器只读取 `public/data/market-data.json`，不直接访问外部行情接口。

## 数据流

1. Actions 在工作日 23:30 UTC 或手动触发。
2. Python 采集器请求中证指数官网和 Yahoo Finance。
3. 采集器按交易所本地时区转换日期，合并重叠区间并执行结构、顺序、日期和跳变校验。
4. 校验成功后原子替换 JSON 文件，只有内容变化时才提交。
5. 同一 workflow 运行前端类型检查、构建和 GitHub Pages 发布。

## 前端

React 负责页面状态和区间选择，ECharts 负责时间轴、多序列折线和 tooltip。数据缺失使用 `null`，ECharts 保持 `connectNulls: false`，因此不同市场的休市日会断线。

## 目录

- `src/` 前端组件、数据处理和样式
- `scripts/collect_data.py` 采集、合并和校验
- `public/data/market-data.json` 静态数据契约
- `tests/` 采集器单元测试
- `.github/workflows/deploy.yml` 采集与 Pages 发布
