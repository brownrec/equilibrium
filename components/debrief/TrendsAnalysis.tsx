"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts"
import {
  CategoryTrendPoint,
  DebriefNumericalBriefing,
  getDebriefNumericalBriefing,
  getTrendsAnalysisData,
} from "@/lib/debrief-operations"
import { getGameLength } from "@/lib/game-mode-utils"

type TrendsAnalysisProps = {
  gameMode: string
  sessionName?: string | null
}

const CATEGORY_COLORS = {
  eco: "#edae49",
  sust: "#00798c",
  balanced: "#d1495b",
}

type DisplayTrendPoint = {
  round: number
  eco: number
  sust: number
  balanced: number
}

type TrendCategory = "eco" | "sust" | "balanced"

const CHART_HEIGHT = 420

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
  const chartContainerRef = useRef<HTMLDivElement | null>(null)
  const [chartWidth, setChartWidth] = useState(() => {
    if (typeof window === "undefined") return 860
    return Math.max(760, Math.min(1200, Math.floor(window.innerWidth - 180)))
  })

  const legendItems: Array<{ key: TrendCategory; label: string }> = [
    { key: "eco", label: "ECO-dominant" },
    { key: "sust", label: "SUST-dominant" },
    { key: "balanced", label: "Balanced" },
  ]
  const maxValue =
    data.length === 0
      ? 0
      : data.reduce((max, point) => Math.max(max, point.eco, point.sust, point.balanced), 0)
  const isAllZeroSeries = data.every(
    (point) => point.eco === 0 && point.sust === 0 && point.balanced === 0
  )
  const yMax = Math.max(4, Math.ceil(maxValue * 1.12))

  useEffect(() => {
    const updateWidth = () => {
      const measuredWidth = chartContainerRef.current?.clientWidth || 0
      const next = measuredWidth > 340 ? measuredWidth : Math.max(760, Math.min(1200, Math.floor(window.innerWidth - 180)))
      setChartWidth(next)
    }
    updateWidth()
    const timeoutId = window.setTimeout(updateWidth, 120)
    window.addEventListener("resize", updateWidth)
    return () => {
      window.clearTimeout(timeoutId)
      window.removeEventListener("resize", updateWidth)
    }
  }, [])

  return (
    <Card
      className="trends-debrief-chart-card"
      style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0", width: "min(100%, 920px)", minWidth: 0, margin: "0 auto" }}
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
          ref={chartContainerRef}
          className="debrief-recharts-mount"
          style={{
            width: "100%",
            minHeight: CHART_HEIGHT,
            minWidth: 280,
            overflowX: "auto",
            overflowY: "visible",
          }}
        >
          <LineChart width={chartWidth} height={CHART_HEIGHT} data={data} margin={{ top: 18, right: 24, left: 48, bottom: 44 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="round" tick={{ fontSize: 12, fill: "#64748b" }} label={{ value: "Round", position: "insideBottom", offset: -6, style: { fill: "#64748b", fontSize: 12 } }} />
            <YAxis
              tick={{ fontSize: 12, fill: "#64748b" }}
              domain={[0, yMax]}
              label={{ value: yAxisLabel, angle: -90, position: "insideLeft", style: { fill: "#64748b", fontSize: 12, textAnchor: "middle" } }}
            />
            <Tooltip
              contentStyle={{ backgroundColor: "white", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: "0.8rem" }}
              formatter={(value: any, name: any) => [Number(value || 0), name]}
            />
            <Line type="monotone" dataKey="eco" name="ECO-dominant" stroke={CATEGORY_COLORS.eco} strokeWidth={3} dot={{ r: 4, fill: CATEGORY_COLORS.eco }} />
            <Line type="monotone" dataKey="sust" name="SUST-dominant" stroke={CATEGORY_COLORS.sust} strokeWidth={3} dot={{ r: 4, fill: CATEGORY_COLORS.sust }} />
            <Line type="monotone" dataKey="balanced" name="Balanced" stroke={CATEGORY_COLORS.balanced} strokeWidth={3} dot={{ r: 4, fill: CATEGORY_COLORS.balanced }} />
          </LineChart>
        </div>
        {isAllZeroSeries && (
          <p style={{ margin: "0.35rem 0 0", textAlign: "center", fontSize: "0.8rem", color: "#64748b", letterSpacing: "-0.02em" }}>
            No cumulative records yet for this session.
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "center", paddingTop: "0.55rem", width: "100%" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.35rem" }}>
            <div style={{ fontSize: "0.82rem", color: "#475569", fontWeight: 600, letterSpacing: "-0.02em" }}>Teams</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem 1.2rem", justifyContent: "center" }}>
              {legendItems.map((item) => (
                <div key={`legend-${item.key}`} style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <span style={{ width: "16px", height: "3px", backgroundColor: CATEGORY_COLORS[item.key], borderRadius: "999px" }} />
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

function dominanceDisplay(d: "eco" | "sust" | "balanced") {
  return d === "eco" ? "ECO-dominant" : d === "sust" ? "SUST-dominant" : "Balanced"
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
  const [briefing, setBriefing] = useState<DebriefNumericalBriefing | null>(null)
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
        const [trends, numBriefing] = await Promise.all([
          getTrendsAnalysisData(gameMode, sessionName, gameLength),
          getDebriefNumericalBriefing(gameMode, sessionName, gameLength),
        ])
        if (!mounted) return
        setInvestmentTrend(trends.investmentTrend)
        setBidTrend(trends.bidTrend)
        setBriefing(numBriefing)
      } catch (error) {
        console.error("Failed to load trends analysis:", error)
        if (!mounted) return
        setInvestmentTrend({ eco: [], sust: [], balanced: [] })
        setBidTrend({ eco: [], sust: [], balanced: [] })
        setBriefing(null)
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
  }, [gameMode, sessionName])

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
    return rows.map((point) => ({
      round: Number(point.round),
      eco: Number(point.eco || 0),
      sust: Number(point.env || 0) + Number(point.soc || 0),
      balanced: Number(point.balanced || 0),
    }))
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
        yAxisLabel="Cumulative investments"
        selectedCategory={selectedInvestmentCategory}
        onCategoryChange={setSelectedInvestmentCategory}
      />
      <TrendsChart
        title="Order trends among teams"
        data={strategySeriesForCategory(bidTrend, selectedBidCategory)}
        yAxisLabel="Cumulative bids"
        selectedCategory={selectedBidCategory}
        onCategoryChange={setSelectedBidCategory}
      />
      {briefing && (
        <Card
          className="trends-debrief-chart-card"
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "0.5rem",
            boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)",
            border: "1px solid #e2e8f0",
            width: "min(100%, 920px)",
            margin: "0 auto",
          }}
        >
          <CardHeader style={{ padding: "1rem 1.25rem 0.35rem 1.25rem" }}>
            <CardTitle style={{ fontSize: "1rem", fontWeight: 600, color: "#0f172a", textAlign: "center" }}>
              Session numerical summary
            </CardTitle>
            <p style={{ margin: "0.35rem 0 0", fontSize: "0.8rem", color: "#64748b", textAlign: "center", lineHeight: 1.5 }}>
              End-of-session strategy labels match leaderboard points (ECO vs ENV+SOC vs balanced). Investments use inferred purchase round vs first bid timestamps. The order
              trends chart plots cumulative bids; totals below refer to adjudicated wins in the closing rounds.
            </p>
          </CardHeader>
          <CardContent style={{ padding: "0.85rem 1.25rem 1.25rem", fontSize: "0.85rem", color: "#334155", lineHeight: 1.55 }}>
            <p style={{ margin: "0 0 0.65rem", fontWeight: 600 }}>
              {briefing.lastRoundsLabel}: new investments counted ={" "}
              <span style={{ color: "#0f172a" }}>{briefing.investmentsLastRounds}</span>
              ; orders won (all teams) = <span style={{ color: "#0f172a" }}>{briefing.ordersWonLastRounds}</span>.
            </p>
            <p style={{ margin: "0 0 0.35rem", fontWeight: 600 }}>
              Most investments: {briefing.bestByInvestments.team_name} ({dominanceDisplay(briefing.bestByInvestments.dominance)}
              ; {briefing.bestByInvestments.universe != null ? `Universe ${briefing.bestByInvestments.universe}` : "No universe"}
              ), {briefing.bestByInvestments.investments_total} purchase{briefing.bestByInvestments.investments_total === 1 ? "" : "s"}.
            </p>
            <p style={{ margin: "0 0 0.75rem", fontWeight: 600 }}>
              Fewest investments: {briefing.worstByInvestments.team_name} ({dominanceDisplay(briefing.worstByInvestments.dominance)}
              ; {briefing.worstByInvestments.universe != null ? `Universe ${briefing.worstByInvestments.universe}` : "No universe"}
              ), {briefing.worstByInvestments.investments_total} purchase{briefing.worstByInvestments.investments_total === 1 ? "" : "s"}.
            </p>
            <p style={{ margin: "0 0 0.35rem", fontWeight: 600 }}>
              Most orders won: {briefing.bestByOrders.team_name} ({dominanceDisplay(briefing.bestByOrders.dominance)}
              ; {briefing.bestByOrders.universe != null ? `Universe ${briefing.bestByOrders.universe}` : "No universe"}
              ), {briefing.bestByOrders.orders_won_total} win{briefing.bestByOrders.orders_won_total === 1 ? "" : "s"}.
            </p>
            <p style={{ margin: 0, fontWeight: 600 }}>
              Fewest orders won: {briefing.worstByOrders.team_name} ({dominanceDisplay(briefing.worstByOrders.dominance)}
              ; {briefing.worstByOrders.universe != null ? `Universe ${briefing.worstByOrders.universe}` : "No universe"}
              ), {briefing.worstByOrders.orders_won_total} win{briefing.worstByOrders.orders_won_total === 1 ? "" : "s"}.
            </p>
          </CardContent>
        </Card>
      )}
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
