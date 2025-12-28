"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Gamepad2, Users, Trophy, BookOpen, Award, Calendar } from "lucide-react"
import { getGameState, updateGameState } from "@/lib/team-operations"

const GAME_MODES = [
  { id: "executive", name: "Executive", icon: Trophy, color: "bg-blue-500 hover:bg-blue-600" },
  { id: "educative", name: "Educative", icon: BookOpen, color: "bg-green-500 hover:bg-green-600" },
  { id: "champions-league", name: "Champions League", icon: Award, color: "bg-purple-500 hover:bg-purple-600" },
  { id: "executive-series", name: "Executive Series", icon: Gamepad2, color: "bg-orange-500 hover:bg-orange-600" },
]

export default function AdminLobbyPage() {
  const router = useRouter()
  const [sessionName, setSessionName] = useState("")
  const [currentSessionName, setCurrentSessionName] = useState<string | null>(null)
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(false) // Start as false so UI is immediately available

  useEffect(() => {
    // Load session in background, don't block UI
    // Use a small delay to ensure component is mounted
    // Only load once on mount, don't reload if user is typing
    const timer = setTimeout(() => {
      loadCurrentSession()
    }, 100)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // Empty deps - only run once on mount

  const loadCurrentSession = async () => {
    if (typeof window === "undefined") return // Don't run on server
    
    setLoading(true)
    try {
      const gameState = await getGameState()
      // Only show active sessions (has name and hasn't ended)
      if (gameState && gameState.session_name && !gameState.session_end_time) {
        setCurrentSessionName(gameState.session_name)
        // Only set sessionName if it's currently empty (don't overwrite user input)
        setSessionName(prev => prev || gameState.session_name || "")
        if (gameState.session_started_at) {
          setSessionStartedAt(gameState.session_started_at)
        }
      } else {
        // No active session exists, but don't clear if user is typing
        setCurrentSessionName(null)
        // Only clear sessionName if it's empty (don't clear user input)
        setSessionName(prev => prev || "")
        setSessionStartedAt(null)
      }
    } catch (error) {
      console.error("Error loading session:", error)
      // Don't block the UI if there's an error loading session
      setCurrentSessionName(null)
      // Don't clear user input on error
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
      
      // When starting a new session, clear any previous session end time
      const success = await updateGameState({
        session_name: trimmedName,
        session_started_at: now,
        session_end_time: null, // Ensure new session is active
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
    
    console.log("Button clicked for game mode:", gameModeId)
    
    // Allow navigation even without session name, but warn the user
    if (!currentSessionName) {
      const proceed = window.confirm("No session name is set. You can set one later, but it's recommended to set it now. Continue anyway?")
      if (!proceed) {
        return
      }
    }
    
    // Navigate to the game mode page
    const targetUrl = `/admin/${gameModeId}`
    console.log("Navigating to:", targetUrl)
    
    // Use window.location as primary method for reliability
    window.location.href = targetUrl
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-8">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-5xl font-bold text-slate-800 mb-4">
            Apparel Sustainability Game
          </h1>
          <Button
            type="button"
            variant="outline"
            className="border-slate-300 text-slate-700 hover:bg-slate-100"
            onClick={() => router.push("/admin/instructions?from=lobby")}
          >
            Instructor Guidance
          </Button>
        </div>

        {/* Session Name Entry */}
        <Card className="mb-8 border-2 border-purple-200 bg-purple-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-purple-800">
              <Calendar className="h-6 w-6" />
              Session Management
              {loading && (
                <span className="text-sm font-normal text-slate-500 ml-2">(Loading...)</span>
              )}
            </CardTitle>
            <CardDescription>
              Set a session name to track this game session
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {currentSessionName ? (
              <div className="space-y-2">
                <div className="bg-white p-4 rounded-lg border border-purple-200">
                  <p className="text-sm text-slate-600 mb-1">Current Session:</p>
                  <p className="text-lg font-semibold text-purple-800">{currentSessionName}</p>
                  {sessionStartedAt && (
                    <p className="text-xs text-slate-500 mt-1">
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
                  className="w-full border-purple-300 text-purple-700 hover:bg-purple-100"
                >
                  Start New Session
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="text-sm font-medium text-slate-700 mb-2 block">
                    Session Name
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g., Session 1 - Class A, Fall 2024"
                    value={sessionName || ""}
                    onChange={(e) => {
                      const newValue = e.target.value
                      console.log("Input changed:", newValue, "trimmed length:", newValue.trim().length)
                      setSessionName(newValue)
                    }}
                    className="bg-white"
                    maxLength={100}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && sessionName && sessionName.trim().length > 0) {
                        e.preventDefault()
                        handleSetSessionName()
                      }
                    }}
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    Enter a descriptive name for this game session (e.g., "Session 1 - Class A, Fall 2024")
                  </p>
                  {/* Debug: Show current state */}
                  {process.env.NODE_ENV === 'development' && (
                    <p className="text-xs text-gray-400 mt-1">
                      Debug: Input length = {sessionName?.length || 0}, Trimmed length = {sessionName?.trim().length || 0}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    console.log("Set session name clicked, sessionName:", sessionName, "trimmed:", sessionName?.trim())
                    handleSetSessionName()
                  }}
                  disabled={!sessionName || !sessionName.trim() || sessionName.trim().length === 0}
                  className="w-full bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                  size="lg"
                >
                  Set Session Name {sessionName && sessionName.trim().length > 0 ? "✓" : ""}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Game Mode Cards - only show once a session has been created */}
        {currentSessionName && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {GAME_MODES.map((mode) => {
              const Icon = mode.icon
              return (
                <Card 
                  key={mode.id} 
                  className="hover:shadow-xl transition-shadow"
                >
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`p-3 rounded-lg ${mode.color} text-white`}>
                          <Icon className="h-6 w-6" />
                        </div>
                        <div>
                          <CardTitle className="text-2xl">{mode.name}</CardTitle>
                          <CardDescription>Click to manage this game mode</CardDescription>
                        </div>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Button
                      type="button"
                      onClick={() => {
                        console.log("Button clicked:", mode.id)
                        handleSelectGameMode(mode.id)
                      }}
                      className={`w-full ${mode.color} text-white`}
                      size="lg"
                    >
                      Open {mode.name} Game
                    </Button>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}

        {/* Back to Admin Control Room */}
        <div className="mt-8 text-center">
          <Button
            variant="outline"
            onClick={() => router.push("/admin")}
            className="text-slate-600"
          >
            ← Back to Admin Control Room
          </Button>
        </div>
      </div>
    </div>
  )
}

