"use client"

import { useEffect, useMemo, useState } from "react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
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

const CHART_HEIGHT = 450

function TrendsChart({
  title,
  dataByCategory,
  yAxisLabel,
}: {
  title: string
  dataByCategory: Record<TrendCategory, DisplayTrendPoint[]>
  yAxisLabel: string
}) {
  const [selectedCategory, setSelectedCategory] = useState<TrendCategory>("eco")
  const [chartWidth, setChartWidth] = useState(() => {
    if (typeof window === "undefined") return 900
    return Math.max(720, Math.min(1200, Math.floor(window.innerWidth - 180)))
  })

  const legendItems: Array<{ key: TrendCategory; label: string }> = [
    { key: "eco", label: "ECO-dominant" },
    { key: "sust", label: "SUST-dominant" },
    { key: "balanced", label: "Balanced" },
  ]
  const selectedData = dataByCategory[selectedCategory] || []
  const maxValue =
    selectedData.length === 0
      ? 0
      : selectedData.reduce((max, point) => Math.max(max, point.eco, point.sust, point.balanced), 0)
  const isAllZeroSeries = selectedData.every(
    (point) => point.eco === 0 && point.sust === 0 && point.balanced === 0
  )
  const yMax = Math.max(4, Math.ceil(maxValue * 1.1))
  const selectedCategoryLabel = selectedCategory === "eco" ? "ECO" : selectedCategory === "sust" ? "SUST" : "BALANCED"

  useEffect(() => {
    const updateWidth = () => {
      const next = Math.max(720, Math.min(1200, Math.floor(window.innerWidth - 180)))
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
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", justifyContent: "center", marginTop: "0.55rem" }}>
          {(["eco", "sust", "balanced"] as TrendCategory[]).map((category) => (
            <Button
              key={category}
              onClick={() => setSelectedCategory(category)}
              style={{
                backgroundColor: selectedCategory === category ? CATEGORY_COLORS[category] : "#ffffff",
                color: selectedCategory === category ? "#ffffff" : "#374151",
                border: "1px solid #e2e8f0",
                borderRadius: "0.5rem",
                padding: "0.4rem 0.9rem",
                fontSize: "0.875rem",
                fontWeight: 500,
                minWidth: "90px",
                letterSpacing: "-0.02em",
              }}
            >
              {category === "eco" ? "ECO" : category === "sust" ? "SUST" : "BALANCED"}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent style={{ padding: "0.75rem 1rem 1rem 1rem", minWidth: 0, overflow: "visible" }}>
        <div
          className="debrief-recharts-mount"
          style={{
            width: "100%",
            minHeight: CHART_HEIGHT,
            minWidth: 280,
            overflowX: "auto",
            overflowY: "visible",
          }}
        >
          <LineChart
            width={chartWidth}
            height={CHART_HEIGHT}
            data={selectedData}
            margin={{ top: 20, right: 30, left: 60, bottom: 60 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              dataKey="round"
              tick={{ fontSize: 12, fill: "#64748b" }}
              axisLine={{ stroke: "#94a3b8", strokeWidth: 1 }}
              label={{ value: "Round", position: "insideBottom", offset: -5, style: { fontSize: "0.875rem", fill: "#64748b" } }}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, yMax]}
              tick={{ fontSize: 12, fill: "#64748b" }}
              axisLine={{ stroke: "#94a3b8", strokeWidth: 1 }}
              label={{ value: yAxisLabel, angle: -90, position: "insideLeft", style: { fontSize: "0.875rem", fill: "#64748b", textAnchor: "middle" } }}
            />
            <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
            <Tooltip
              contentStyle={{ backgroundColor: "white", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: "0.875rem" }}
              cursor={{ stroke: "#94a3b8", strokeWidth: 1 }}
            />
            <Line
              isAnimationActive={false}
              type="monotone"
              dataKey="eco"
              name="ECO-dominant"
              stroke={CATEGORY_COLORS.eco}
              strokeWidth={3}
              dot={{ r: isAllZeroSeries ? 5 : 4, fill: CATEGORY_COLORS.eco }}
              activeDot={{ r: 6, fill: CATEGORY_COLORS.eco }}
            />
            <Line
              isAnimationActive={false}
              type="monotone"
              dataKey="sust"
              name="SUST-dominant"
              stroke={CATEGORY_COLORS.sust}
              strokeWidth={3}
              dot={{ r: isAllZeroSeries ? 5 : 4, fill: CATEGORY_COLORS.sust }}
              activeDot={{ r: 6, fill: CATEGORY_COLORS.sust }}
            />
            <Line
              isAnimationActive={false}
              type="monotone"
              dataKey="balanced"
              name="Balanced"
              stroke={CATEGORY_COLORS.balanced}
              strokeWidth={3}
              dot={{ r: isAllZeroSeries ? 5 : 4, fill: CATEGORY_COLORS.balanced }}
              activeDot={{ r: 6, fill: CATEGORY_COLORS.balanced }}
            />
          </LineChart>
        </div>
        {isAllZeroSeries && (
          <p style={{ margin: "0.35rem 0 0", textAlign: "center", fontSize: "0.8rem", color: "#64748b", letterSpacing: "-0.02em" }}>
            No cumulative records yet for the selected {selectedCategoryLabel} category in this session.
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
  const gameLength = getGameLength(gameMode)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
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

  const createZeroSeries = (rounds: number): CategoryTrendPoint[] =>
    Array.from({ length: Math.max(1, rounds) }, (_, idx) => ({
      round: idx + 1,
      eco: 0,
      env: 0,
      soc: 0,
      balanced: 0,
    }))

  const mapToDisplaySeries = (series: CategoryTrendPoint[]): DisplayTrendPoint[] =>
    series.map((point) => ({
      round: point.round,
      eco: point.eco,
      sust: point.env + point.soc,
      balanced: point.balanced,
    }))

  const mapCategorySeries = (source: Record<TrendCategory, CategoryTrendPoint[]>): Record<TrendCategory, DisplayTrendPoint[]> => {
    const fallback = createZeroSeries(gameLength)
    return {
      eco: mapToDisplaySeries(source.eco.length > 0 ? source.eco : fallback),
      sust: mapToDisplaySeries(source.sust.length > 0 ? source.sust : fallback),
      balanced: mapToDisplaySeries(source.balanced.length > 0 ? source.balanced : fallback),
    }
  }

  if (loading) {
    return (
      <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0" }}>
        <CardContent style={{ padding: "1.5rem", textAlign: "center", color: "#64748b" }}>Loading trends analysis...</CardContent>
      </Card>
    )
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <div style={{ backgroundColor: "#dcfce7", border: "1px solid #bbf7d0", borderRadius: "999px", padding: "0.45rem 1rem", minWidth: "fit-content" }}>
          <span style={{ fontSize: "1rem", fontWeight: 600, color: "#166534", letterSpacing: "-0.02em", display: "block", textAlign: "center" }}>
            Trends Analysis
          </span>
        </div>
      </div>
      <TrendsChart
        title="Investment trend among teams"
        dataByCategory={mapCategorySeries(investmentTrend)}
        yAxisLabel="Number of investments"
      />
      <TrendsChart
        title="Order trends among teams"
        dataByCategory={mapCategorySeries(bidTrend)}
        yAxisLabel="Number of bids"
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
      {!hasData && (
        <p style={{ margin: 0, textAlign: "center", fontSize: "0.82rem", color: "#64748b", letterSpacing: "-0.02em" }}>
          No trend records yet; showing zero baseline graph.
        </p>
      )}
    </div>
  )
}
