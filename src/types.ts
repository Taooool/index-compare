export type RangeKey = '1m' | '3m' | 'ytd' | '1y' | 'all'

export type IndexKey = 'a500' | 'hsi' | 'sp500'

export interface DataPoint {
  date: string
  close: number
  change?: number
  changePct?: number
}

export interface IndexSeries {
  key: IndexKey
  name: string
  shortName: string
  symbol: string
  currency: string
  timezone: string
  source: string
  points: DataPoint[]
}

export interface MarketData {
  schemaVersion: number
  generatedAt: string
  status: 'ok' | 'empty' | 'error'
  message?: string
  commonLatestDate: string | null
  indices: IndexSeries[]
}

export interface RangeOption {
  key: RangeKey
  label: string
}
