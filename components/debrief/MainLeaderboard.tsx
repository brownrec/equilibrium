"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams } from "@/lib/team-operations"
import { TeamData } from "@/lib/team-operations"
import { ArrowUpDown } from "lucide-react"

type SortField = "credits" | "eco_points" | "env_points" | "soc_points"

export default function MainLeaderboard({ gameMode }: { gameMode: string }) {
  const [teams, setTeams] = useState<TeamData[]>([])
  const [sortField, setSortField] = useState<SortField>("credits")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadTeams()
  }, [gameMode])

  const loadTeams = async () => {
    try {
      const allTeams = await getAllTeams(gameMode)
      setTeams(allTeams)
    } catch (error) {
      console.error("Error loading teams:", error)
    } finally {
      setLoading(false)
    }
  }

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc")
    } else {
      setSortField(field)
      setSortDirection("desc")
    }
  }

  const sortedTeams = [...teams].sort((a, b) => {
    const aValue = a[sortField] || 0
    const bValue = b[sortField] || 0
    return sortDirection === "asc" ? aValue - bValue : bValue - aValue
  })

  if (loading) {
    return <Card><CardContent className="py-8 text-center text-slate-500">Loading...</CardContent></Card>
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>Main Leaderboard</span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSort("eco_points")}
              className={sortField === "eco_points" ? "bg-blue-50" : ""}
            >
              <ArrowUpDown className="h-3 w-3 mr-1" />
              Eco
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSort("env_points")}
              className={sortField === "env_points" ? "bg-green-50" : ""}
            >
              <ArrowUpDown className="h-3 w-3 mr-1" />
              Env
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSort("soc_points")}
              className={sortField === "soc_points" ? "bg-purple-50" : ""}
            >
              <ArrowUpDown className="h-3 w-3 mr-1" />
              Soc
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSort("credits")}
              className={sortField === "credits" ? "bg-amber-50" : ""}
            >
              <ArrowUpDown className="h-3 w-3 mr-1" />
              Credits
            </Button>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {sortedTeams.map((team, index) => (
            <div
              key={team.id}
              className={`flex items-center justify-between p-4 rounded-lg border-2 ${
                index === 0
                  ? "border-amber-400 bg-amber-50"
                  : index === 1
                  ? "border-slate-300 bg-slate-50"
                  : index === 2
                  ? "border-orange-300 bg-orange-50"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-center gap-4">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-full font-bold ${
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
                <div>
                  <h3 className="font-semibold text-slate-800">{team.team_name}</h3>
                  <div className="flex items-center gap-3 mt-1 text-sm">
                    <Badge variant="secondary" className="bg-amber-100 text-amber-700">
                      {team.credits.toFixed(1)} Cr
                    </Badge>
                    <span className="text-emerald-600 font-medium">
                      Eco: {team.eco_points}
                    </span>
                    <span className="text-sky-600 font-medium">
                      Env: {team.env_points}
                    </span>
                    <span className="text-violet-600 font-medium">
                      Soc: {team.soc_points}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

