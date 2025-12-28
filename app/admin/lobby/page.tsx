"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Gamepad2, Trophy, BookOpen, Award, FileText } from "lucide-react"
import { getGameState, updateGameState } from "@/lib/team-operations"

const GAME_MODES = [
  {
    id: "executive",
    name: "Executive",
    icon: Trophy,
    iconBg: "#219ebc",
    buttonBg: "#219ebc",
    description: "Competitive mode for experienced teams"
  },
  {
    id: "educative",
    name: "Educative",
    icon: BookOpen,
    iconBg: "#ffb703",
    buttonBg: "#ffb703",
    description: "Learning-focused mode with guidance"
  },
  {
    id: "champions-league",
    name: "Champions League",
    icon: Award,
    iconBg: "#fb8500",
    buttonBg: "#fb8500",
    description: "Elite competition mode"
  },
  {
    id: "executive-series",
    name: "Executive Series",
    icon: Gamepad2,
    iconBg: "#023047",
    buttonBg: "#023047",
    description: "Extended executive experience"
  },
]

export default function AdminLobbyPage() {
  const router = useRouter()
  const [sessionName, setSessionName] = useState("")
  const [currentSessionName, setCurrentSessionName] = useState<string | null>(null)
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      loadCurrentSession()
    }, 100)
    return () => clearTimeout(timer)
  }, [])

  const loadCurrentSession = async () => {
    if (typeof window === "undefined") return
    
    setLoading(true)
    try {
      const gameState = await getGameState()
      if (gameState && gameState.session_name && !gameState.session_end_time) {
        setCurrentSessionName(gameState.session_name)
        setSessionName(prev => prev || gameState.session_name || "")
        if (gameState.session_started_at) {
          setSessionStartedAt(gameState.session_started_at)
        }
      } else {
        setCurrentSessionName(null)
        setSessionName(prev => prev || "")
        setSessionStartedAt(null)
      }
    } catch (error) {
      console.error("Error loading session:", error)
      setCurrentSessionName(null)
      setSessionStartedAt(null)
    } finally {
      setLoading(false)
    }
  }

  const handleSetSessionName = async () => {
    if (!sessionName || sessionName.trim().length === 0) {
      alert("Please enter a session name")
      return
    }

    try {
      const trimmedName = sessionName.trim()
      const now = new Date().toISOString()
      
      const success = await updateGameState({
        session_name: trimmedName,
        session_started_at: now,
        session_end_time: null,
      })
      
      if (success) {
        setCurrentSessionName(trimmedName)
        setSessionStartedAt(now)
        alert(`Session "${trimmedName}" has been started!`)
      } else {
        alert("Failed to set session name. Please check the console for errors.")
      }
    } catch (error) {
      console.error("Error setting session name:", error)
      alert("Error setting session name. Please try again.")
    }
  }

  const handleSelectGameMode = (gameModeId: string) => {
    if (typeof window === "undefined") return
    
    if (!currentSessionName) {
      const proceed = window.confirm("No session name is set. You can set one later, but it's recommended to set it now. Continue anyway?")
      if (!proceed) {
        return
      }
    }
    
    window.location.href = `/admin/${gameModeId}`
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      {/* Header */}
      <header style={{ backgroundColor: '#ffffff', padding: '1rem 2rem', borderBottom: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <Image
            src="/equilibrium-logo.png"
            alt="Equilibrium Logo"
            width={200}
            height={60}
            style={{ objectFit: 'contain' }}
            priority
          />
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: '48rem', marginLeft: 'auto', marginRight: 'auto', padding: '2rem' }}>
        {/* Session Management Card */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '2rem' }}>
          <Card style={{ 
            width: '50%', 
            backgroundColor: '#ffffff', 
            borderRadius: '0.5rem', 
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', 
            border: '1px solid #e2e8f0' 
          }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                Session Management
              </CardTitle>
              <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', marginTop: '0.5rem' }}>
                Set a session name to track this game session
              </CardDescription>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              {currentSessionName ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
                    <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '0.5rem', letterSpacing: '-0.02em' }}>Current Session:</p>
                    <p style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>{currentSessionName}</p>
                    {sessionStartedAt && (
                      <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.5rem', letterSpacing: '-0.02em' }}>
                        Started: {new Date(sessionStartedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setCurrentSessionName(null)
                      setSessionName("")
                      setSessionStartedAt(null)
                    }}
                    style={{
                      backgroundColor: '#ffffff',
                      color: '#374151',
                      border: '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      padding: '0.75rem 1.5rem',
                      fontSize: '0.875rem',
                      fontWeight: '500',
                      cursor: 'pointer',
                      letterSpacing: '-0.02em'
                    }}
                  >
                    Start New Session
                  </Button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div>
                    <label style={{ fontSize: '0.875rem', fontWeight: '500', color: '#374151', marginBottom: '0.5rem', display: 'block', letterSpacing: '-0.02em' }}>
                      Session Name
                    </label>
                    <Input
                      type="text"
                      placeholder="e.g., d9"
                      value={sessionName || ""}
                      onChange={(e) => setSessionName(e.target.value)}
                      style={{
                        width: '33.333%',
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '0.5rem',
                        padding: '0.5rem 0.75rem',
                        fontSize: '0.875rem',
                        letterSpacing: '-0.02em'
                      }}
                      maxLength={100}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && sessionName && sessionName.trim().length > 0) {
                          e.preventDefault()
                          handleSetSessionName()
                        }
                      }}
                    />
                  </div>
                  <Button
                    type="button"
                    onClick={handleSetSessionName}
                    disabled={!sessionName || !sessionName.trim() || sessionName.trim().length === 0}
                    style={{
                      backgroundColor: '#0f172a',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '0.5rem',
                      padding: '0.75rem 1.5rem',
                      fontSize: '0.875rem',
                      fontWeight: '500',
                      cursor: (!sessionName || !sessionName.trim()) ? 'not-allowed' : 'pointer',
                      letterSpacing: '-0.02em',
                      opacity: (!sessionName || !sessionName.trim()) ? 0.5 : 1
                    }}
                  >
                    Start New Session
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Game Modes Section */}
        {currentSessionName && (
          <div style={{ marginBottom: '2rem' }}>
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', marginBottom: '0.5rem', letterSpacing: '-0.02em' }}>
                Game Modes
              </h2>
              <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                Select a game mode to manage and configure
              </p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1.5rem' }}>
              {GAME_MODES.map((mode) => {
                const Icon = mode.icon
                return (
                  <Card 
                    key={mode.id}
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '0.5rem',
                      boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      flexDirection: 'column'
                    }}
                  >
                    <CardHeader style={{ padding: '1.5rem' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div style={{
                            width: '3rem',
                            height: '3rem',
                            backgroundColor: mode.iconBg,
                            borderRadius: '9999px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            <Icon className="h-6 w-6" style={{ color: '#ffffff' }} />
                          </div>
                          <div>
                            <CardTitle style={{ fontSize: '1.25rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                              {mode.name}
                            </CardTitle>
                            <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', marginTop: '0.25rem' }}>
                              {mode.description}
                            </CardDescription>
                          </div>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem', marginTop: 'auto' }}>
                      <Button
                        type="button"
                        onClick={() => handleSelectGameMode(mode.id)}
                        style={{
                          width: '100%',
                          backgroundColor: mode.buttonBg,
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
                          e.currentTarget.style.opacity = '0.9'
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.opacity = '1'
                        }}
                      >
                        Open {mode.name} Game
                      </Button>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </div>
        )}

        {/* Instructor Guidance Button - Bottom */}
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '3rem', marginBottom: '2rem' }}>
          <Button
            type="button"
            onClick={() => router.push("/admin/instructions?from=lobby")}
            style={{
              backgroundColor: '#0f172a',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.75rem 1.5rem',
              borderRadius: '0.5rem',
              fontSize: '0.875rem',
              fontWeight: '500',
              cursor: 'pointer',
              border: 'none',
              whiteSpace: 'nowrap',
              letterSpacing: '-0.02em'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#1e293b'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#0f172a'
            }}
          >
            <FileText className="h-4 w-4" style={{ width: '1rem', height: '1rem' }} />
            Instructor Guidance
          </Button>
        </div>
      </main>
    </div>
  )
}
