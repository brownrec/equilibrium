"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Gamepad2, Trophy, BookOpen, Award, FileText, AlertCircle } from "lucide-react"
import { getGameState, updateGameState } from "@/lib/team-operations"
import { supabase } from "@/lib/supabase"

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
    id: "executive-series",
    name: "Executive Series",
    icon: Gamepad2,
    iconBg: "#023047",
    buttonBg: "#023047",
    description: "Extended executive experience"
  },
  {
    id: "champions-league",
    name: "Champions League",
    icon: Award,
    iconBg: "#fb8500",
    buttonBg: "#fb8500",
    description: "Elite competition mode"
  },
]

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export default function AdminLobbyPage() {
  const router = useRouter()
  const [sessionName, setSessionName] = useState("")
  const [currentSessionName, setCurrentSessionName] = useState<string | null>(null)
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null)
  const [openSessions, setOpenSessions] = useState<Array<{ name: string; startedAt: string | null }>>([])
  const [loading, setLoading] = useState(false)
  const [showAlertModal, setShowAlertModal] = useState(false)
  const [alertModalConfig, setAlertModalConfig] = useState<{ title: string; message: string } | null>(null)
  const [showConfirmModal, setShowConfirmModal] = useState(false)
  const [confirmModalConfig, setConfirmModalConfig] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      loadCurrentSession()
    }, 100)
    return () => clearTimeout(timer)
  }, [])

  const isSessionOpenByAge = (startedAt: string | null): boolean => {
    if (!startedAt) return false
    const openedAt = new Date(startedAt).getTime()
    if (!Number.isFinite(openedAt)) return false
    const ageMs = Date.now() - openedAt
    const twentyFourHoursMs = 24 * 60 * 60 * 1000
    return ageMs < twentyFourHoursMs
  }

  const loadOpenSessions = async (activeSessionName?: string | null, activeSessionStartedAt?: string | null) => {
    try {
      const { data, error } = await supabase
        .from("teams")
        .select("session_name, created_at")
        .not("session_name", "is", null)

      const sessionMap = new Map<string, string | null>()
      if (!error && data) {
        data.forEach((row: { session_name: string | null; created_at?: string }) => {
          const session = (row.session_name || "").trim()
          if (!session) return
          const createdAt = row.created_at || null
          const existingStartedAt = sessionMap.get(session)

          if (!existingStartedAt) {
            sessionMap.set(session, createdAt)
            return
          }

          if (createdAt && new Date(createdAt).getTime() < new Date(existingStartedAt).getTime()) {
            sessionMap.set(session, createdAt)
          }
        })
      }

      if (activeSessionName && !sessionMap.has(activeSessionName)) {
        sessionMap.set(activeSessionName, activeSessionStartedAt || null)
      }

      const filteredOpenSessions = Array.from(sessionMap.entries())
        .map(([name, startedAt]) => ({ name, startedAt }))
        .filter((session) => isSessionOpenByAge(session.startedAt))
        .sort((a, b) => {
          const left = a.startedAt ? new Date(a.startedAt).getTime() : 0
          const right = b.startedAt ? new Date(b.startedAt).getTime() : 0
          return right - left
        })

      setOpenSessions(filteredOpenSessions)
    } catch (error) {
      console.error("Error loading open sessions:", error)
      setOpenSessions([])
    }
  }

  const loadCurrentSession = async () => {
    if (typeof window === "undefined") return
    
    setLoading(true)
    try {
      let gameState = await getGameState()

      if (gameState?.session_name && !gameState.session_end_time && gameState.session_started_at && !isSessionOpenByAge(gameState.session_started_at)) {
        const now = new Date().toISOString()
        await updateGameState({
          session_end_time: now,
          session_name: null,
          session_started_at: null,
          round_start_time: null,
          round_ended: false,
        })
        gameState = await getGameState()
      }

      if (gameState && gameState.session_name && !gameState.session_end_time) {
        setCurrentSessionName(gameState.session_name)
        setSessionName(prev => prev || gameState.session_name || "")
        if (gameState.session_started_at) {
          setSessionStartedAt(gameState.session_started_at)
        }
        await loadOpenSessions(gameState.session_name, gameState.session_started_at || null)
      } else {
        setCurrentSessionName(null)
        setSessionName(prev => prev || "")
        setSessionStartedAt(null)
        await loadOpenSessions(null, null)
      }
    } catch (error) {
      console.error("Error loading session:", error)
      setCurrentSessionName(null)
      setSessionStartedAt(null)
      setOpenSessions([])
    } finally {
      setLoading(false)
    }
  }

  const handleContinueSession = async (session: { name: string; startedAt: string | null }) => {
    try {
      const now = new Date().toISOString()
      const startedAt = session.startedAt || now
      const success = await updateGameState({
        session_name: session.name,
        session_started_at: startedAt,
        session_end_time: null,
      })

      if (!success) {
        setAlertModalConfig({
          title: "Error",
          message: "Could not open the selected session. Please try again."
        })
        setShowAlertModal(true)
        return
      }

      setCurrentSessionName(session.name)
      setSessionStartedAt(startedAt)
      router.push("/admin")
    } catch (error) {
      console.error("Error continuing session:", error)
      setAlertModalConfig({
        title: "Error",
        message: "Could not open the selected session. Please try again."
      })
      setShowAlertModal(true)
    }
  }

  const getNextSessionLogName = async (baseSessionName: string): Promise<string> => {
    const trimmedBase = baseSessionName.trim()
    if (!trimmedBase) return ""

    const { data, error } = await supabase
      .from("teams")
      .select("session_name")
      .not("session_name", "is", null)
      .ilike("session_name", `${trimmedBase}%`)

    if (error || !data || data.length === 0) {
      return trimmedBase
    }

    const baseRegex = new RegExp(`^${escapeRegex(trimmedBase)}(\\d+)?$`, "i")
    let maxSuffix = 0

    data.forEach((row: { session_name: string | null }) => {
      const candidate = (row.session_name || "").trim()
      const match = candidate.match(baseRegex)
      if (!match) return
      const suffix = match[1] ? parseInt(match[1], 10) : 1
      if (Number.isFinite(suffix) && suffix > maxSuffix) {
        maxSuffix = suffix
      }
    })

    if (maxSuffix <= 0) return trimmedBase
    return `${trimmedBase}${maxSuffix + 1}`
  }

  const handleSetSessionName = async () => {
    if (!sessionName || sessionName.trim().length === 0) {
      setAlertModalConfig({
        title: "Session Name Required",
        message: "Please enter a session name"
      })
      setShowAlertModal(true)
      return
    }

    try {
      const trimmedName = sessionName.trim()
      const nextSessionName = await getNextSessionLogName(trimmedName)
      const now = new Date().toISOString()
      
      // Reset game state when starting a new session
      const success = await updateGameState({
        session_name: nextSessionName,
        session_started_at: now,
        session_end_time: null,
        current_round: 1, // Reset to round 1 for new session
        round_ended: false,
        round_start_time: null,
      })
      
      if (success) {
        setCurrentSessionName(nextSessionName)
        setSessionStartedAt(now)
        await loadOpenSessions(nextSessionName, now)
        setAlertModalConfig({
          title: "Session Started",
          message: `Session "${nextSessionName}" has been started!`
        })
        setShowAlertModal(true)
        setSessionName("") // Clear input
      } else {
        setAlertModalConfig({
          title: "Error",
          message: "Failed to set session name. Please check the console for errors."
        })
        setShowAlertModal(true)
      }
    } catch (error) {
      console.error("Error setting session name:", error)
      setAlertModalConfig({
        title: "Error",
        message: "Error setting session name. Please try again."
      })
      setShowAlertModal(true)
    }
  }

  const handleSelectGameMode = (gameModeId: string) => {
    if (typeof window === "undefined") return
    
    if (!currentSessionName) {
      setConfirmModalConfig({
        title: "No Session Name",
        message: "No session name is set. You can set one later, but it's recommended to set it now. Continue anyway?",
        onConfirm: () => {
          setShowConfirmModal(false)
          setConfirmModalConfig(null)
          window.location.href = `/admin/${gameModeId}`
        }
      })
      setShowConfirmModal(true)
      return
    }
    
    window.location.href = `/admin/${gameModeId}${currentSessionName ? `?session=${encodeURIComponent(currentSessionName)}` : ""}`
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      {/* Header */}
      <header style={{ backgroundColor: '#ffffff', padding: '1rem 2rem', borderBottom: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <Image
            src="/equilibrium-logo.png"
            alt="Equilibrium Logo"
            width={300}
            height={90}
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
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* Open Sessions List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em' }}>
                    Currently open sessions
                  </span>
                  {openSessions.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {openSessions.map((session) => (
                        <div key={session.name} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.875rem', color: '#0f172a', letterSpacing: '-0.02em', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {session.name}
                          </span>
                          <Button
                            type="button"
                            onClick={() => handleContinueSession(session)}
                            style={{
                              backgroundColor: '#ffffff',
                              color: '#0f172a',
                              border: '1px solid #e2e8f0',
                              borderRadius: '0.5rem',
                              padding: '0.5rem 1rem',
                              fontSize: '0.75rem',
                              fontWeight: '500',
                              cursor: 'pointer',
                              letterSpacing: '-0.02em',
                              height: '32px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            Open
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span style={{ fontSize: '0.75rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                      No currently open sessions.
                    </span>
                  )}
                </div>

                {/* Horizontal Line Separator */}
                {openSessions.length > 0 && (
                  <div style={{ borderTop: '1px solid #e2e8f0', margin: '0.5rem 0' }} />
                )}
                
                {/* Start New Session Row */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <Input
                    type="text"
                    placeholder="Write Session Name"
                    value={sessionName || ""}
                    onChange={(e) => setSessionName(e.target.value)}
                    style={{
                      flex: 1,
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.875rem',
                      letterSpacing: '-0.02em',
                      height: '38px',
                      boxSizing: 'border-box'
                    }}
                    maxLength={100}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && sessionName && sessionName.trim().length > 0) {
                        e.preventDefault()
                        handleSetSessionName()
                      }
                    }}
                  />
                  <Button
                    type="button"
                    onClick={handleSetSessionName}
                    disabled={!sessionName || !sessionName.trim() || sessionName.trim().length === 0}
                    style={{
                      backgroundColor: '#edae49',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '0.5rem',
                      padding: '0.5rem 1.5rem',
                      fontSize: '0.875rem',
                      fontWeight: '500',
                      cursor: (!sessionName || !sessionName.trim()) ? 'not-allowed' : 'pointer',
                      letterSpacing: '-0.02em',
                      opacity: (!sessionName || !sessionName.trim()) ? 0.5 : 1,
                      width: '140px',
                      height: '38px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    Start New Session
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Game Modes Section */}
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
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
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
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </div>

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

      {/* Confirmation Modal */}
      {showConfirmModal && confirmModalConfig && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'fit-content', minWidth: '400px', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            <CardHeader style={{ padding: '0 0 12px 0' }}>
              <CardTitle style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>
                {confirmModalConfig.title}
              </CardTitle>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.75', whiteSpace: 'pre-line', margin: 0 }}>
                {confirmModalConfig.message}
              </p>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <Button
                onClick={() => {
                  setShowConfirmModal(false)
                  setConfirmModalConfig(null)
                }}
                variant="outline"
                style={{ backgroundColor: '#ffffff', color: '#374151', border: '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                Cancel
              </Button>
              <Button
                onClick={confirmModalConfig.onConfirm}
                style={{ backgroundColor: '#059669', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                Confirm
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Alert Modal */}
      {showAlertModal && alertModalConfig && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'fit-content', minWidth: '400px', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            <CardHeader style={{ padding: '0 0 12px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle className="h-5 w-5" style={{ color: '#f59e0b', width: '1.25rem', height: '1.25rem' }} />
                <CardTitle style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>
                  {alertModalConfig.title}
                </CardTitle>
              </div>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.75', whiteSpace: 'pre-line', margin: 0 }}>
                {alertModalConfig.message}
              </p>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                onClick={() => {
                  setShowAlertModal(false)
                  setAlertModalConfig(null)
                }}
                style={{ backgroundColor: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                OK
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}
    </div>
  )
}
