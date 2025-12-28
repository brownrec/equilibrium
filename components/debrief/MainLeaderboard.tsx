"use client"

import { useState, useEffect, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams } from "@/lib/team-operations"
import { TeamData } from "@/lib/team-operations"
import { LineChart, Trophy } from "lucide-react"

export default function MainLeaderboard({ gameMode, sessionName }: { gameMode: string; sessionName?: string | null }) {
  const [teams, setTeams] = useState<TeamData[]>([])
  const [sortField, setSortField] = useState<"eco" | "env" | "soc" | "credits">("eco")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")
  const [loading, setLoading] = useState(true)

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

  if (loading) {
    return <Card><CardContent style={{ padding: '2rem', textAlign: 'center', color: '#64748b', letterSpacing: '-0.02em' }}>Loading...</CardContent></Card>
  }

  return (
    <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
      <CardHeader style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
          <div>
            <CardTitle style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>
              Main Leaderboard
            </CardTitle>
            <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
              Sortable by Eco, Env, Soc, and Credits.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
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
                <LineChart className="h-4 w-4" />
                {field}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {sortedTeams.map((team, index) => {
            const isTop3 = index < 3
            return (
              <div
                key={team.id}
                style={{
                  backgroundColor: isTop3 ? (index === 0 ? '#fef3c7' : index === 1 ? '#f3f4f6' : '#fed7aa') : '#f9fafb',
                  border: isTop3 ? (index === 0 ? '1px solid #fbbf24' : index === 1 ? '1px solid #9ca3af' : '1px solid #fb923c') : '1px solid #e5e7eb',
                  borderRadius: '0.5rem',
                  padding: '1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minWidth: '2.5rem',
                      height: '2rem',
                      padding: '0 0.75rem',
                      borderRadius: '0.375rem',
                      backgroundColor: '#0f172a',
                      color: '#ffffff',
                      fontWeight: '700',
                      fontSize: '0.875rem',
                      letterSpacing: '-0.02em',
                      flexShrink: 0
                    }}>
                      #{index + 1}
                    </div>
                    <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', margin: 0 }}>
                      {team.team_name}
                    </h3>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginLeft: 'calc(2.5rem + 0.75rem)' }}>
                    <Badge style={{ backgroundColor: '#fef3c7', color: '#92400e', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                      Eco: {team.eco_points}
                    </Badge>
                    <Badge style={{ backgroundColor: '#b6e4d6', color: '#075985', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                      Env: {team.env_points}
                    </Badge>
                    <Badge style={{ backgroundColor: '#fce7f3', color: '#991b1b', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                      Soc: {team.soc_points}
                    </Badge>
                    <Badge style={{ backgroundColor: '#0f172a', color: '#ffffff', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                      {team.credits.toFixed(1)} Cr
                    </Badge>
                  </div>
                </div>
                {isTop3 && (
                  <Trophy className={`h-6 w-6 ${index === 0 ? 'text-yellow-500' : index === 1 ? 'text-gray-400' : 'text-orange-400'}`} />
                )}
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
