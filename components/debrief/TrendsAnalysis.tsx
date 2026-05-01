"use client"

import { useEffect, useMemo, useState } from "react"
import { Line, LineChart, CartesianGrid, Tooltip, XAxis, YAxis, ResponsiveContainer } from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getTrendsAnalysisData, CategoryTrendPoint } from "@/lib/debrief-operations"
import { getGameLength } from "@/lib/game-mode-utils"

type TrendsAnalysisProps = {
  gameMode: string
  sessionName?: string | null
}

const CATEGORY_COLORS = {
  eco: "#edae49",
  env: "#00798c",
  soc: "#d1495b",
  balanced: "#64748b",
}

function TrendsChart({
  title,
  data,
}: {
  title: string
  data: CategoryTrendPoint[]
}) {
  return (
    <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0" }}>
      <CardHeader style={{ padding: "1rem 1rem 0.5rem 1rem" }}>
        <CardTitle style={{ fontSize: "1rem", fontWeight: 600, color: "#0f172a", letterSpacing: "-0.02em" }}>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent style={{ padding: "0.75rem 1rem 1rem 1rem" }}>
        <div style={{ width: "100%", height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 12, right: 20, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="round" tick={{ fontSize: 12, fill: "#64748b" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} />
              <Tooltip />
              <Line type="monotone" dataKey="eco" name="ECO-dominant" stroke={CATEGORY_COLORS.eco} strokeWidth={2.5} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="env" name="ENV-dominant" stroke={CATEGORY_COLORS.env} strokeWidth={2.5} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="soc" name="SOC-dominant" stroke={CATEGORY_COLORS.soc} strokeWidth={2.5} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="balanced" name="Balanced" stroke={CATEGORY_COLORS.balanced} strokeWidth={2.5} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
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

  if (loading) {
    return (
      <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0" }}>
        <CardContent style={{ padding: "1.5rem", textAlign: "center", color: "#64748b" }}>Loading trends analysis...</CardContent>
      </Card>
    )
  }

  if (!hasData) {
    return (
      <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0" }}>
        <CardHeader style={{ padding: "1rem" }}>
          <CardTitle style={{ fontSize: "1.125rem", fontWeight: 600, color: "#0f172a", letterSpacing: "-0.02em" }}>
            Trends Analysis
          </CardTitle>
        </CardHeader>
        <CardContent style={{ padding: "0 1rem 1rem 1rem", color: "#64748b" }}>
          No trend data found for this session.
        </CardContent>
      </Card>
    )
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0" }}>
        <CardHeader style={{ padding: "1rem" }}>
          <CardTitle style={{ fontSize: "1.125rem", fontWeight: 600, color: "#0f172a", letterSpacing: "-0.02em" }}>
            Trends Analysis
          </CardTitle>
        </CardHeader>
      </Card>
      <TrendsChart
        title="Teams investing by category over rounds (cumulative)"
        data={investmentTrend}
      />
      <TrendsChart
        title="Teams bidding by order category over rounds (cumulative)"
        data={bidTrend}
      />
    </div>
  )
}
