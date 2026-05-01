"use client"

import { useEffect, useMemo, useState } from "react"
import { Line, LineChart, CartesianGrid, Tooltip, XAxis, YAxis, ResponsiveContainer } from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { getTrendsAnalysisData, CategoryTrendPoint } from "@/lib/debrief-operations"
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

  const legendItems: Array<{ key: TrendCategory; label: string }> = [
    { key: "eco", label: "ECO-dominant" },
    { key: "sust", label: "SUST-dominant" },
    { key: "balanced", label: "Balanced" },
  ]
  const selectedData = dataByCategory[selectedCategory] || []
  const maxValue = selectedData.reduce((max, point) => {
    return Math.max(max, point.eco, point.sust, point.balanced)
  }, 0)
  const yMax = Math.max(4, Math.ceil(maxValue * 1.1))

  return (
    <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0", width: "min(100%, 920px)", margin: "0 auto" }}>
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
      <CardContent style={{ padding: "0.75rem 1rem 1rem 1rem" }}>
        <div style={{ width: "100%", height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={selectedData} margin={{ top: 12, right: 20, left: 40, bottom: 30 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="round" tick={{ fontSize: 12, fill: "#64748b" }} label={{ value: "Round", position: "insideBottom", offset: -8, style: { fontSize: 12, fill: "#64748b" } }} />
              <YAxis allowDecimals={false} domain={[0, yMax]} tick={{ fontSize: 12, fill: "#64748b" }} label={{ value: yAxisLabel, angle: -90, position: "insideLeft", style: { fontSize: 12, fill: "#64748b", textAnchor: "middle" } }} />
              <Tooltip />
              <Line type="monotone" dataKey="eco" name="ECO-dominant" stroke={CATEGORY_COLORS.eco} strokeWidth={2.7} dot={{ r: 4, fill: CATEGORY_COLORS.eco }} activeDot={{ r: 6, fill: CATEGORY_COLORS.eco }} />
              <Line type="monotone" dataKey="sust" name="SUST-dominant" stroke={CATEGORY_COLORS.sust} strokeWidth={2.7} dot={{ r: 4, fill: CATEGORY_COLORS.sust }} activeDot={{ r: 6, fill: CATEGORY_COLORS.sust }} />
              <Line type="monotone" dataKey="balanced" name="Balanced" stroke={CATEGORY_COLORS.balanced} strokeWidth={2.7} dot={{ r: 4, fill: CATEGORY_COLORS.balanced }} activeDot={{ r: 6, fill: CATEGORY_COLORS.balanced }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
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
  const gameLength = getGameLength(gameMode)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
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
      {!hasData && (
        <p style={{ margin: 0, textAlign: "center", fontSize: "0.82rem", color: "#64748b", letterSpacing: "-0.02em" }}>
          No trend records yet; showing zero baseline graph.
        </p>
      )}
    </div>
  )
}
