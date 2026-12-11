import type { DataPoint, IndexSeries, MarketData, RangeKey } from './types'

export const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: '1m', label: '1月' },
  { key: '3m', label: '3月' },
  { key: 'ytd', label: '今年以来' },
  { key: '1y', label: '1年' },
  { key: 'all', label: '全部' },
]

export const EMPTY_DATA: MarketData = {
  schemaVersion: 1,
  generatedAt: '',
  status: 'empty',
  commonLatestDate: null,
  indices: [],
}

export async function loadMarketData(): Promise<MarketData> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/market-data.json`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`数据文件加载失败（${response.status}）`)
  return response.json() as Promise<MarketData>
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return '暂无'
  return date.replaceAll('-', '.')
}

export function formatUpdatedAt(value: string): string {
  if (!value) return '尚未采集'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    hour12: false,
    timeZone: 'Asia/Shanghai',
  }).format(parsed)
}

function addMonths(date: Date, months: number): Date {
  const next = new Date(date)
  next.setMonth(next.getMonth() - months)
  return next
}

export function getRangeStart(latestDate: string, range: RangeKey): string {
  const latest = new Date(`${latestDate}T12:00:00Z`)
  if (range === 'all') return '0000-01-01'
  if (range === 'ytd') return `${latest.getUTCFullYear()}-01-01`
  const months = range === '1m' ? 1 : range === '3m' ? 3 : 12
  return addMonths(latest, months).toISOString().slice(0, 10)
}

export function filterPoints(points: DataPoint[], start: string, end: string): DataPoint[] {
  return points.filter((point) => point.date >= start && point.date <= end)
}

export function normalizePoints(points: DataPoint[]): DataPoint[] {
  const first = points.find((point) => point.close > 0)
  if (!first) return []
  return points.map((point) => ({
    ...point,
    close: (point.close / first.close) * 100,
  }))
}

export function getLatestPoint(series: IndexSeries): DataPoint | null {
  return series.points.at(-1) ?? null
}

export function getPreviousPoint(series: IndexSeries): DataPoint | null {
  return series.points.at(-2) ?? null
}

export function getPeriodReturn(series: IndexSeries, range: RangeKey, latestDate: string): number | null {
  const start = getRangeStart(latestDate, range)
  const selected = filterPoints(series.points, start, latestDate)
  const first = selected[0]
  const last = selected.at(-1)
  if (!first || !last || first.close === 0) return null
  return ((last.close - first.close) / first.close) * 100
}

export function getUnionDates(series: IndexSeries[], start: string, end: string): string[] {
  const dates = new Set<string>()
  series.forEach((item) => filterPoints(item.points, start, end).forEach((point) => dates.add(point.date)))
  return [...dates].sort()
}

export function getCommonLatestDate(indices: IndexSeries[]): string | null {
  if (!indices.length) return null
  const dateSets = indices.map((index) => new Set(index.points.map((point) => point.date)))
  const common = [...dateSets[0]].filter((date) => dateSets.every((set) => set.has(date)))
  return common.sort().at(-1) ?? null
}
