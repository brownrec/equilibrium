"use client"

import { useState, useEffect, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ECO_GIFT_MIN_CREDITS } from "@/lib/balance-config"
import { getAllTeams, getEcoGiftStatuses } from "@/lib/team-operations"
import { TeamData } from "@/lib/team-operations"
import { TrendingUp } from "lucide-react"
import { isLargeCohortGame, getUniverseDisplay } from "@/lib/game-mode-utils"

export default function MainLeaderboard({ gameMode, sessionName }: { gameMode: string; sessionName?: string | null }) {
  const [teams, setTeams] = useState<TeamData[]>([])
  const [sortField, setSortField] = useState<"eco" | "env" | "soc" | "credits">("eco")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")
  const [loading, setLoading] = useState(true)
  const isUniverseGame = isLargeCohortGame(gameMode)

  useEffect(() => {
    loadTeams()
  }, [gameMode, sessionName])

  const loadTeams = async () => {
    try {
      const allTeams = await getAllTeams(gameMode, undefined, sessionName || undefined)
      setTeams(allTeams)
    } catch (error) {
      console.error("Error loading teams:", error)
    } finally {
      setLoading(false)
    }
  }

  const handleSort = (field: "eco" | "env" | "soc" | "credits") => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc")
    } else {
      setSortField(field)
      setSortDirection("desc")
    }
  }

  const sortedTeams = useMemo(() => {
    return [...teams].sort((a, b) => {
      if (sortField === "eco") {
        if (a.eco_points !== b.eco_points) {
          return sortDirection === "desc" ? b.eco_points - a.eco_points : a.eco_points - b.eco_points
        }
        return sortDirection === "desc" ? b.env_points - a.env_points : a.env_points - b.env_points
      }
      
      let aVal = 0, bVal = 0
      if (sortField === "env") {
        aVal = a.env_points
        bVal = b.env_points
      } else if (sortField === "soc") {
        aVal = a.soc_points
        bVal = b.soc_points
      } else {
        aVal = a.credits
        bVal = b.credits
      }
      
      return sortDirection === "desc" ? bVal - aVal : aVal - bVal
    })
  }, [teams, sortField, sortDirection])

  const ecoGiftStatusMap = useMemo(() => {
    const statuses = getEcoGiftStatuses(teams, gameMode, ECO_GIFT_MIN_CREDITS)
    return new Map(statuses.map((status) => [status.teamId, status]))
  }, [teams, gameMode])

  const teamsByUniverse = useMemo(() => {
    if (!isUniverseGame) return null

    const grouped: Record<string, TeamData[]> = {}
    sortedTeams.forEach((team) => {
      const universe = team.universe || "Unassigned"
      if (!grouped[universe]) {
        grouped[universe] = []
      }
      grouped[universe].push(team)
    })

    const sortedUniverses = Object.keys(grouped).sort((a, b) => {
      if (a === "Unassigned") return 1
      if (b === "Unassigned") return -1
      return a.localeCompare(b)
    })

    return { grouped, sortedUniverses }
  }, [sortedTeams, isUniverseGame])

  if (loading) {
    return <Card><CardContent style={{ padding: '2rem', textAlign: 'center', color: '#64748b', letterSpacing: '-0.02em' }}>Loading...</CardContent></Card>
  }

  const renderTable = (tableTeams: TeamData[]) => (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
        <thead>
          <tr style={{ backgroundColor: "#f8fafc" }}>
            <th style={{ width: "8%", textAlign: "left", padding: "0.55rem 0.5rem", fontSize: "0.76rem", color: "#475569" }}>#</th>
            <th style={{ width: "34%", textAlign: "left", padding: "0.55rem 0.5rem", fontSize: "0.76rem", color: "#475569" }}>Team</th>
            <th style={{ width: "14%", textAlign: "right", padding: "0.55rem 0.5rem", fontSize: "0.76rem", color: "#475569" }}>ECO</th>
            <th style={{ width: "14%", textAlign: "right", padding: "0.55rem 0.5rem", fontSize: "0.76rem", color: "#475569" }}>ENV</th>
            <th style={{ width: "14%", textAlign: "right", padding: "0.55rem 0.5rem", fontSize: "0.76rem", color: "#475569" }}>SOC</th>
            <th style={{ width: "16%", textAlign: "right", padding: "0.55rem 0.5rem", fontSize: "0.76rem", color: "#92400e", backgroundColor: "#fef3c7" }}>Cr</th>
          </tr>
        </thead>
        <tbody>
          {tableTeams.map((team, index) => {
            const isBankruptFlag = team.credits < 0 || team.is_bankrupt === true
            return (
            <tr key={team.id} style={{ backgroundColor: isBankruptFlag ? "#fef2f2" : (index % 2 === 0 ? "#ffffff" : "#f8fafc") }}>
              <td style={{ padding: "0.55rem 0.5rem", fontWeight: 700, color: "#0f172a" }}>{index + 1}</td>
              <td style={{ padding: "0.55rem 0.5rem", color: isBankruptFlag ? "#dc2626" : "#0f172a", fontWeight: 700 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                  <span>{team.team_name}</span>
                  {ecoGiftStatusMap.get(team.id)?.isGiftEligible ? (
                    <span
                      style={{
                        backgroundColor: "#dcfce7",
                        color: "#166534",
                        border: "1px solid #86efac",
                        borderRadius: "9999px",
                        padding: "0.1rem 0.45rem",
                        fontSize: "0.68rem",
                        fontWeight: 700,
                        letterSpacing: "-0.01em",
                      }}
                    >
                      ECO Winner + Gift Eligible
                    </span>
                  ) : ecoGiftStatusMap.get(team.id)?.isEcoWinner ? (
                    <span
                      style={{
                        backgroundColor: "#fef3c7",
                        color: "#92400e",
                        border: "1px solid #fcd34d",
                        borderRadius: "9999px",
                        padding: "0.1rem 0.45rem",
                        fontSize: "0.68rem",
                        fontWeight: 700,
                        letterSpacing: "-0.01em",
                      }}
                    >
                      ECO Winner (Need {ECO_GIFT_MIN_CREDITS} Cr)
                    </span>
                  ) : null}
                </div>
              </td>
              <td style={{ padding: "0.55rem 0.5rem", textAlign: "right" }}>
                <span style={{ color: "#edae49", fontWeight: 700 }}>{team.eco_points}</span>
              </td>
              <td style={{ padding: "0.55rem 0.5rem", textAlign: "right" }}>
                <span style={{ color: "#00798c", fontWeight: 700 }}>{team.env_points}</span>
              </td>
              <td style={{ padding: "0.55rem 0.5rem", textAlign: "right" }}>
                <span style={{ color: "#d1495b", fontWeight: 700 }}>{team.soc_points}</span>
              </td>
              <td style={{ padding: "0.55rem 0.5rem", textAlign: "right", color: isBankruptFlag ? "#dc2626" : "#92400e", fontWeight: 800, whiteSpace: "nowrap", backgroundColor: "#fef3c7" }}>
                {Math.round(team.credits)}
              </td>
            </tr>
          )})}
        </tbody>
      </table>
    </div>
  )

  return (
    <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.5rem", boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)", border: "1px solid #e2e8f0", maxWidth: "100%", margin: "0 auto", width: "100%" }}>
      <CardHeader style={{ padding: "1.25rem" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.9rem" }}>
          <CardTitle style={{ fontSize: "1.5rem", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.02em", textAlign: "center" }}>
            Main Leaderboard
          </CardTitle>
          <p style={{ margin: 0, fontSize: "0.82rem", color: "#475569", textAlign: "center", lineHeight: 1.45 }}>
            Game winner objective is ECO score. Gift requires ECO winner status and at least {ECO_GIFT_MIN_CREDITS} credits.
          </p>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", justifyContent: "center" }}>
            {(["eco", "env", "soc", "credits"] as const).map((field) => (
              <Button
                key={field}
                onClick={() => handleSort(field)}
                style={{
                  backgroundColor: sortField === field ? "#0f172a" : field === "credits" ? "#fef3c7" : "#ffffff",
                  color: sortField === field ? "#ffffff" : field === "credits" ? "#92400e" : "#374151",
                  border: field === "credits" ? "1px solid #fcd34d" : "1px solid #d1d5db",
                  borderRadius: "0.5rem",
                  padding: "0.5rem 1rem",
                  fontSize: "0.875rem",
                  fontWeight: "500",
                  cursor: "pointer",
                  letterSpacing: "-0.02em",
                  textTransform: "capitalize",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem"
                }}
              >
                <TrendingUp className="h-4 w-4" />
                {field}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent style={{ padding: "0 1rem 1rem 1rem" }}>
        {isUniverseGame && teamsByUniverse ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
            {teamsByUniverse.sortedUniverses.map((universe) => (
              <div key={universe} style={{ display: "flex", flexDirection: "column", gap: "0.5rem", border: "1px solid #e2e8f0", borderRadius: "0.5rem", overflow: "hidden" }}>
                <h3 style={{ fontSize: "1rem", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.02em", margin: 0, textAlign: "center", padding: "0.7rem", backgroundColor: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                  {getUniverseDisplay(universe)}
                </h3>
                {renderTable(teamsByUniverse.grouped[universe])}
              </div>
            ))}
          </div>
        ) : (
          renderTable(sortedTeams)
        )}
      </CardContent>
    </Card>
  )
}
