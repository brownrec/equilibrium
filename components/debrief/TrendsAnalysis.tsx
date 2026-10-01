"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  CategoryTrendPoint,
  getTrendsAnalysisData,
  STRATEGY_COLORS,
} from "@/lib/debrief-operations"
import { getGameLength } from "@/lib/game-mode-utils"

type TrendsAnalysisProps = {
  gameMode: string
  sessionName?: string | null
}

type DisplayTrendPoint = {
  round: number
  eco: number
  sust: number
  balanced: number
}

type TrendCategory = "eco" | "sust" | "balanced"

const CHART_HEIGHT = 420
const CHART_LEFT = 58
const CHART_RIGHT = 28
const CHART_TOP = 18
const CHART_BOTTOM = 48

function buildLinePath(
  data: DisplayTrendPoint[],
  key: TrendCategory,
  yMax: number,
  width: number,
  height: number
): string {
  if (!data.length) return ""
  const plotW = Math.max(1, width - CHART_LEFT - CHART_RIGHT)
  const plotH = Math.max(1, height - CHART_TOP - CHART_BOTTOM)
  const n = Math.max(1, data.length - 1)
  return data
    .map((point, index) => {
      const x = CHART_LEFT + (index / n) * plotW
      const value = Math.max(0, Number(point[key] || 0))
      const y = CHART_TOP + (1 - Math.min(1, value / Math.max(1, yMax))) * plotH
      return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`
    })
    .join(" ")
}

function TrendsChart({
  title,
  data,
  yAxisLabel,
  selectedCategory,
  onCategoryChange,
}: {
  title: string
  data: DisplayTrendPoint[]
  yAxisLabel: string
  selectedCategory: TrendCategory
  onCategoryChange: (category: TrendCategory) => void
}) {
  const mountRef = useRef<HTMLDivElement | null>(null)
  const [chartWidth, setChartWidth] = useState(860)

  const legendItems: Array<{ key: TrendCategory; label: string }> = [
    { key: "eco", label: "ECO-dominant" },
    { key: "sust", label: "SUST-dominant" },
    { key: "balanced", label: "Balanced" },
  ]
  const maxValue =
    data.length === 0
      ? 0
      : data.reduce(
          (max, point) =>
            Math.max(max, Number(point.eco || 0), Number(point.sust || 0), Number(point.balanced || 0)),
          0
        )
  const isAllZeroSeries = data.every(
    (point) => Number(point.eco || 0) === 0 && Number(point.sust || 0) === 0 && Number(point.balanced || 0) === 0
  )
  const yMax = Math.max(4, Math.ceil(maxValue * 1.12))
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(yMax * ratio))

  useEffect(() => {
    const updateWidth = () => {
      // Fit the SVG to its mount; fall back to the viewport if the mount has no width yet.
      const mountWidth = mountRef.current?.getBoundingClientRect().width || 0
      const available = mountWidth > 0 ? mountWidth : window.innerWidth - 180
      setChartWidth(Math.max(320, Math.min(1100, Math.floor(available))))
    }
    updateWidth()
    const timeoutId = window.setTimeout(updateWidth, 120)
    window.addEventListener("resize", updateWidth)
    const observer =
      typeof ResizeObserver !== "undefined" && mountRef.current ? new ResizeObserver(updateWidth) : null
    if (observer && mountRef.current) observer.observe(mountRef.current)
    return () => {
      window.clearTimeout(timeoutId)
      window.removeEventListener("resize", updateWidth)
      observer?.disconnect()
    }
  }, [])

  return (
    <Card
      className="trends-debrief-chart-card"
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "0.5rem",
        boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)",
        border: "1px solid #e2e8f0",
        width: "min(100%, 920px)",
        minWidth: 0,
        margin: "0 auto",
        overflow: "visible",
      }}
    >
      <CardHeader style={{ padding: "1rem 1rem 0.5rem 1rem" }}>
        <CardTitle style={{ fontSize: "1rem", fontWeight: 600, color: "#0f172a", letterSpacing: "-0.02em", textAlign: "center" }}>
          {title}
        </CardTitle>
        <div style={{ display: "flex", justifyContent: "center", marginTop: "0.45rem", gap: "0.5rem", flexWrap: "wrap" }}>
          {(["eco", "sust", "balanced"] as TrendCategory[]).map((category) => (
            <button
              key={`${title}-${category}`}
              type="button"
              onClick={() => onCategoryChange(category)}
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: "0.5rem",
                padding: "0.34rem 0.9rem",
                fontSize: "0.8rem",
                letterSpacing: "-0.02em",
                cursor: "pointer",
                textTransform: "uppercase",
                backgroundColor: selectedCategory === category ? "#edae49" : "#ffffff",
                color: selectedCategory === category ? "#ffffff" : "#334155",
                fontWeight: selectedCategory === category ? 700 : 500,
              }}
            >
              {category}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent style={{ padding: "0.75rem 1rem 1rem 1rem", minWidth: 0, overflow: "visible" }}>
        <div
          ref={mountRef}
          className="debrief-recharts-mount trends-svg-chart-mount"
          style={{
            width: "100%",
            minHeight: CHART_HEIGHT,
            minWidth: 280,
            overflowX: "auto",
            overflowY: "visible",
          }}
        >
          {/* Native SVG (no Recharts) so global CSS cannot blank nested chart wrappers. */}
          <svg width={chartWidth} height={CHART_HEIGHT} role="img" aria-label={`${title} chart`}>
            <rect x={0} y={0} width={chartWidth} height={CHART_HEIGHT} fill="#ffffff" />
            {yTicks.map((tick) => {
              const y =
                CHART_TOP +
                (1 - tick / Math.max(1, yMax)) * (CHART_HEIGHT - CHART_TOP - CHART_BOTTOM)
              return (
                <g key={`ytick-${tick}`}>
                  <line
                    x1={CHART_LEFT}
                    y1={y}
                    x2={chartWidth - CHART_RIGHT}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray="3 3"
                  />
                  <text x={CHART_LEFT - 8} y={y + 4} textAnchor="end" fontSize="12" fill="#64748b">
                    {tick}
                  </text>
                </g>
              )
            })}
            <line
              x1={CHART_LEFT}
              y1={CHART_HEIGHT - CHART_BOTTOM}
              x2={chartWidth - CHART_RIGHT}
              y2={CHART_HEIGHT - CHART_BOTTOM}
              stroke="#94a3b8"
              strokeWidth="1.2"
            />
            <line
              x1={CHART_LEFT}
              y1={CHART_TOP}
              x2={CHART_LEFT}
              y2={CHART_HEIGHT - CHART_BOTTOM}
              stroke="#94a3b8"
              strokeWidth="1.2"
            />
            {data.map((point, index) => {
              const n = Math.max(1, data.length - 1)
              const x = CHART_LEFT + (index / n) * (chartWidth - CHART_LEFT - CHART_RIGHT)
              return (
                <text
                  key={`xtick-${point.round}-${index}`}
                  x={x}
                  y={CHART_HEIGHT - CHART_BOTTOM + 18}
                  textAnchor="middle"
                  fontSize="12"
                  fill="#64748b"
                >
                  {point.round}
                </text>
              )
            })}
            <path
              d={buildLinePath(data, "eco", yMax, chartWidth, CHART_HEIGHT)}
              fill="none"
              stroke={STRATEGY_COLORS.eco}
              strokeWidth="3"
            />
            <path
              d={buildLinePath(data, "sust", yMax, chartWidth, CHART_HEIGHT)}
              fill="none"
              stroke={STRATEGY_COLORS.sust}
              strokeWidth="3"
            />
            <path
              d={buildLinePath(data, "balanced", yMax, chartWidth, CHART_HEIGHT)}
              fill="none"
              stroke={STRATEGY_COLORS.balanced}
              strokeWidth="3"
            />
            {(["eco", "sust", "balanced"] as TrendCategory[]).map((key) =>
              data.map((point, index) => {
                const n = Math.max(1, data.length - 1)
                const x = CHART_LEFT + (index / n) * (chartWidth - CHART_LEFT - CHART_RIGHT)
                const value = Math.max(0, Number(point[key] || 0))
                const y =
                  CHART_TOP +
                  (1 - Math.min(1, value / Math.max(1, yMax))) * (CHART_HEIGHT - CHART_TOP - CHART_BOTTOM)
                return (
                  <circle
                    key={`dot-${key}-${index}`}
                    cx={x}
                    cy={y}
                    r={isAllZeroSeries ? 5 : 4}
                    fill={STRATEGY_COLORS[key]}
                  />
                )
              })
            )}
            <text x={chartWidth / 2} y={CHART_HEIGHT - 8} textAnchor="middle" fontSize="12" fill="#64748b">
              Round
            </text>
            <text
              x={16}
              y={CHART_HEIGHT / 2}
              textAnchor="middle"
              fontSize="12"
              fill="#64748b"
              transform={`rotate(-90,16,${CHART_HEIGHT / 2})`}
            >
              {yAxisLabel}
            </text>
          </svg>
        </div>
        {isAllZeroSeries && (
          <p style={{ margin: "0.35rem 0 0", textAlign: "center", fontSize: "0.8rem", color: "#64748b", letterSpacing: "-0.02em" }}>
            No records yet for this session.
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "center", paddingTop: "0.55rem", width: "100%" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.35rem" }}>
            <div style={{ fontSize: "0.82rem", color: "#475569", fontWeight: 600, letterSpacing: "-0.02em" }}>Teams</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem 1.2rem", justifyContent: "center" }}>
              {legendItems.map((item) => (
                <div key={`legend-${item.key}`} style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <span style={{ width: "16px", height: "3px", backgroundColor: STRATEGY_COLORS[item.key], borderRadius: "999px" }} />
                  <span style={{ color: "#334155", fontSize: "0.82rem", whiteSpace: "nowrap" }}>{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default function TrendsAnalysis({ gameMode, sessionName }: TrendsAnalysisProps) {
  const [investmentTrend, setInvestmentTrend] = useState<Record<TrendCategory, CategoryTrendPoint[]>>({
    eco: [],
    sust: [],
    balanced: [],
  })
  const [bidTrend, setBidTrend] = useState<Record<TrendCategory, CategoryTrendPoint[]>>({
    eco: [],
    sust: [],
    balanced: [],
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedInvestmentCategory, setSelectedInvestmentCategory] = useState<TrendCategory>("eco")
  const [selectedBidCategory, setSelectedBidCategory] = useState<TrendCategory>("eco")
  const gameLength = getGameLength(gameMode)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const trends = await getTrendsAnalysisData(gameMode, sessionName, gameLength)
        if (!mounted) return
        setInvestmentTrend(trends.investmentTrend)
        setBidTrend(trends.bidTrend)
      } catch (error) {
        console.error("Failed to load trends analysis:", error)
        if (!mounted) return
        setInvestmentTrend({ eco: [], sust: [], balanced: [] })
        setBidTrend({ eco: [], sust: [], balanced: [] })
        setLoadError("Unable to load trend data. Please refresh the page or check the session filters.")
      } finally {
        if (mounted) {
          setLoading(false)
        }
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [gameMode, sessionName, gameLength])

  const hasData = useMemo(
    () =>
      investmentTrend.eco.length > 0 ||
      investmentTrend.sust.length > 0 ||
      investmentTrend.balanced.length > 0 ||
      bidTrend.eco.length > 0 ||
      bidTrend.sust.length > 0 ||
      bidTrend.balanced.length > 0,
    [investmentTrend, bidTrend]
  )

  const strategySeriesForCategory = (
    source: Record<TrendCategory, CategoryTrendPoint[]>,
    category: TrendCategory
  ): DisplayTrendPoint[] => {
    const rows = source[category] || []
    if (!rows.length) {
      return Array.from({ length: Math.max(1, gameLength) }, (_, idx) => ({
        round: idx + 1,
        eco: 0,
        sust: 0,
        balanced: 0,
      }))
    }
    // Cumulative across rounds: each point is the running total up to that round.
    let ecoTotal = 0
    let sustTotal = 0
    let balancedTotal = 0
    return rows.map((point) => {
      ecoTotal += Number(point.eco || 0)
      sustTotal += Number(point.env || 0) + Number(point.soc || 0)
      balancedTotal += Number(point.balanced || 0)
      return {
        round: Number(point.round || 0),
        eco: Math.round(ecoTotal * 100) / 100,
        sust: Math.round(sustTotal * 100) / 100,
        balanced: Math.round(balancedTotal * 100) / 100,
      }
    })
  }

  if (loading) {
    return (
      <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0" }}>
        <CardContent style={{ padding: "1.5rem", textAlign: "center", color: "#64748b" }}>Loading trends analysis...</CardContent>
      </Card>
    )
  }

  return (
    <div className="trends-analysis-stack" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <div style={{ backgroundColor: "#dcfce7", border: "1px solid #bbf7d0", borderRadius: "999px", padding: "0.45rem 1rem", minWidth: "fit-content" }}>
          <span style={{ fontSize: "1rem", fontWeight: 600, color: "#166534", letterSpacing: "-0.02em", display: "block", textAlign: "center" }}>
            Trends Analysis
          </span>
        </div>
      </div>
      <TrendsChart
        title="Investment trend among teams"
        data={strategySeriesForCategory(investmentTrend, selectedInvestmentCategory)}
        yAxisLabel="Cumulative average investments per team (by strategy group)"
        selectedCategory={selectedInvestmentCategory}
        onCategoryChange={setSelectedInvestmentCategory}
      />
      <TrendsChart
        title="Order trends among teams"
        data={strategySeriesForCategory(bidTrend, selectedBidCategory)}
        yAxisLabel="Cumulative average bids per team (by strategy group)"
        selectedCategory={selectedBidCategory}
        onCategoryChange={setSelectedBidCategory}
      />
      {loadError && (
        <p style={{ margin: 0, textAlign: "center", fontSize: "0.82rem", color: "#b91c1c", letterSpacing: "-0.02em", fontWeight: 600 }}>
          {loadError}
        </p>
      )}
      {!hasData && (
        <p style={{ margin: 0, textAlign: "center", fontSize: "0.82rem", color: "#64748b", letterSpacing: "-0.02em" }}>
          No trend records yet; showing zero baseline graph.
        </p>
      )}
    </div>
  )
}
