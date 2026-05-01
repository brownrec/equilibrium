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
  sust: "#0ea5a4",
  balanced: "#64748b",
}

type DisplayTrendPoint = {
  round: number
  eco: number
  sust: number
  balanced: number
}

type TrendMetric = "eco" | "sust" | "balanced"

function TrendsChart({
  title,
  data,
  yAxisLabel,
}: {
  title: string
  data: DisplayTrendPoint[]
  yAxisLabel: string
}) {
  const [visibleMetrics, setVisibleMetrics] = useState<Record<TrendMetric, boolean>>({
    eco: true,
    sust: true,
    balanced: true,
  })

  const toggleMetric = (metric: TrendMetric) => {
    setVisibleMetrics((prev) => ({
      ...prev,
      [metric]: !prev[metric],
    }))
  }

  const legendItems: Array<{ key: TrendMetric; label: string }> = [
    { key: "eco", label: "ECO-dominant" },
    { key: "sust", label: "SUST-dominant" },
    { key: "balanced", label: "Balanced" },
  ]

  return (
    <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0", width: "min(100%, 920px)", margin: "0 auto" }}>
      <CardHeader style={{ padding: "1rem 1rem 0.5rem 1rem" }}>
        <CardTitle style={{ fontSize: "1rem", fontWeight: 600, color: "#0f172a", letterSpacing: "-0.02em" }}>
          {title}
        </CardTitle>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", justifyContent: "center", marginTop: "0.55rem" }}>
          {legendItems.map((item) => (
            <Button
              key={item.key}
              onClick={() => toggleMetric(item.key)}
              style={{
                backgroundColor: visibleMetrics[item.key] ? "#0f172a" : "#ffffff",
                color: visibleMetrics[item.key] ? "#ffffff" : "#475569",
                border: "1px solid #d1d5db",
                borderRadius: "0.5rem",
                padding: "0.4rem 0.9rem",
                fontSize: "0.8rem",
                fontWeight: 500,
                minWidth: "84px",
              }}
            >
              {item.key.toUpperCase()}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent style={{ padding: "0.75rem 1rem 1rem 1rem" }}>
        <div style={{ width: "100%", height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 12, right: 20, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="round" tick={{ fontSize: 12, fill: "#64748b" }} label={{ value: "Rounds", position: "insideBottom", offset: -2, style: { fontSize: 12, fill: "#64748b" } }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} label={{ value: yAxisLabel, angle: -90, position: "insideLeft", style: { fontSize: 12, fill: "#64748b", textAnchor: "middle" } }} />
              <Tooltip />
              {visibleMetrics.eco && (
                <Line type="monotone" dataKey="eco" name="ECO-dominant" stroke={CATEGORY_COLORS.eco} strokeWidth={2.5} dot={{ r: 2 }} />
              )}
              {visibleMetrics.sust && (
                <Line type="monotone" dataKey="sust" name="SUST-dominant" stroke={CATEGORY_COLORS.sust} strokeWidth={2.5} dot={{ r: 2 }} />
              )}
              {visibleMetrics.balanced && (
                <Line type="monotone" dataKey="balanced" name="Balanced" stroke={CATEGORY_COLORS.balanced} strokeWidth={2.5} dot={{ r: 2 }} />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div style={{ display: "flex", justifyContent: "center", paddingTop: "0.55rem", width: "100%" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem 1.2rem", justifyContent: "center" }}>
            {legendItems.filter((item) => visibleMetrics[item.key]).map((item) => (
              <div key={`legend-${item.key}`} style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                <span style={{ width: "16px", height: "3px", backgroundColor: CATEGORY_COLORS[item.key], borderRadius: "999px" }} />
                <span style={{ color: "#334155", fontSize: "0.82rem", whiteSpace: "nowrap" }}>{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default function TrendsAnalysis({ gameMode, sessionName }: TrendsAnalysisProps) {
  const [investmentTrend, setInvestmentTrend] = useState<CategoryTrendPoint[]>([])
  const [bidTrend, setBidTrend] = useState<CategoryTrendPoint[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      try {
        const gameLength = getGameLength(gameMode)
        const trends = await getTrendsAnalysisData(gameMode, sessionName, gameLength)
        if (!mounted) return
        setInvestmentTrend(trends.investmentTrend)
        setBidTrend(trends.bidTrend)
      } catch (error) {
        console.error("Failed to load trends analysis:", error)
        if (!mounted) return
        setInvestmentTrend([])
        setBidTrend([])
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
    () => investmentTrend.length > 0 || bidTrend.length > 0,
    [investmentTrend.length, bidTrend.length]
  )

  const mapToDisplaySeries = (series: CategoryTrendPoint[]): DisplayTrendPoint[] =>
    series.map((point) => ({
      round: point.round,
      eco: point.eco,
      sust: point.env + point.soc,
      balanced: point.balanced,
    }))

  if (loading) {
    return (
      <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0" }}>
        <CardContent style={{ padding: "1.5rem", textAlign: "center", color: "#64748b" }}>Loading trends analysis...</CardContent>
      </Card>
    )
  }

  if (!hasData) {
    return (
      <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0", width: "min(100%, 920px)", margin: "0 auto" }}>
        <CardContent style={{ padding: "1rem", color: "#64748b" }}>
          No trend data found for this session.
        </CardContent>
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
        title="Teams investing by category over rounds (cumulative)"
        data={mapToDisplaySeries(investmentTrend)}
        yAxisLabel="Number of investments"
      />
      <TrendsChart
        title="Teams bidding by order category over rounds (cumulative)"
        data={mapToDisplaySeries(bidTrend)}
        yAxisLabel="Number of bids"
      />
    </div>
  )
}
