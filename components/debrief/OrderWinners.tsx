"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { getOrderWinnersCount } from "@/lib/debrief-operations"
import { Trophy } from "lucide-react"

export default function OrderWinners({ gameMode, sessionName }: { gameMode: string; sessionName?: string | null }) {
  const [winners, setWinners] = useState<Array<{ team_name: string; orders_won: number }>>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadWinners()
  }, [gameMode, sessionName])

  const loadWinners = async () => {
    try {
      const data = await getOrderWinnersCount(gameMode, sessionName || undefined)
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
    <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
      <CardHeader style={{ padding: '1.5rem' }}>
        <CardTitle style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Trophy className="h-6 w-6" style={{ color: '#f59e0b' }} />
          Most Order Winners
        </CardTitle>
        <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
          Teams ranked by total orders won.
        </p>
      </CardHeader>
      <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {winners.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#64748b', padding: '1rem', letterSpacing: '-0.02em' }}>No orders won yet</p>
          ) : (
            winners.map((winner, index) => {
              const isTop3 = index < 3
              return (
                <Card
                  key={index}
                  style={{
                    backgroundColor: isTop3 ? (index === 0 ? '#fef3c7' : index === 1 ? '#f3f4f6' : '#fed7aa') : '#ffffff',
                    border: `2px solid ${isTop3 ? (index === 0 ? '#fbbf24' : index === 1 ? '#9ca3af' : '#fb923c') : '#e2e8f0'}`,
                    borderRadius: '0.5rem',
                    boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)'
                  }}
                >
                  <CardContent style={{ padding: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '2rem',
                        height: '2rem',
                        borderRadius: '9999px',
                        backgroundColor: isTop3 ? (index === 0 ? '#fbbf24' : index === 1 ? '#9ca3af' : '#fb923c') : '#e2e8f0',
                        color: '#ffffff',
                        fontWeight: '700',
                        fontSize: '0.875rem',
                        letterSpacing: '-0.02em'
                      }}>
                        {index + 1}
                      </div>
                      <span style={{ fontWeight: '500', color: '#0f172a', letterSpacing: '-0.02em' }}>{winner.team_name}</span>
                    </div>
                    <Badge style={{ backgroundColor: '#fef3c7', color: '#92400e', padding: '0.25rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                      {winner.orders_won} {winner.orders_won === 1 ? "Order" : "Orders"} Won
                    </Badge>
                  </CardContent>
                </Card>
              )
            })
          )}
        </div>
      </CardContent>
    </Card>
  )
}

