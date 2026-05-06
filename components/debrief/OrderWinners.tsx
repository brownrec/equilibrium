"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { getOrderWinnersCount } from "@/lib/debrief-operations"
import { Trophy } from "lucide-react"
import { STRATEGY_COLORS } from "@/lib/debrief-operations"

const DOMINANCE_COLORS = {
  eco: STRATEGY_COLORS.eco,
  sust: STRATEGY_COLORS.sust,
  balanced: STRATEGY_COLORS.balanced,
  unknown: "#64748b",
} as const

export default function OrderWinners({ gameMode, sessionName }: { gameMode: string; sessionName?: string | null }) {
  const [winners, setWinners] = useState<Array<{ team_name: string; orders_won: number; dominance: "eco" | "sust" | "balanced" | "unknown" }>>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadWinners()
  }, [gameMode, sessionName])

  const loadWinners = async () => {
    try {
      const data = await getOrderWinnersCount(gameMode, undefined, sessionName || undefined)
      setWinners(data)
    } catch (error) {
      console.error("Error loading order winners:", error)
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
          <Trophy className="h-6 w-6" style={{ color: '#f59e0b' }} />
          Most Order Winners
        </CardTitle>
      </CardHeader>
      <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {winners.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#64748b', padding: '1rem', letterSpacing: '-0.02em' }}>No orders won yet</p>
          ) : (
            winners.map((winner, index) => {
              return (
                <div
                  key={index}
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
                    <span style={{ fontWeight: '700', color: DOMINANCE_COLORS[winner.dominance], letterSpacing: '-0.02em', fontSize: '0.875rem' }}>{winner.team_name}</span>
                  </div>
                  <Badge style={{ backgroundColor: '#fef3c7', color: '#edae49', padding: '0.375rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', letterSpacing: '-0.02em', borderRadius: '9999px' }}>
                    {winner.orders_won} {winner.orders_won === 1 ? "Order" : "Orders"} Won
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

