import { useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts'
import type { ECharts, EChartsOption } from 'echarts'
import {
  EMPTY_DATA,
  RANGE_OPTIONS,
  filterPoints,
  formatDate,
  formatUpdatedAt,
  getLatestPoint,
  getPeriodReturn,
  getRangeStart,
  getUnionDates,
  loadMarketData,
  normalizePoints,
} from './data'
import type { DataPoint, IndexSeries, MarketData, RangeKey } from './types'
import './styles.css'

const SERIES_COLORS = ['#2676e8', '#ef7b2d', '#42a35b']

function signed(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '--'
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}%`
}

function number(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '--'
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)
}

function StatusIcon({ tone }: { tone: 'ok' | 'muted' }) {
  return <span className={`status-icon status-icon--${tone}`} aria-hidden="true" />
}

function IndexCard({ series, range, latestDate, color }: { series: IndexSeries; range: RangeKey; latestDate: string; color: string }) {
  const latest = getLatestPoint(series)
  const periodReturn = getPeriodReturn(series, range, latest?.date ?? latestDate)
  const tone = (latest?.changePct ?? 0) >= 0 ? 'positive' : 'negative'
  return (
    <article className="index-card" style={{ '--series-color': color } as React.CSSProperties}>
      <div className="card-heading">
        <span className="card-dot" />
        <div>
          <h2>{series.name}</h2>
          <p>{series.symbol}</p>
        </div>
      </div>
      <div className="card-value">{number(latest?.close)}</div>
      <div className={`card-daily card-daily--${tone}`}>
        <span>{(latest?.changePct ?? 0) >= 0 ? '▲' : '▼'}</span>
        <strong>{latest?.change === undefined ? '--' : `${latest.change >= 0 ? '+' : ''}${number(latest.change)}`}</strong>
        <strong>{signed(latest?.changePct)}</strong>
      </div>
      <div className="card-meta">
        <span>区间涨跌 <b className={periodReturn !== null && periodReturn >= 0 ? 'positive-text' : 'negative-text'}>{signed(periodReturn)}</b></span>
        <span>数据日期 <b>{formatDate(latest?.date)}</b></span>
      </div>
    </article>
  )
}

function MarketChart({ indices, range, latestDate }: { indices: IndexSeries[]; range: RangeKey; latestDate: string }) {
  const chartRef = useRef<HTMLDivElement>(null)
  const instanceRef = useRef<ECharts | null>(null)
  const start = getRangeStart(latestDate, range)
  const dates = useMemo(() => getUnionDates(indices, start, latestDate), [indices, start, latestDate])

  useEffect(() => {
    if (!chartRef.current || !indices.length || !dates.length) return
    const chart = echarts.init(chartRef.current)
    instanceRef.current = chart
    const byDate = new Map(indices.map((series) => [series.key, new Map(filterPoints(series.points, start, latestDate).map((point) => [point.date, point]))]))
    const options: EChartsOption = {
      animation: false,
      color: SERIES_COLORS,
      grid: { left: 52, right: 18, top: 34, bottom: 58 },
      legend: { bottom: 4, left: 'center', itemWidth: 24, itemHeight: 2, icon: 'roundRect', textStyle: { color: '#596273', fontSize: 12 } },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: '#1e2632',
        borderWidth: 0,
        textStyle: { color: '#fff', fontSize: 12 },
        formatter: (params) => {
          const items = (Array.isArray(params) ? params : [params]) as Array<{ axisValue?: string | number; seriesIndex?: number; value?: unknown }>
          const date = String(items[0]?.axisValue ?? '')
          const rows = items.map((item) => {
            const seriesIndex = item.seriesIndex ?? 0
            const series = indices[seriesIndex]
            const point = byDate.get(series.key)?.get(date)
            const normalized = typeof item.value === 'object' && Array.isArray(item.value) ? item.value[1] : null
            return `<div class="tooltip-row"><span><i style="background:${SERIES_COLORS[seriesIndex]}"></i>${series.shortName}</span><b>${point ? `${Number(normalized).toFixed(2)}（${number(point.close)}）` : '无交易数据'}</b></div>`
          }).join('')
          return `<div class="tooltip-date">${formatDate(date)}</div>${rows}`
        },
      },
      xAxis: { type: 'time', axisLine: { lineStyle: { color: '#c5cad3' } }, axisLabel: { color: '#7b8492', fontSize: 11 }, splitLine: { show: true, lineStyle: { color: '#e7eaf0' } } },
      yAxis: { type: 'value', scale: true, axisLabel: { color: '#7b8492', fontSize: 11, formatter: (value: number) => value.toFixed(0) }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: '#e7eaf0' } } },
      series: indices.map((series, index) => {
        const selected = filterPoints(series.points, start, latestDate)
        const normalized = normalizePoints(selected)
        const valueMap = new Map(normalized.map((point) => [point.date, point.close]))
        return { name: series.shortName, type: 'line', showSymbol: false, smooth: false, connectNulls: false, lineStyle: { width: 2.5 }, emphasis: { focus: 'series' }, data: dates.map((date) => [date, valueMap.get(date) ?? null]) }
      }),
    }
    chart.setOption(options)
    const resize = () => chart.resize()
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      chart.dispose()
      instanceRef.current = null
    }
  }, [dates, indices, latestDate, range, start])

  return <div ref={chartRef} className="chart" aria-label="三大指数归一化收益曲线" />
}

function App() {
  const [data, setData] = useState<MarketData>(EMPTY_DATA)
  const [range, setRange] = useState<RangeKey>('all')
  const [error, setError] = useState('')

  useEffect(() => {
    loadMarketData().then(setData).catch((reason: Error) => setError(reason.message))
  }, [])

  const latestDate = data.indices.reduce((latest, series) => Math.max(latest, Date.parse(`${getLatestPoint(series)?.date ?? '0000-01-01'}T12:00:00Z`)), 0)
  const latestDateText = latestDate ? new Date(latestDate).toISOString().slice(0, 10) : data.commonLatestDate ?? ''
  const isEmpty = Boolean(error) || data.status !== 'ok' || !data.indices.length || !latestDateText

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <h1>全球市场三大指数</h1>
          <p className="subtitle">中证 A500 · 恒生指数 · 标普 500</p>
        </div>
        <div className="update-status"><StatusIcon tone={isEmpty ? 'muted' : 'ok'} /><span>{isEmpty ? '等待首次数据采集' : `最近更新 ${formatUpdatedAt(data.generatedAt)}`}</span></div>
      </header>

      {isEmpty ? (
        <section className="empty-state">
          <div className="empty-mark">∿</div>
          <h2>等待首次数据采集</h2>
          <p>{error || '页面将在 GitHub Actions 成功采集后显示真实收盘数据。'}</p>
        </section>
      ) : (
        <>
          <section className="summary-grid" aria-label="指数摘要">
            {data.indices.map((series, index) => <IndexCard key={series.key} series={series} range={range} latestDate={latestDateText} color={SERIES_COLORS[index]} />)}
          </section>
          <section className="chart-panel">
            <div className="panel-heading"><div><h2>归一化收益曲线</h2><p>区间首个交易日 = 100 · 数据按各市场本地收盘日记录</p></div><span className="common-date">共同数据日期 {formatDate(data.commonLatestDate)}</span></div>
            <div className="range-tabs" role="tablist" aria-label="选择时间区间">
              {RANGE_OPTIONS.map((option) => <button key={option.key} className={range === option.key ? 'active' : ''} onClick={() => setRange(option.key)} role="tab" aria-selected={range === option.key}>{option.label}</button>)}
            </div>
            <MarketChart indices={data.indices} range={range} latestDate={latestDateText} />
          </section>
        </>
      )}

      <footer className="page-footer"><span>每日收盘数据 · 静态页面自动更新</span></footer>
    </main>
  )
}

export default App
