"use client"

import { useState, useEffect, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams } from "@/lib/team-operations"
import { TeamData } from "@/lib/team-operations"
import { TrendingUp, Trophy } from "lucide-react"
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
        // Primary sort by Eco, secondary by Env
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

  // Group teams by universe for universe-based games
  const teamsByUniverse = useMemo(() => {
    if (!isUniverseGame) return null
    
    const grouped: Record<string, TeamData[]> = {}
    sortedTeams.forEach(team => {
      const universe = team.universe || "Unassigned"
      if (!grouped[universe]) {
        grouped[universe] = []
      }
      grouped[universe].push(team)
    })
    
    // Sort universes (A, B, C, etc.)
    const sortedUniverses = Object.keys(grouped).sort((a, b) => {
      if (a === "Unassigned") return 1
      if (b === "Unassigned") return -1
      return a.localeCompare(b)
    })
    
    return { grouped, sortedUniverses: sortedUniverses.slice(0, 5) } // Limit to 5 universes
  }, [sortedTeams, isUniverseGame])

  if (loading) {
    return <Card><CardContent style={{ padding: '2rem', textAlign: 'center', color: '#64748b', letterSpacing: '-0.02em' }}>Loading...</CardContent></Card>
  }

  const renderTeamRow = (team: TeamData, index: number) => (
    <div
      key={team.id}
      style={{
        backgroundColor: '#f1f5f9',
        border: '1px solid #e2e8f0',
        borderRadius: '0.5rem',
        padding: '1rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1 }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: '3rem',
          height: '2.5rem',
          padding: '0 0.75rem',
          borderRadius: '0.375rem',
          backgroundColor: '#000000',
          color: '#ffffff',
          fontWeight: '700',
          fontSize: '1rem',
          letterSpacing: '-0.02em',
          flexShrink: 0
        }}>
          #{index + 1}
        </div>
        <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', margin: 0 }}>
          {team.team_name}
        </h3>
      </div>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'nowrap' }}>
        <Badge style={{ backgroundColor: '#fef3c7', color: '#edae49', padding: '0.375rem 0.75rem', fontSize: '0.875rem', letterSpacing: '-0.02em', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
          Eco: {team.eco_points}
        </Badge>
        <Badge style={{ backgroundColor: '#b6e4d6', color: '#00798c', padding: '0.375rem 0.75rem', fontSize: '0.875rem', letterSpacing: '-0.02em', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
          Env: {team.env_points}
        </Badge>
        <Badge style={{ backgroundColor: '#fce7f3', color: '#d1495b', padding: '0.375rem 0.75rem', fontSize: '0.875rem', letterSpacing: '-0.02em', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
          Soc: {team.soc_points}
        </Badge>
        <Badge style={{ backgroundColor: '#0f172a', color: '#ffffff', padding: '0.375rem 0.75rem', fontSize: '0.875rem', letterSpacing: '-0.02em', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
          {team.credits.toFixed(1)} Cr
        </Badge>
      </div>
    </div>
  )

  return (
    <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0', maxWidth: isUniverseGame ? '100%' : '560px', margin: '0 auto', width: isUniverseGame ? '100%' : '70%' }}>
      <CardHeader style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
          <CardTitle style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.02em', textAlign: 'center' }}>
            Main Leaderboard
          </CardTitle>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            {(['eco', 'env', 'soc', 'credits'] as const).map((field) => (
              <Button
                key={field}
                onClick={() => handleSort(field)}
                style={{
                  backgroundColor: sortField === field ? '#0f172a' : '#ffffff',
                  color: sortField === field ? '#ffffff' : '#374151',
                  border: '1px solid #d1d5db',
                  borderRadius: '0.5rem',
                  padding: '0.5rem 1rem',
                  fontSize: '0.875rem',
                  fontWeight: '500',
                  cursor: 'pointer',
                  letterSpacing: '-0.02em',
                  textTransform: 'capitalize',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <TrendingUp className="h-4 w-4" />
                {field}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
        {isUniverseGame && teamsByUniverse ? (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(teamsByUniverse.sortedUniverses.length, 5)}, 1fr)`, gap: '1.5rem' }}>
            {teamsByUniverse.sortedUniverses.map((universe) => (
              <div key={universe} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <h3 style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem', textAlign: 'center' }}>
                  {getUniverseDisplay(universe)}
                </h3>
                {teamsByUniverse.grouped[universe].map((team, index) => renderTeamRow(team, index))}
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {sortedTeams.map((team, index) => renderTeamRow(team, index))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
