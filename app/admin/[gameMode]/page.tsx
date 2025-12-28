"use client"

import { useState, useEffect } from "react"
import { useRouter, useParams } from "next/navigation"
import { QRCodeSVG } from "qrcode.react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Users, ArrowLeft, RefreshCw, Copy, Check } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { isLargeCohortGame, getUniverseDisplay } from "@/lib/game-mode-utils"
import { allocateTeamsToUniverses, getGameState } from "@/lib/team-operations"

const GAME_MODE_NAMES: Record<string, string> = {
  executive: "Executive",
  educative: "Educative",
  "champions-league": "Champions League",
  "executive-series": "Executive Series",
}

export default function GameModePage() {
  const router = useRouter()
  const params = useParams()
  const gameMode = params.gameMode as string
  const gameModeName = GAME_MODE_NAMES[gameMode] || gameMode

  const [teams, setTeams] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [allocatingUniverses, setAllocatingUniverses] = useState(false)
  const [showAllocationConfirm, setShowAllocationConfirm] = useState(false)

  // Get the full URL for QR code
  const getLobbyUrl = () => {
    if (typeof window !== "undefined") {
      const baseUrl = window.location.origin
      return `${baseUrl}/lobby?gameMode=${gameMode}`
    }
    return ""
  }

  const lobbyUrl = getLobbyUrl()

  // Load teams for this game mode
  useEffect(() => {
    loadTeams()
    // Poll for team updates every 2 seconds
    const interval = setInterval(loadTeams, 2000)
    return () => clearInterval(interval)
  }, [gameMode])

  const loadTeams = async () => {
    try {
      setLoading(true)
      // Get current active session (has name and hasn't ended)
      const gameState = await getGameState()
      const currentSessionName = (gameState?.session_name && !gameState?.session_end_time) 
        ? gameState.session_name 
        : null
      
      if (!currentSessionName) {
        // No active session - show empty list
        setTeams([])
        setLoading(false)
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

    // Check if teams already have universes assigned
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
        await loadTeams() // Refresh the teams list
      } else {
        alert("Failed to allocate teams to universes. Please try again.")
      }
    } catch (error) {
      console.error("Error allocating universes:", error)
      alert("An error occurred while allocating teams to universes.")
    } finally {
      setAllocatingUniverses(false)
      setShowAllocationConfirm(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-8">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <Button
            variant="outline"
            onClick={() => router.push("/admin/lobby")}
            className="mb-4"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Game Modes
          </Button>
          <h1 className="text-4xl font-bold text-slate-800 mb-2">
            {gameModeName} Game Mode
          </h1>
          <p className="text-lg text-slate-600">
            Teams can scan the QR code below to join this game
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* QR Code Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QRCodeSVG value={lobbyUrl} className="h-6 w-6" />
                QR Code for Teams
              </CardTitle>
              <CardDescription>
                Scan this code to join the {gameModeName} game
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-center p-6 bg-white rounded-lg border-2 border-slate-200">
                <QRCodeSVG
                  value={lobbyUrl}
                  size={256}
                  level="H"
                  includeMargin={true}
                />
              </div>

              {/* URL Display */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">
                  Join URL
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={lobbyUrl}
                    readOnly
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                  />
                  <Button
                    onClick={copyToClipboard}
                    variant="outline"
                    size="sm"
                    className="whitespace-nowrap"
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
              </div>

              <Button
                onClick={loadTeams}
                variant="outline"
                className="w-full"
                disabled={loading}
              >
                <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                Refresh Teams
              </Button>
            </CardContent>
          </Card>

          {/* Teams List Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-6 w-6" />
                Joined Teams
                <Badge variant="secondary" className="ml-2">
                  {teams.length}
                </Badge>
              </CardTitle>
              <CardDescription>
                Teams that have joined this game mode
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loading && teams.length === 0 ? (
                <div className="text-center py-8 text-slate-500">
                  <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-2" />
                  <p>Loading teams...</p>
                </div>
              ) : teams.length === 0 ? (
                <div className="text-center py-8 text-slate-500">
                  <Users className="h-12 w-12 mx-auto mb-4 text-slate-300" />
                  <p className="text-lg font-medium">No teams joined yet</p>
                  <p className="text-sm">Teams will appear here when they scan the QR code</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {teams.map((team, index) => (
                    <div
                      key={team.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-blue-500 text-white font-semibold">
                          {index + 1}
                        </div>
                      <div>
                        <p className="font-medium text-slate-800">{team.team_name}</p>
                        <p className="text-xs text-slate-500">
                          Joined {new Date(team.created_at).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {isLargeCohortGame(gameMode) && (
                        <Badge 
                          variant={team.universe ? "default" : "outline"} 
                          className={team.universe ? "bg-blue-500" : "border-yellow-500 text-yellow-600"}
                        >
                          {team.universe ? getUniverseDisplay(team.universe) : "Unassigned"}
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-xs">
                        Ready
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Universe Allocation Button (only for large cohort games) */}
      {isLargeCohortGame(gameMode) && teams.length > 0 && (
        <Card className="mt-6 border-2 border-blue-200 bg-blue-50">
          <CardHeader>
            <CardTitle className="text-xl text-blue-800">Universe Allocation</CardTitle>
            <CardDescription>
              Allocate all teams to universes. Teams will be randomly distributed with 7-11 teams per universe (ideally 10).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="bg-white p-4 rounded-lg border border-blue-200">
                <p className="text-sm text-slate-700 mb-2">
                  <strong>Total Teams:</strong> {teams.length}
                </p>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>Teams with Universe:</strong> {teams.filter(t => t.universe).length}
                </p>
                <p className="text-sm text-slate-700">
                  <strong>Unassigned Teams:</strong> {teams.filter(t => !t.universe).length}
                </p>
              </div>
              <Button
                onClick={handleAllocateUniverses}
                disabled={allocatingUniverses || teams.length === 0}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                size="lg"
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
        <div className="mt-6 flex gap-4 justify-center">
          <Button
            onClick={() => router.push(`/admin`)}
            variant="outline"
          >
            Go to Control Room
          </Button>
          <Button
            onClick={() => router.push("/admin/lobby")}
            variant="default"
          >
            Back to Game Modes
          </Button>
        </div>
      </div>
    </div>
  )
}

