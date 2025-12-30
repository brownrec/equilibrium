"use client"

import { useState, useEffect, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Image from "next/image"
import { Users, ArrowRight, Loader2, Clock, CheckCircle2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { supabase } from "@/lib/supabase"
import { isLargeCohortGame, getUniverseDisplay, getGameLength } from "@/lib/game-mode-utils"
import { getGameState } from "@/lib/team-operations"
import { XCircle } from "lucide-react"

const GAME_MODE_NAMES: Record<string, string> = {
  executive: "Executive",
  educative: "Educative",
  "champions-league": "Champions League",
  "executive-series": "Executive Series",
}

function LobbyPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const gameMode = searchParams.get("gameMode") || "executive"
  const gameModeName = GAME_MODE_NAMES[gameMode] || gameMode

  const [teamName, setTeamName] = useState("")
  const [teams, setTeams] = useState<any[]>([])
  const [joining, setJoining] = useState(false)
  const [showDuplicateNameModal, setShowDuplicateNameModal] = useState(false)
  const [duplicateNameError, setDuplicateNameError] = useState<string | null>(null)

  // Load existing teams for this game mode
  useEffect(() => {
    loadTeams()
    // Poll for team updates less frequently to reduce noise
    const interval = setInterval(loadTeams, 5000) // Changed from 2000ms to 5000ms
    return () => clearInterval(interval)
  }, [gameMode])

  const loadTeams = async () => {
    try {
      // Get current session state to filter teams
      const gameState = await getGameState()
      
      // Only show teams from ACTIVE sessions (has name and hasn't ended)
      // If session_end_time column doesn't exist yet, treat null/undefined as active
      const hasSessionName = gameState?.session_name && String(gameState.session_name).trim().length > 0
      const hasEndTime = gameState?.session_end_time !== null && 
                        gameState?.session_end_time !== undefined && 
                        String(gameState.session_end_time).trim().length > 0
      const isSessionEnded = hasEndTime
      const currentSessionName = (hasSessionName && !isSessionEnded) 
        ? String(gameState.session_name).trim()
        : null
      
      // Debug: Log session filtering
      console.log("Loading teams for game mode:", gameMode, "Active Session:", currentSessionName)
      
      if (!currentSessionName) {
        // No active session - return empty array (don't show any teams)
        console.log("No active session - showing empty team list")
        setTeams([])
        return
      }
      
      let query = supabase
        .from("teams")
        .select("*")
        .eq("game_mode", gameMode)
        .eq("session_name", currentSessionName) // Only teams from this active session
      
      query = query.order("created_at", { ascending: true })

      const { data, error } = await query

      if (error) {
        console.error("Supabase error:", error)
        setTeams([])
        return
      }
      
      console.log(`Found ${data?.length || 0} teams for active session "${currentSessionName}"`)
      setTeams(data || [])
    } catch (error) {
      console.error("Error loading teams:", error)
      setTeams([]) // Set empty array on error
    }
  }

  const handleJoinGame = async () => {
    if (!teamName.trim()) {
      alert("Please enter a team name")
      return
    }

    // Check if team name already exists in this game mode (case-insensitive)
    const nameTaken = teams.some(t => 
      t.team_name.toLowerCase().trim() === teamName.toLowerCase().trim()
    )
    
    // Also check in database (in case teams list is not up to date)
    try {
      const { data: existingTeam } = await supabase
        .from("teams")
        .select("team_name")
        .eq("game_mode", gameMode)
        .ilike("team_name", teamName.trim())
        .single()
      
      if (nameTaken || existingTeam) {
        setDuplicateNameError(`The team name "${teamName.trim()}" is already taken in this game mode. Please choose a different name.`)
        setShowDuplicateNameModal(true)
        return
      }
    } catch (checkError) {
      // If single() fails, it means no duplicate found, which is good
      // Continue with team creation
    }

    setJoining(true)
    try {
      // Get current ACTIVE session name (must have name and not be ended)
      const gameState = await getGameState()
      console.log("Game state when joining:", gameState)
      
      // Check if session is active: has name, and either no end_time or end_time is null/undefined
      // If session_end_time column doesn't exist, it will be undefined, which we treat as active
      const hasSessionName = gameState?.session_name && String(gameState.session_name).trim().length > 0
      
      // Session is ended only if session_end_time exists AND has a value (not null, not undefined, not empty string)
      const hasEndTime = gameState?.session_end_time !== null && 
                        gameState?.session_end_time !== undefined && 
                        String(gameState.session_end_time).trim().length > 0
      const isSessionEnded = hasEndTime
      
      const currentSessionName = (hasSessionName && !isSessionEnded) 
        ? String(gameState.session_name).trim()
        : null
      
      console.log("Session check - hasName:", hasSessionName, "hasEndTime:", hasEndTime, "isEnded:", isSessionEnded, "sessionName:", currentSessionName)
      console.log("Raw session_name:", gameState?.session_name, "Raw session_end_time:", gameState?.session_end_time)
      
      if (!currentSessionName) {
        alert("No active session found. Please ask the admin to start a session first.")
        setJoining(false)
        return
      }
      
      // For large cohort games, don't assign universe yet (will be done manually by admin)
      // For small games, assign to universe 'A' (single universe)
      let universe: string | null = null
      if (!isLargeCohortGame(gameMode)) {
        universe = "A" // Small games always use universe A
      }
      
      // Create new team with game mode and active session name (universe will be null for large games until allocated)
      const { data, error } = await supabase
        .from("teams")
        .insert({
          team_name: teamName.trim(),
          game_mode: gameMode,
          universe: universe,
          session_name: currentSessionName, // Only assign to active session
          credits: 20,
          eco_points: 0,
          env_points: 0,
          soc_points: 0,
          current_round: 1,
        })
        .select()
        .single()

      if (error) {
        console.error("Supabase insert error:", error)
        
        // Check if it's a duplicate name error from database constraint
        if (error.code === "23505" || error.message?.includes("duplicate") || error.message?.includes("unique")) {
          setDuplicateNameError(`The team name "${teamName.trim()}" is already taken in this game mode. Please choose a different name.`)
          setShowDuplicateNameModal(true)
          setJoining(false)
          return
        }
        
        throw error
      }

      // Store team ID and universe in localStorage for session
      localStorage.setItem("teamId", data.id)
      localStorage.setItem("teamName", data.team_name)
      localStorage.setItem("gameMode", gameMode)
      if (data.universe) {
        localStorage.setItem("universe", data.universe.toString())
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
      <div className="lobby-content space-y-6" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: 'fit-content' }}>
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
                {gameModeName} Mode - Join as a team to start playing
              </p>
            </div>
          </div>
        </div>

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
                disabled={!teamName.trim() || joining}
                className="lobby-button bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2"
                style={{ backgroundColor: '#059669', color: '#ffffff', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', borderRadius: '0.375rem', border: 'none', cursor: (!teamName.trim() || joining) ? 'not-allowed' : 'pointer', opacity: (!teamName.trim() || joining) ? 0.5 : 1 }}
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
        <Card className="bg-slate-900 text-white" style={{ backgroundColor: '#1e293b', borderRadius: '0.5rem', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)', border: '1px solid #334155', padding: '0.5rem', width: '100%' }}>
          <CardHeader style={{ padding: '0.5rem' }}>
            <div className="flex items-center gap-2" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle2 className="h-5 w-5 text-emerald-500" style={{ width: '1.25rem', height: '1.25rem', color: '#10b981' }} />
              <CardTitle className="text-lg text-white" style={{ fontSize: '1.125rem', fontWeight: '600', color: '#ffffff', letterSpacing: '-0.02em' }}>How to Play</CardTitle>
            </div>
          </CardHeader>
          <CardContent style={{ padding: '0.5rem' }}>
            <ol className="space-y-2 list-decimal list-inside" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingLeft: '1.5rem' }}>
              <li className="text-slate-200" style={{ color: '#e2e8f0', fontSize: '0.875rem', letterSpacing: '-0.02em' }}>
                Enter a unique team name and join the game lobby
              </li>
              <li className="text-slate-200" style={{ color: '#e2e8f0', fontSize: '0.875rem', letterSpacing: '-0.02em' }}>
                Make investments, bid on orders!
              </li>
              <li className="text-slate-200" style={{ color: '#e2e8f0', fontSize: '0.875rem', letterSpacing: '-0.02em' }}>
                Compete over {getGameLength(gameMode)} rounds to build the most sustainable supply chain
              </li>
            </ol>
          </CardContent>
        </Card>

        {/* Duplicate Name Modal */}
        {showDuplicateNameModal && (
          <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: '33.333%', minWidth: '400px', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
              <button
                onClick={() => {
                  setShowDuplicateNameModal(false)
                  setDuplicateNameError(null)
                }}
                className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
                style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
              >
                <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
              </button>
              <CardHeader style={{ padding: '0 0 8px 0', paddingRight: '2.5rem' }}>
                <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>Team Name Already Taken</CardTitle>
              </CardHeader>
              <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
              <CardContent style={{ padding: '0' }}>
                <p style={{ fontSize: '0.875rem', color: '#475569', margin: 0, letterSpacing: '-0.02em' }}>
                  {duplicateNameError || "This team name is already taken. Please choose a different name."}
                </p>
              </CardContent>
              <CardFooter className="flex gap-2 justify-center" style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem' }}>
                <Button
                  onClick={() => {
                    setShowDuplicateNameModal(false)
                    setDuplicateNameError(null)
                  }}
                  style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
                >
                  OK
                </Button>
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

