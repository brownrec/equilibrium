"use client"

import { useState, useEffect, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { getTeamStrategyProfile } from "@/lib/team-operations"
import { TeamData } from "@/lib/team-operations"
import { TrendingUp } from "lucide-react"
import { isLargeCohortGame, getUniverseDisplay } from "@/lib/game-mode-utils"
import { STRATEGY_COLORS, getDebriefScopedTeams } from "@/lib/debrief-operations"

const DOMINANCE_COLORS = {
  eco: STRATEGY_COLORS.eco,
  sust: STRATEGY_COLORS.sust,
  balanced: STRATEGY_COLORS.balanced,
  unknown: "#64748b",
} as const

const UNIVERSE_COL_WIDTH = 356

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
      // getAllTeams() only returns teams of a session that is still running, which left
      // the leaderboard empty as soon as the session had been ended.
      const allTeams = await getDebriefScopedTeams(gameMode, undefined, sessionName || undefined)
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

      let aVal = 0
      let bVal = 0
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

  const universeCount = teamsByUniverse?.sortedUniverses.length || 0
  const isSingleUniverse = universeCount <= 1
  const isMultiUniverse = universeCount > 1
  const leaderboardCardStyle = isUniverseGame
    ? {
        maxWidth: isSingleUniverse ? "560px" : "100%",
        width: isSingleUniverse ? "70%" : "100%",
      }
    : {
        maxWidth: "560px",
        width: "70%",
      }

  if (loading) {
    return (
      <Card>
        <CardContent style={{ padding: "2rem", textAlign: "center", color: "#64748b", letterSpacing: "-0.02em" }}>
          Loading...
        </CardContent>
      </Card>
    )
  }

  const renderTable = (tableTeams: TeamData[]) => (
    <div style={{ overflowX: "auto", maxWidth: "none" }}>
      <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, maxWidth: "none" }}>
        <thead>
          <tr style={{ backgroundColor: "#f8fafc" }}>
            <th style={{ width: "7%", textAlign: "left", padding: "0.55rem 0.45rem", fontSize: "0.76rem", color: "#475569" }}>#</th>
            <th style={{ width: "40%", textAlign: "left", padding: "0.55rem 0.45rem", fontSize: "0.76rem", color: "#475569" }}>Team</th>
            <th style={{ width: "13%", textAlign: "right", padding: "0.55rem 0.45rem", fontSize: "0.76rem", color: "#92400e", backgroundColor: "#fef3c7" }}>ECO</th>
            <th style={{ width: "13%", textAlign: "right", padding: "0.55rem 0.45rem", fontSize: "0.76rem", color: "#475569" }}>ENV</th>
            <th style={{ width: "13%", textAlign: "right", padding: "0.55rem 0.45rem", fontSize: "0.76rem", color: "#475569" }}>SOC</th>
            <th style={{ width: "14%", textAlign: "right", padding: "0.55rem 0.45rem", fontSize: "0.76rem", color: "#475569" }}>Cr</th>
          </tr>
        </thead>
        <tbody>
          {tableTeams.map((team, index) => {
            const isBankruptFlag = team.credits < 0 || team.is_bankrupt === true
            const dominance = getTeamStrategyProfile(team) || "unknown"
            return (
              <tr key={team.id} style={{ backgroundColor: isBankruptFlag ? "#fef2f2" : index % 2 === 0 ? "#ffffff" : "#f8fafc" }}>
                <td style={{ padding: "0.55rem 0.45rem", fontWeight: 700, color: "#0f172a" }}>{index + 1}</td>
                <td style={{ padding: "0.55rem 0.45rem", color: DOMINANCE_COLORS[dominance], fontWeight: 700 }}>
                  <span>{team.team_name}</span>
                </td>
                <td style={{ padding: "0.55rem 0.45rem", textAlign: "right", backgroundColor: "#fef3c7" }}>
                  <span style={{ color: "#edae49", fontWeight: 700 }}>{team.eco_points}</span>
                </td>
                <td style={{ padding: "0.55rem 0.45rem", textAlign: "right" }}>
                  <span style={{ color: "#00798c", fontWeight: 700 }}>{team.env_points}</span>
                </td>
                <td style={{ padding: "0.55rem 0.45rem", textAlign: "right" }}>
                  <span style={{ color: "#d1495b", fontWeight: 700 }}>{team.soc_points}</span>
                </td>
                <td
                  style={{
                    padding: "0.55rem 0.45rem",
                    textAlign: "right",
                    color: isBankruptFlag ? "#dc2626" : "#374151",
                    fontWeight: 700,
                    whiteSpace: "nowrap",
                  }}
                >
                  {Math.round(team.credits)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )

  return (
    <Card
      className="main-leaderboard-debrief-card"
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "0.5rem",
        boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1)",
        border: "1px solid #e2e8f0",
        margin: "0 auto",
        overflow: "visible",
        ...leaderboardCardStyle,
      }}
    >
      <CardHeader style={{ padding: "1.25rem" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.9rem" }}>
          <CardTitle style={{ fontSize: "1.5rem", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.02em", textAlign: "center" }}>
            Main Leaderboard
          </CardTitle>
          <p style={{ margin: 0, fontSize: "0.82rem", color: "#475569", textAlign: "center", lineHeight: 1.45 }}>
            Game winner objective is ECO score.
          </p>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", justifyContent: "center" }}>
            {(["eco", "env", "soc", "credits"] as const).map((field) => (
              <Button
                key={field}
                onClick={() => handleSort(field)}
                style={{
                  backgroundColor: sortField === field ? "#0f172a" : field === "eco" ? "#fef3c7" : "#ffffff",
                  color: sortField === field ? "#ffffff" : field === "eco" ? "#92400e" : "#374151",
                  border: field === "eco" ? "1px solid #fcd34d" : "1px solid #d1d5db",
                  borderRadius: "0.5rem",
                  padding: "0.5rem 1rem",
                  fontSize: "0.875rem",
                  fontWeight: "500",
                  cursor: "pointer",
                  letterSpacing: "-0.02em",
                  textTransform: "capitalize",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <TrendingUp className="h-4 w-4" />
                {field}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent style={{ padding: "0 0.6rem 1rem 0.6rem", overflow: "visible" }}>
        {isUniverseGame && teamsByUniverse ? (
          /*
           * Use a real HTML table row so A/B/C NEVER stack. Flex/grid keep getting overridden
           * by global mobile rules (`[style*="display: grid/flex"] { overflow-x:hidden }`).
           */
          <div
            className="debrief-leaderboard-universes multi-universe"
            style={{
              width: "100%",
              maxWidth: "none",
              overflowX: "auto",
              overflowY: "hidden",
              WebkitOverflowScrolling: "touch",
              paddingBottom: "0.35rem",
            }}
          >
            <table
              style={{
                width: isMultiUniverse ? "max-content" : "100%",
                maxWidth: "none",
                borderCollapse: "separate",
                borderSpacing: "1rem 0",
                margin: isMultiUniverse ? "0" : "0 auto",
              }}
            >
              <tbody>
                <tr>
                  {teamsByUniverse.sortedUniverses.map((universe) => (
                    <td
                      key={universe}
                      className="debrief-leaderboard-universe-col debrief-leaderboard-universe-col--fixed"
                      style={{
                        verticalAlign: "top",
                        width: isMultiUniverse ? UNIVERSE_COL_WIDTH : "100%",
                        minWidth: isMultiUniverse ? UNIVERSE_COL_WIDTH : 0,
                        maxWidth: isMultiUniverse ? UNIVERSE_COL_WIDTH : "100%",
                        border: "1px solid #e2e8f0",
                        borderRadius: "0.5rem",
                        overflow: "hidden",
                        backgroundColor: "#ffffff",
                        padding: 0,
                      }}
                    >
                      <h3
                        style={{
                          fontSize: "1rem",
                          fontWeight: "700",
                          color: "#0f172a",
                          letterSpacing: "-0.02em",
                          margin: 0,
                          textAlign: "center",
                          padding: "0.7rem",
                          backgroundColor: "#f8fafc",
                          borderBottom: "1px solid #e2e8f0",
                        }}
                      >
                        {getUniverseDisplay(universe)}
                      </h3>
                      {renderTable(teamsByUniverse.grouped[universe])}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          renderTable(sortedTeams)
        )}
      </CardContent>
    </Card>
  )
}
