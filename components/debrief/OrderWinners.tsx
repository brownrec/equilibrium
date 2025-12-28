"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { getOrderWinnersCount } from "@/lib/debrief-operations"
import { Trophy } from "lucide-react"

export default function OrderWinners({ gameMode }: { gameMode: string }) {
  const [winners, setWinners] = useState<Array<{ team_name: string; orders_won: number }>>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadWinners()
  }, [gameMode])

  const loadWinners = async () => {
    try {
      const data = await getOrderWinnersCount(gameMode)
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
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trophy className="h-6 w-6 text-amber-500" />
          Most Order Winners
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {winners.length === 0 ? (
            <p className="text-center text-slate-500 py-4">No orders won yet</p>
          ) : (
            winners.map((winner, index) => (
              <div
                key={index}
                className={`flex items-center justify-between p-3 rounded-lg border ${
                  index === 0
                    ? "border-amber-300 bg-amber-50"
                    : index === 1
                    ? "border-slate-300 bg-slate-50"
                    : index === 2
                    ? "border-orange-300 bg-orange-50"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full font-bold text-sm ${
                      index === 0
                        ? "bg-amber-400 text-white"
                        : index === 1
                        ? "bg-slate-300 text-white"
                        : index === 2
                        ? "bg-orange-300 text-white"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {index + 1}
                  </div>
                  <span className="font-medium text-slate-800">{winner.team_name}</span>
                </div>
                <Badge variant="secondary" className="bg-blue-100 text-blue-700">
                  {winner.orders_won} {winner.orders_won === 1 ? "Order" : "Orders"}
                </Badge>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  )
}

