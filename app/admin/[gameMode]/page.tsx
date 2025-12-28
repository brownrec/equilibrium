"use client"

import { useState, useEffect } from "react"
import { useRouter, useParams } from "next/navigation"
import Image from "next/image"
import { QRCodeSVG } from "qrcode.react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Users, RefreshCw, Copy, Check } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { isLargeCohortGame, getUniverseDisplay } from "@/lib/game-mode-utils"
import { allocateTeamsToUniverses, getGameState } from "@/lib/team-operations"

const GAME_MODE_NAMES: Record<string, string> = {
  executive: "Executive",
  educative: "Educative",
  "champions-league": "Champions League",
  "executive-series": "Executive Series",
}

const GAME_MODE_COLORS: Record<string, string> = {
  executive: "#219ebc",
  educative: "#ffb703",
  "champions-league": "#fb8500",
  "executive-series": "#023047",
}

export default function GameModePage() {
  const router = useRouter()
  const params = useParams()
  const gameMode = params.gameMode as string
  const gameModeName = GAME_MODE_NAMES[gameMode] || gameMode
  const gameModeColor = GAME_MODE_COLORS[gameMode] || "#0f172a"

  const [teams, setTeams] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [allocatingUniverses, setAllocatingUniverses] = useState(false)

  const getLobbyUrl = () => {
    if (typeof window !== "undefined") {
      const baseUrl = window.location.origin
      return `${baseUrl}/lobby?gameMode=${gameMode}`
    }
    return ""
  }

  const lobbyUrl = getLobbyUrl()

  useEffect(() => {
    loadTeams()
    const interval = setInterval(loadTeams, 2000)
    return () => clearInterval(interval)
  }, [gameMode])

  const loadTeams = async () => {
    try {
      setLoading(true)
      const gameState = await getGameState()
      const currentSessionName = (gameState?.session_name && !gameState?.session_end_time) 
        ? gameState.session_name 
        : null
      
      if (!currentSessionName) {
        setTeams([])
        setLoading(false)
        return
      }
      
      let query = supabase
        .from("teams")
        .select("*")
        .eq("game_mode", gameMode)
        .eq("session_name", currentSessionName)
      
      query = query.order("created_at", { ascending: true })

      const { data, error } = await query

      if (error) {
        console.error("Error loading teams:", error)
        setTeams([])
        return
      }

      setTeams(data || [])
    } catch (error) {
      console.error("Error loading teams:", error)
      setTeams([])
    } finally {
      setLoading(false)
    }
  }

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(lobbyUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      console.error("Failed to copy:", error)
    }
  }

  const handleAllocateUniverses = async () => {
    if (!isLargeCohortGame(gameMode)) {
      alert("Universe allocation is only available for large cohort games (Champions League and Executive Series).")
      return
    }

    const teamsWithUniverses = teams.filter(t => t.universe)
    if (teamsWithUniverses.length > 0) {
      const confirmed = window.confirm(
        `Some teams already have universes assigned. Allocating will reassign all teams to new universes. Continue?`
      )
      if (!confirmed) return
    }

    setAllocatingUniverses(true)
    try {
      const success = await allocateTeamsToUniverses(gameMode)
      if (success) {
        alert("Teams have been successfully allocated to universes!")
        await loadTeams()
      } else {
        alert("Failed to allocate teams to universes. Please try again.")
      }
    } catch (error) {
      console.error("Error allocating universes:", error)
      alert("An error occurred while allocating teams to universes.")
    } finally {
      setAllocatingUniverses(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      {/* Header */}
      <header style={{ backgroundColor: '#ffffff', padding: '1rem 2rem', borderBottom: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
          <Image
            src="/equilibrium-logo-small.png"
            alt="Equilibrium Logo"
            width={140}
            height={50}
            style={{ objectFit: 'contain' }}
            priority
          />
          <h1 style={{ 
            fontSize: '1.875rem', 
            fontWeight: '700', 
            color: gameModeColor, 
            letterSpacing: '-0.02em',
            margin: 0
          }}>
            {gameModeName} Game
          </h1>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: '24rem', marginLeft: 'auto', marginRight: 'auto', padding: '2rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.5rem' }}>
          {/* QR Code Card */}
          <Card style={{ 
            backgroundColor: '#ffffff', 
            borderRadius: '0.5rem', 
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', 
            border: '1px solid #e2e8f0' 
          }}>
            <CardHeader style={{ padding: '1.5rem', textAlign: 'center' }}>
              <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                QR Code for Teams
              </CardTitle>
              <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', marginTop: '0.5rem' }}>
                Scan this code to join the {gameModeName} game
              </CardDescription>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'center', padding: '1.5rem', backgroundColor: '#ffffff', borderRadius: '0.5rem' }}>
                <QRCodeSVG
                  value={lobbyUrl}
                  size={256}
                  level="H"
                  includeMargin={true}
                />
              </div>

              {/* URL Display */}
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  type="text"
                  value={lobbyUrl}
                  readOnly
                  style={{
                    flex: 1,
                    padding: '0.5rem 0.75rem',
                    border: '1px solid #e2e8f0',
                    borderRadius: '0.5rem',
                    backgroundColor: '#ffffff',
                    fontSize: '0.875rem',
                    letterSpacing: '-0.02em'
                  }}
                />
                <Button
                  onClick={copyToClipboard}
                  variant="outline"
                  size="sm"
                  style={{
                    whiteSpace: 'nowrap',
                    letterSpacing: '-0.02em'
                  }}
                >
                  {copied ? (
                    <>
                      <Check className="mr-2 h-4 w-4" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="mr-2 h-4 w-4" />
                      Copy
                    </>
                  )}
                </Button>
              </div>

            </CardContent>
          </Card>

          {/* Teams List Card */}
          <Card style={{ 
            backgroundColor: '#ffffff', 
            borderRadius: '0.5rem', 
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', 
            border: '1px solid #e2e8f0' 
          }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Users className="h-5 w-5" />
                Joined Teams
                <Badge variant="secondary" style={{ marginLeft: '0.5rem', letterSpacing: '-0.02em' }}>
                  {teams.length}
                </Badge>
              </CardTitle>
              <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', marginTop: '0.5rem' }}>
                Teams that have joined this game mode
              </CardDescription>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              {loading && teams.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-2" />
                  <p style={{ letterSpacing: '-0.02em' }}>Loading teams...</p>
                </div>
              ) : teams.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  <Users className="h-12 w-12 mx-auto mb-4" style={{ color: '#cbd5e1' }} />
                  <p style={{ fontSize: '1.125rem', fontWeight: '500', marginBottom: '0.5rem', letterSpacing: '-0.02em' }}>No teams joined yet</p>
                  <p style={{ fontSize: '0.875rem', letterSpacing: '-0.02em' }}>Teams will appear here when they scan the QR code</p>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '20rem', overflowY: 'auto', paddingRight: '0.5rem' }}>
                    {teams.map((team, index) => (
                      <div
                        key={team.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.75rem',
                          borderRadius: '0.5rem',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: '2rem',
                            height: '2rem',
                            borderRadius: '9999px',
                            backgroundColor: gameModeColor,
                            color: '#ffffff',
                            fontWeight: '600',
                            fontSize: '0.875rem',
                            letterSpacing: '-0.02em'
                          }}>
                            {index + 1}
                          </div>
                          <div>
                            <p style={{ fontWeight: '500', color: '#0f172a', letterSpacing: '-0.02em' }}>{team.team_name}</p>
                            <p style={{ fontSize: '0.75rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                              Joined {new Date(team.created_at).toLocaleTimeString()}
                            </p>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          {isLargeCohortGame(gameMode) && (
                            <Badge 
                              variant={team.universe ? "default" : "outline"} 
                              style={{
                                backgroundColor: team.universe ? gameModeColor : 'transparent',
                                borderColor: team.universe ? gameModeColor : '#f59e0b',
                                color: team.universe ? '#ffffff' : '#f59e0b',
                                letterSpacing: '-0.02em'
                              }}
                            >
                              {team.universe ? getUniverseDisplay(team.universe) : "Unassigned"}
                            </Badge>
                          )}
                          <Badge variant="outline" style={{ fontSize: '0.75rem', letterSpacing: '-0.02em' }}>
                            Ready
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Refresh Teams Button - Below Teams List */}
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1rem' }}>
                    <Button
                      onClick={loadTeams}
                      disabled={loading}
                      style={{
                        backgroundColor: '#0f172a',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '0.5rem',
                        padding: '0.5rem 1rem',
                        fontSize: '0.875rem',
                        fontWeight: '500',
                        cursor: loading ? 'not-allowed' : 'pointer',
                        letterSpacing: '-0.02em',
                        width: 'auto',
                        minWidth: '150px',
                        opacity: loading ? 0.5 : 1
                      }}
                      onMouseEnter={(e) => {
                        if (!loading) {
                          e.currentTarget.style.backgroundColor = '#1e293b'
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!loading) {
                          e.currentTarget.style.backgroundColor = '#0f172a'
                        }
                      }}
                    >
                      <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                      Refresh Teams
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Universe Allocation Button (only for large cohort games) */}
        {isLargeCohortGame(gameMode) && teams.length > 0 && (
          <Card style={{ 
            marginTop: '1.5rem',
            border: '2px solid #bfdbfe', 
            backgroundColor: '#eff6ff',
            borderRadius: '0.5rem',
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)'
          }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <CardTitle style={{ fontSize: '1.25rem', color: '#1e40af', letterSpacing: '-0.02em' }}>Universe Allocation</CardTitle>
              <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', marginTop: '0.5rem' }}>
                Allocate all teams to universes. Teams will be randomly distributed with 7-11 teams per universe (ideally 10).
              </CardDescription>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ backgroundColor: '#ffffff', padding: '1rem', borderRadius: '0.5rem', border: '1px solid #bfdbfe' }}>
                  <p style={{ fontSize: '0.875rem', color: '#374151', marginBottom: '0.5rem', letterSpacing: '-0.02em' }}>
                    <strong>Total Teams:</strong> {teams.length}
                  </p>
                  <p style={{ fontSize: '0.875rem', color: '#374151', marginBottom: '0.5rem', letterSpacing: '-0.02em' }}>
                    <strong>Teams with Universe:</strong> {teams.filter(t => t.universe).length}
                  </p>
                  <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em' }}>
                    <strong>Unassigned Teams:</strong> {teams.filter(t => !t.universe).length}
                  </p>
                </div>
                <Button
                  onClick={handleAllocateUniverses}
                  disabled={allocatingUniverses || teams.length === 0}
                  style={{
                    width: '100%',
                    backgroundColor: '#3b82f6',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '0.5rem',
                    padding: '0.75rem 1.5rem',
                    fontSize: '0.875rem',
                    fontWeight: '500',
                    cursor: (allocatingUniverses || teams.length === 0) ? 'not-allowed' : 'pointer',
                    letterSpacing: '-0.02em',
                    opacity: (allocatingUniverses || teams.length === 0) ? 0.5 : 1
                  }}
                  onMouseEnter={(e) => {
                    if (!allocatingUniverses && teams.length > 0) {
                      e.currentTarget.style.backgroundColor = '#2563eb'
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!allocatingUniverses && teams.length > 0) {
                      e.currentTarget.style.backgroundColor = '#3b82f6'
                    }
                  }}
                >
                  {allocatingUniverses ? (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                      Allocating Teams...
                    </>
                  ) : (
                    <>
                      <Users className="mr-2 h-4 w-4" />
                      Allocate Teams to Universes
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', marginTop: '2rem' }}>
          <Button
            onClick={() => router.push(`/admin`)}
            style={{
              backgroundColor: '#0f172a',
              color: '#ffffff',
              border: 'none',
              borderRadius: '0.5rem',
              padding: '0.75rem 1.5rem',
              fontSize: '0.875rem',
              fontWeight: '500',
              cursor: 'pointer',
              letterSpacing: '-0.02em'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#1e293b'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#0f172a'
            }}
          >
            Go to Control Room
          </Button>
          <Button
            onClick={() => router.push("/admin/lobby")}
            style={{
              backgroundColor: '#0f172a',
              color: '#ffffff',
              border: 'none',
              borderRadius: '0.5rem',
              padding: '0.75rem 1.5rem',
              fontSize: '0.875rem',
              fontWeight: '500',
              cursor: 'pointer',
              letterSpacing: '-0.02em'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#1e293b'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#0f172a'
            }}
          >
            Back to Game Modes
          </Button>
        </div>
      </main>
    </div>
  )
}
