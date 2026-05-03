"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { getInvestmentPopularity } from "@/lib/debrief-operations"
import { TrendingUp } from "lucide-react"

const INVESTMENT_TYPE_COLORS = {
  eco: "#edae49",
  sust: "#16a34a",
  balanced: "#f97316",
} as const

export default function MostPopularInvestments({ gameMode, sessionName }: { gameMode: string; sessionName?: string | null }) {
  const [investments, setInvestments] = useState<Array<{ investment_id: string; investment_name: string; teams_count: number; investment_type: "eco" | "sust" | "balanced" }>>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadInvestments()
  }, [gameMode, sessionName])

  const loadInvestments = async () => {
    try {
      const data = await getInvestmentPopularity(gameMode, undefined, sessionName || undefined)
      setInvestments(data)
    } catch (error) {
      console.error("Error loading investment popularity:", error)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return <Card><CardContent className="py-8 text-center text-slate-500">Loading...</CardContent></Card>
  }

  return (
    <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0', maxWidth: '560px', margin: '0 auto', width: '70%' }}>
      <CardHeader style={{ padding: '1.5rem' }}>
        <CardTitle style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
          <TrendingUp className="h-6 w-6" style={{ color: '#f59e0b' }} />
          Most Popular Investments
        </CardTitle>
      </CardHeader>
      <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {investments.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#64748b', padding: '1rem', letterSpacing: '-0.02em' }}>No investments purchased yet</p>
          ) : (
            investments.map((investment, index) => {
              return (
                <div
                  key={investment.investment_id}
                  style={{
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    borderRadius: '0.5rem',
                    padding: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minWidth: '3rem',
                      height: '2.5rem',
                      borderRadius: '0.375rem',
                      backgroundColor: '#000000',
                      color: '#ffffff',
                      fontWeight: '700',
                      fontSize: '1rem',
                      letterSpacing: '-0.02em'
                    }}>
                      #{index + 1}
                    </div>
                    <span style={{ fontWeight: '500', color: '#0f172a', letterSpacing: '-0.02em', fontSize: '0.875rem' }}>
                      <span style={{ color: INVESTMENT_TYPE_COLORS[investment.investment_type], fontWeight: 700 }}>{investment.investment_id}</span>
                      {" - "}
                      {investment.investment_name}
                    </span>
                    <span style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", color: INVESTMENT_TYPE_COLORS[investment.investment_type], letterSpacing: "-0.01em" }}>
                      {investment.investment_type === "eco" ? "Eco" : investment.investment_type === "sust" ? "Sustainable" : "Balanced"}
                    </span>
                  </div>
                  <Badge style={{ backgroundColor: '#fef3c7', color: '#edae49', padding: '0.375rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', letterSpacing: '-0.02em', borderRadius: '9999px' }}>
                    {investment.teams_count} {investment.teams_count === 1 ? "Team" : "Teams"}
                  </Badge>
                </div>
              )
            })
          )}
        </div>
      </CardContent>
    </Card>
  )
}

