"use client"

import { useState, useEffect, useRef, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Image from "next/image"
import { Users, ArrowRight, Loader2, Clock, CheckCircle2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { supabase } from "@/lib/supabase"
import { getStartingCreditsForDifficulty } from "@/lib/balance-config"
import { isLargeCohortGame, getUniverseDisplay, getGameLength } from "@/lib/game-mode-utils"
import { XCircle } from "lucide-react"

const GAME_MODE_NAMES: Record<string, string> = {
  executive: "Executive",
  educative: "Educative",
  "champions-league": "Champions League",
  "executive-series": "Executive Series",
}

const LOBBY_TEAM_SELECT_COLUMNS = "id, team_name, team_log_id, game_mode, universe, session_name, created_at"

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const DUPLICATE_TEAM_NAME_MESSAGE = "This team name has already been set by another team in the session. Please create another team name!"

function LobbyPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const gameMode = searchParams.get("gameMode") || "executive"
  const sessionName = (searchParams.get("session") || "").trim()
  const difficultyParam = (searchParams.get("difficulty") || "").trim().toLowerCase()
  const gameDifficulty = difficultyParam === "challenging" ? "challenging" : "educative"
  const gameModeName = GAME_MODE_NAMES[gameMode] || gameMode

  const [teamName, setTeamName] = useState("")
  const [teams, setTeams] = useState<any[]>([])
  const [joining, setJoining] = useState(false)
  const [showDuplicateNameModal, setShowDuplicateNameModal] = useState(false)
  const [duplicateNameError, setDuplicateNameError] = useState<string | null>(null)
  const [pendingResumeTeam, setPendingResumeTeam] = useState<any | null>(null)

  const getStartingCredits = (): number => {
    return getStartingCreditsForDifficulty(gameDifficulty)
  }

  const getNextTeamLogId = async (baseTeamName: string): Promise<string> => {
    const trimmedBase = baseTeamName.trim()
    if (!trimmedBase) return ""

    const { data, error } = await supabase
      .from("teams")
      .select("team_log_id")
      .ilike("team_log_id", `${trimmedBase}%`)

    if (error || !data || data.length === 0) {
      return trimmedBase
    }

    const baseRegex = new RegExp(`^${escapeRegex(trimmedBase)}(\\d+)?$`, "i")
    let maxSuffix = 0

    data.forEach((row: any) => {
      const candidate = (row.team_log_id || "").trim()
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

  const getIncrementedTeamLogId = (baseTeamName: string, previousTeamLogId: string): string => {
    const trimmedBase = baseTeamName.trim()
    if (!trimmedBase) return previousTeamLogId
    const match = previousTeamLogId.match(new RegExp(`^${escapeRegex(trimmedBase)}(\\d+)?$`, "i"))
    if (!match) {
      return `${trimmedBase}2`
    }
    const suffix = match[1] ? parseInt(match[1], 10) : 1
    if (!Number.isFinite(suffix)) return `${trimmedBase}2`
    return `${trimmedBase}${suffix + 1}`
  }

  const sessionStartCacheRef = useRef<{ sessionName: string; startedAt: string | null; at: number } | null>(null)

  const getCachedSessionStart = async (activeSession: string): Promise<string | null> => {
    const cached = sessionStartCacheRef.current
    if (cached && cached.sessionName === activeSession && Date.now() - cached.at < 60000) {
      return cached.startedAt
    }

    const { data: sessionState } = await supabase
      .from("game_state")
      .select("session_started_at")
      .eq("session_name", activeSession)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    const startedAt = sessionState?.session_started_at || null
    sessionStartCacheRef.current = {
      sessionName: activeSession,
      startedAt,
      at: Date.now(),
    }
    return startedAt
  }

  const loadTeams = async () => {
    try {
      if (!sessionName) {
        setTeams([])
        return
      }

      const sessionStartIso = await getCachedSessionStart(sessionName)
      
      let query = supabase
        .from("teams")
        .select(LOBBY_TEAM_SELECT_COLUMNS)
        .eq("game_mode", gameMode)
        .eq("session_name", sessionName) // Only teams from URL session

      if (sessionStartIso) {
        query = query.gte("created_at", sessionStartIso)
      }
      
      query = query.order("created_at", { ascending: true })

      const { data, error } = await query

      if (error) {
        console.error("Supabase error:", error)
        setTeams([])
        return
      }
      
      setTeams(data || [])
    } catch (error) {
      console.error("Error loading teams:", error)
      setTeams([]) // Set empty array on error
    }
  }

  // Realtime team joins are primary; slow polling remains as fallback.
  useEffect(() => {
    void loadTeams()
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return
      void loadTeams()
    }, 15000)

    if (!sessionName) {
      return () => clearInterval(interval)
    }

    const channel = supabase
      .channel(`lobby-teams-${sessionName}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "teams" },
        (payload) => {
          const row = (payload.new || payload.old) as any
          if (!row) return
          if (String(row.session_name || "").trim() !== sessionName) return
          void loadTeams()
        }
      )
      .subscribe()

    return () => {
      clearInterval(interval)
      void supabase.removeChannel(channel)
    }
  }, [gameMode, sessionName])

  const handleJoinGame = async () => {
    if (!teamName.trim()) {
      alert("Please enter a team name")
      return
    }

    // Check if team name already exists in this game mode (case-insensitive)
    const normalizedTeamName = teamName.toLowerCase().trim()
    const existingTeamFromList = teams.find((team) => team.team_name.toLowerCase().trim() === normalizedTeamName) || null
    let sessionStartIso: string | null = null
    
    // Also check in database (in case teams list is not up to date)
    try {
      if (!sessionName) {
        alert("Invalid join link. Please use the session-specific link or QR provided by your instructor.")
        return
      }

      const { data: sessionState } = await supabase
        .from("game_state")
        .select("session_started_at")
        .eq("session_name", sessionName)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      sessionStartIso = sessionState?.session_started_at || null

      let duplicateQuery = supabase
        .from("teams")
        .select(LOBBY_TEAM_SELECT_COLUMNS)
        .eq("game_mode", gameMode)
        .eq("session_name", sessionName)
        .ilike("team_name", teamName.trim())
        .order("created_at", { ascending: true })
        .limit(1)

      if (sessionStartIso) {
        duplicateQuery = duplicateQuery.gte("created_at", sessionStartIso)
      }

      const { data: existingTeam } = await duplicateQuery.maybeSingle()
      
      const existingTeamFromListInSession = existingTeamFromList && (
        !sessionStartIso ||
        (existingTeamFromList.created_at && new Date(existingTeamFromList.created_at).getTime() >= new Date(sessionStartIso).getTime())
      )
        ? existingTeamFromList
        : null

      const teamToResume = existingTeamFromListInSession || existingTeam || null
      if (teamToResume) {
        setPendingResumeTeam(teamToResume)
        setDuplicateNameError(null)
        setShowDuplicateNameModal(true)
        return
      }
    } catch (checkError) {
      // If single() fails, it means no duplicate found, which is good
      // Continue with team creation
    }

    setJoining(true)
    try {
      if (!sessionName) {
        alert("Invalid join link. Please use the session-specific link or QR provided by your instructor.")
        setJoining(false)
        return
      }
      
      // For large cohort games, don't assign universe yet (will be done manually by admin)
      // For small games, assign to universe 'A' (single universe)
      let universe: string | null = null
      if (!isLargeCohortGame(gameMode)) {
        universe = "A" // Small games always use universe A
      }
      
      // Create new team pinned to URL session (universe will be null for large games until allocated)
      // with historical log id (Alpha, Alpha2, Alpha3...) across sessions.
      let createdTeam: any = null
      let insertError: any = null
      let lastTriedTeamLogId = ""
      for (let attempt = 0; attempt < 5; attempt++) {
        const suggestedTeamLogId = await getNextTeamLogId(teamName.trim())
        const teamLogId = attempt > 0 && suggestedTeamLogId.toLowerCase() === lastTriedTeamLogId.toLowerCase()
          ? getIncrementedTeamLogId(teamName.trim(), lastTriedTeamLogId)
          : suggestedTeamLogId
        lastTriedTeamLogId = teamLogId
        const { data, error } = await supabase
          .from("teams")
          .insert({
            team_name: teamName.trim(),
            team_log_id: teamLogId,
            game_mode: gameMode,
            universe: universe,
            session_name: sessionName,
            credits: getStartingCredits(),
            eco_points: 0,
            env_points: 0,
            soc_points: 0,
            current_round: 1,
          })
          .select()
          .single()

        if (!error) {
          createdTeam = data
          insertError = null
          break
        }

        insertError = error
        const constraint = typeof error === "object" && error !== null && "constraint" in error
          ? String((error as { constraint?: string }).constraint || "")
          : ""
        const details = `${error.code || ""} ${error.message || ""} ${error.details || ""} ${error.hint || ""} ${constraint}`.toLowerCase()
        const isTeamLogIdConflict = error.code === "23505" && details.includes("team_log_id")
        if (isTeamLogIdConflict) {
          continue
        }
        break
      }

      if (insertError || !createdTeam) {
        console.error("Supabase insert error:", insertError)
        
        // Only show duplicate-name modal when the same name already exists in THIS session run.
        if (insertError?.code === "23505" || insertError?.message?.includes("duplicate") || insertError?.message?.includes("unique")) {
          let scopedDuplicateQuery = supabase
            .from("teams")
            .select(LOBBY_TEAM_SELECT_COLUMNS)
            .eq("game_mode", gameMode)
            .eq("session_name", sessionName)
            .ilike("team_name", teamName.trim())
            .order("created_at", { ascending: true })
            .limit(1)
          if (sessionStartIso) {
            scopedDuplicateQuery = scopedDuplicateQuery.gte("created_at", sessionStartIso)
          }
          const { data: scopedDuplicate } = await scopedDuplicateQuery.maybeSingle()
          if (scopedDuplicate) {
            setPendingResumeTeam(scopedDuplicate)
            setDuplicateNameError(null)
            setShowDuplicateNameModal(true)
            setJoining(false)
            return
          }
        }
        
        throw insertError || new Error("Failed to create team")
      }

      // Store team ID and universe in localStorage for session
      localStorage.setItem("teamId", createdTeam.id)
      localStorage.setItem("teamName", createdTeam.team_name)
      localStorage.setItem("gameMode", gameMode)
      localStorage.setItem("gameDifficulty", gameDifficulty)
      localStorage.setItem("sessionName", sessionName)
      if (createdTeam.universe) {
        localStorage.setItem("universe", createdTeam.universe.toString())
      }

      // Navigate to dashboard
      router.push("/dashboard")
    } catch (error: any) {
      console.error("Error joining game:", error)
      console.error("Full error object:", JSON.stringify(error, null, 2))
      
      let errorMessage = "Error joining game.\n\n"
      
      // Show the actual error message first
      const actualError = error.message || error.error?.message || JSON.stringify(error)
      errorMessage += `Details: ${actualError}\n\n`
      
      if (error.message?.includes("Invalid API key") || error.message?.includes("JWT")) {
        errorMessage += "Fix: Check your .env.local file and ensure NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY is set correctly."
      } else if (error.message?.includes("relation") || error.message?.includes("does not exist")) {
        errorMessage += "Fix: Run the SQL schema from lib/db-schema.sql in your Supabase SQL Editor."
      } else if (error.message?.includes("column") || error.message?.includes("schema cache")) {
        errorMessage += "Fix: Run lib/fix-database.sql in your Supabase SQL Editor. If tables exist, try refreshing Supabase schema cache."
      } else if (error.message?.includes("permission") || error.message?.includes("policy")) {
        errorMessage += "Fix: Check Row Level Security (RLS) policies. Make sure the 'Allow all operations on teams' policy exists."
      } else {
        errorMessage += "Please check the browser console for more details."
      }
      
      alert(errorMessage)
    } finally {
      setJoining(false)
    }
  }

  return (
    <>
      <style jsx global>{`
        .lobby-how-to-play-grid {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.75rem;
          width: 100%;
        }

        .lobby-how-to-play-step {
          width: clamp(14rem, 28vw, 22rem);
          max-width: 100%;
          box-sizing: border-box;
        }

        @media (max-width: 768px) {
          /* Mobile lobby adjustments */
          .lobby-container {
            padding: 1rem !important;
          }
          
          .lobby-content {
            width: 100% !important;
            max-width: 100% !important;
          }
          
          .lobby-header {
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 0.75rem !important;
            padding: 1rem !important;
          }
          
          .lobby-title {
            font-size: 1.25rem !important;
          }
          
          .lobby-subtitle {
            font-size: 0.8rem !important;
          }
          
          .lobby-card {
            width: 100% !important;
            padding: 1rem !important;
          }
          
          .lobby-input-group {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 0.75rem !important;
          }
          
          .lobby-input {
            width: 100% !important;
          }
          
          .lobby-button {
            width: 100% !important;
          }
          
          .teams-list {
            width: 100% !important;
          }
          
          .team-item {
            padding: 0.75rem !important;
            font-size: 0.875rem !important;
          }

          .lobby-how-to-play-grid {
            align-items: stretch !important;
          }

          .lobby-how-to-play-step {
            width: 100% !important;
          }
        }
        
        @media (max-width: 480px) {
          .lobby-container {
            padding: 0.75rem !important;
          }
          
          .lobby-title {
            font-size: 1.125rem !important;
          }
          
          .lobby-card {
            padding: 0.75rem !important;
          }
        }
      `}</style>
      <div className="lobby-container min-h-screen bg-slate-50" style={{ backgroundColor: '#f8fafc', minHeight: '100vh', padding: '2rem', display: 'flex', justifyContent: 'center' }}>
      <div className="lobby-content space-y-6" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%', maxWidth: '1100px' }}>
        {/* Header */}
        <div className="lobby-header flex items-center justify-between bg-white rounded-lg shadow-sm" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)', padding: '0.5rem', border: '1px solid #e5e7eb', width: '100%' }}>
          <div className="flex items-center gap-3" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Image
              src="/equilibrium-logo-small.png"
              alt="Equilibrium Logo"
              width={40}
              height={40}
              style={{ objectFit: 'contain' }}
              priority
            />
            <div>
              <h1 className="lobby-title text-2xl font-bold text-gray-900" style={{ fontSize: '1.5rem', fontWeight: '700', color: '#111827', letterSpacing: '-0.02em' }}>Game Lobby</h1>
              <p className="lobby-subtitle text-sm text-gray-600" style={{ fontSize: '0.875rem', color: '#4b5563', letterSpacing: '-0.02em' }}>
                {gameModeName} Mode - Session: {sessionName || "Missing session link"}
              </p>
            </div>
          </div>
        </div>

        {!sessionName && (
          <Card style={{ backgroundColor: '#fff7ed', border: '1px solid #fdba74', borderRadius: '0.5rem', width: '100%' }}>
            <CardContent style={{ padding: '0.75rem 1rem' }}>
              <p style={{ margin: 0, color: '#9a3412', fontSize: '0.875rem', letterSpacing: '-0.02em' }}>
                Invalid link: missing session. Please scan the session QR or open the session-specific link from your instructor.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Join a Team Card */}
        <Card className="lobby-card bg-white shadow-sm" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)', border: '1px solid #e5e7eb', padding: '0.5rem', width: '100%' }}>
          <CardHeader style={{ padding: '0.5rem' }}>
            <div className="flex items-center gap-2" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Users className="h-5 w-5 text-emerald-600" style={{ width: '1.25rem', height: '1.25rem', color: '#10b981' }} />
              <CardTitle className="text-lg" style={{ fontSize: '1.125rem', fontWeight: '600', color: '#111827', letterSpacing: '-0.02em' }}>Join a Team</CardTitle>
            </div>
            <CardDescription style={{ color: '#6b7280', fontSize: '0.875rem', marginTop: '0.5rem', letterSpacing: '-0.02em' }}>
              Choose a unique name for your team to get started
            </CardDescription>
          </CardHeader>
          <CardContent style={{ padding: '0.5rem' }}>
            <div className="lobby-input-group flex items-end gap-3" style={{ display: 'flex', alignItems: 'flex-end', gap: '0.75rem' }}>
              <div className="flex-1">
                <label className="text-sm font-medium text-gray-700 mb-2 block" style={{ fontSize: '0.875rem', fontWeight: '500', color: '#374151', marginBottom: '0.5rem', display: 'block', letterSpacing: '-0.02em' }}>Team Name</label>
                <Input
                  type="text"
                  placeholder="Enter your team name"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  className="lobby-input w-full"
                  style={{ width: '100%' }}
                  maxLength={50}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && teamName.trim() && !joining) {
                      handleJoinGame()
                    }
                  }}
                />
              </div>
              <Button
                onClick={handleJoinGame}
                disabled={!teamName.trim() || joining || !sessionName}
                className="lobby-button bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2"
                style={{ backgroundColor: '#059669', color: '#ffffff', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', borderRadius: '0.375rem', border: 'none', cursor: (!teamName.trim() || joining || !sessionName) ? 'not-allowed' : 'pointer', opacity: (!teamName.trim() || joining || !sessionName) ? 0.5 : 1 }}
              >
                {joining ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" style={{ width: '1rem', height: '1rem' }} />
                    <span style={{ letterSpacing: '-0.02em' }}>Joining...</span>
                  </>
                ) : (
                  <>
                    <span style={{ letterSpacing: '-0.02em' }}>Join Game</span>
                    <ArrowRight className="h-4 w-4" style={{ width: '1rem', height: '1rem' }} />
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Active Teams Section */}
        {teams.length > 0 && (
          <div className="space-y-4" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%' }}>
            <div className="flex items-center justify-between" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 className="text-lg font-semibold text-gray-900" style={{ fontSize: '1.125rem', fontWeight: '600', color: '#111827', letterSpacing: '-0.02em' }}>
                Active Teams ({teams.length})
              </h2>
              <Button
                variant="outline"
                className="flex items-center gap-2"
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', borderRadius: '0.375rem', border: '1px solid #e5e7eb', backgroundColor: '#ffffff', color: '#374151' }}
              >
                <Clock className="h-4 w-4 text-emerald-600" style={{ width: '1rem', height: '1rem', color: '#10b981' }} />
                <span style={{ letterSpacing: '-0.02em' }}>Ready to Play</span>
              </Button>
            </div>
            <div className="teams-list space-y-3" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {teams.map((team) => (
                <Card
                  key={team.id}
                  className="team-item bg-white shadow-sm"
                  style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)', border: '1px solid #e5e7eb', padding: '0.5rem', width: '100%' }}
                >
                  <div className="flex items-center justify-between" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div className="flex items-center gap-3" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div className="h-10 w-10 bg-emerald-600 rounded-full flex items-center justify-center flex-shrink-0" style={{ height: '2.5rem', width: '2.5rem', backgroundColor: '#059669', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <span className="text-white font-bold text-sm" style={{ color: '#ffffff', fontWeight: '700', fontSize: '0.875rem', letterSpacing: '-0.02em' }}>
                          {team.team_name.substring(0, 2).toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <div className="font-semibold text-gray-900" style={{ fontWeight: '600', color: '#111827', fontSize: '0.875rem', letterSpacing: '-0.02em' }}>{team.team_name}</div>
                        {isLargeCohortGame(gameMode) && team.universe && (
                          <div className="text-sm text-gray-600" style={{ fontSize: '0.875rem', color: '#4b5563', letterSpacing: '-0.02em' }}>
                            {getUniverseDisplay(team.universe)}
                          </div>
                        )}
                      </div>
                    </div>
                    <Badge className="bg-yellow-100 text-yellow-800" style={{ backgroundColor: '#fef3c7', color: '#92400e', padding: '0.25rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500', letterSpacing: '-0.02em' }}>
                      Waiting
                    </Badge>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* How to Play Section */}
        <Card className="bg-white" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)', border: '1px solid #e2e8f0', padding: '0.5rem', width: '100%' }}>
          <CardHeader style={{ padding: '0.5rem' }}>
            <div className="flex items-center gap-2" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle2 className="h-5 w-5 text-emerald-500" style={{ width: '1.25rem', height: '1.25rem', color: '#10b981' }} />
              <CardTitle className="text-lg" style={{ fontSize: '1.625rem', fontWeight: '700', color: '#111827', letterSpacing: '-0.02em', backgroundColor: '#fde047', padding: '0.1rem 0.4rem', borderRadius: '0.2rem' }}>How to Play!</CardTitle>
            </div>
          </CardHeader>
          <CardContent style={{ padding: '0.5rem' }}>
            <div className="lobby-how-to-play-grid">
              {[
                "Check all orders and investments and set a strategy for your team.",
                "Choose your investment and purchase it.",
                "Choose up to two customers orders and bid on them! If you outbid other teams, you can win one customer order at each round.",
                "Click 'I'm Ready!' and wait for the round to end.",
                "Click on the Equilibrium icon to see your team's portfolio.",
              ].map((step, index) => (
                <div
                  key={step}
                  className="lobby-how-to-play-step"
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '0.5rem',
                    padding: '0.75rem',
                    display: 'flex',
                    gap: '0.5rem',
                    alignItems: 'flex-start',
                  }}
                >
                  <div
                    style={{
                      minWidth: '1.5rem',
                      width: '1.5rem',
                      height: '1.5rem',
                      borderRadius: '9999px',
                      backgroundColor: '#10b981',
                      color: '#052e16',
                      fontWeight: 700,
                      fontSize: '0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginTop: '0.1rem'
                    }}
                  >
                    {index + 1}
                  </div>
                  <p style={{ margin: 0, color: '#1f2937', fontSize: '0.875rem', letterSpacing: '-0.02em', lineHeight: 1.45, fontWeight: 500 }}>
                    {step}
                  </p>
                </div>
              ))}
            </div>
            <p style={{ marginTop: '0.75rem', marginBottom: 0, color: '#a16207', fontSize: '0.875rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
              Compete over {getGameLength(gameMode)} rounds to lead in ECO, while preserving enough credits for gift eligibility.
            </p>
          </CardContent>
        </Card>

        {/* Duplicate Name Modal */}
        {showDuplicateNameModal && (
          <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
              <button
                onClick={() => {
                  setShowDuplicateNameModal(false)
                  setDuplicateNameError(null)
                  setPendingResumeTeam(null)
                }}
                className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
                style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
              >
                <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
              </button>
              <CardHeader style={{ padding: '0 0 8px 0', paddingRight: '2.5rem' }}>
                <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>
                  {pendingResumeTeam ? "Rejoin Existing Team?" : "Team Name Already Taken"}
                </CardTitle>
              </CardHeader>
              <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
              <CardContent style={{ padding: '0' }}>
                {pendingResumeTeam ? (
                  <p style={{ fontSize: '0.875rem', color: '#475569', margin: 0, letterSpacing: '-0.02em' }}>
                    A team named <strong>{pendingResumeTeam.team_name}</strong> already exists in this session.
                    <br />
                    Did your team log out and are you trying to rejoin this same team?
                  </p>
                ) : (
                  <p style={{ fontSize: '0.875rem', color: '#475569', margin: 0, letterSpacing: '-0.02em' }}>
                    {duplicateNameError || DUPLICATE_TEAM_NAME_MESSAGE}
                  </p>
                )}
              </CardContent>
              <CardFooter className="flex gap-2 justify-center" style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem' }}>
                {pendingResumeTeam ? (
                  <>
                    <Button
                      onClick={() => {
                        setPendingResumeTeam(null)
                        setDuplicateNameError(DUPLICATE_TEAM_NAME_MESSAGE)
                        setShowDuplicateNameModal(true)
                      }}
                      style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#e2e8f0', color: '#0f172a', border: 'none' }}
                    >
                      No
                    </Button>
                    <Button
                      onClick={() => {
                        const teamToResume = pendingResumeTeam
                        if (!teamToResume) return
                        localStorage.setItem("teamId", teamToResume.id)
                        localStorage.setItem("teamName", teamToResume.team_name)
                        localStorage.setItem("gameMode", teamToResume.game_mode || gameMode)
                        localStorage.setItem("gameDifficulty", gameDifficulty)
                        localStorage.setItem("sessionName", teamToResume.session_name || sessionName)
                        if (teamToResume.universe) {
                          localStorage.setItem("universe", teamToResume.universe.toString())
                        } else {
                          localStorage.removeItem("universe")
                        }
                        setShowDuplicateNameModal(false)
                        setDuplicateNameError(null)
                        setPendingResumeTeam(null)
                        router.push("/dashboard")
                      }}
                      style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#0f766e', color: '#ffffff', border: 'none' }}
                    >
                      Yes, rejoin
                    </Button>
                  </>
                ) : (
                  <Button
                    onClick={() => {
                      setShowDuplicateNameModal(false)
                      setDuplicateNameError(null)
                      setPendingResumeTeam(null)
                    }}
                    style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
                  >
                    OK
                  </Button>
                )}
              </CardFooter>
            </Card>
          </div>
        )}
      </div>
    </div>
    </>
  )
}

export default function LobbyPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
          <p>Loading...</p>
        </div>
      </div>
    }>
      <LobbyPageContent />
    </Suspense>
  )
}

