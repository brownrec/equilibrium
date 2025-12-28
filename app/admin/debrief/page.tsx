"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, BarChart3, TrendingUp, Award } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams, getGameState } from "@/lib/team-operations"
import { getOrderWinnersCount } from "@/lib/debrief-operations"
import { isLargeCohortGame, getGameLength, isLongGame } from "@/lib/game-mode-utils"
import scenariosData from "@/data/scenarios.json"
import MainLeaderboard from "@/components/debrief/MainLeaderboard"
import OrderWinners from "@/components/debrief/OrderWinners"
import ScenarioAnalysis from "@/components/debrief/ScenarioAnalysis"

export default function DebriefPage() {
  const router = useRouter()
  const [selectedView, setSelectedView] = useState<"main" | "scenario" | null>(null)
  const [selectedScenario, setSelectedScenario] = useState<string | null>(null)
  const [selectedMetric, setSelectedMetric] = useState<"eco" | "env" | "soc">("eco")
  const [gameMode, setGameMode] = useState<string>("executive")
  const [sessionName, setSessionName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadGameMode()
  }, [])

  const loadGameMode = async () => {
    try {
      const gameState = await getGameState()
      if (gameState?.session_name) {
        setSessionName(gameState.session_name)
      }
      
      const teams = await getAllTeams()
      if (teams.length > 0) {
        // Get most common game mode
        const gameModeCounts: Record<string, number> = {}
        teams.forEach(team => {
          const mode = team.game_mode || "executive"
          gameModeCounts[mode] = (gameModeCounts[mode] || 0) + 1
        })
        const mostCommonMode = Object.entries(gameModeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "executive"
        setGameMode(mostCommonMode)
      }
    } catch (error) {
      console.error("Error loading game mode:", error)
    } finally {
      setLoading(false)
    }
  }

  const isLong = isLongGame(gameMode)
  const gameLength = getGameLength(gameMode)

  // Filter scenarios based on game mode
  const availableScenarios = (scenariosData as any[]).filter(scenario => {
    if (scenario.id === "3-badge") return false // Skip badge opt-in scenario
    return true
  })

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <div className="text-center">
          <BarChart3 className="h-12 w-12 animate-pulse mx-auto mb-4 text-slate-400" />
          <p className="text-slate-600">Loading debrief data...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <Button
            variant="outline"
            onClick={() => router.push("/admin")}
            className="mb-4"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Control Room
          </Button>
          <div className="flex items-center gap-3 mb-2">
            <BarChart3 className="h-8 w-8 text-purple-600" />
            <h1 className="text-4xl font-bold text-slate-800">Game Debrief</h1>
          </div>
          <p className="text-lg text-slate-600">
            Comprehensive analysis of game performance and scenario impacts
          </p>
        </div>

        {!selectedView ? (
          /* Main Menu */
          <div className="space-y-6">
            {/* Main Analyses */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-2xl">
                  <TrendingUp className="h-6 w-6 text-blue-600" />
                  Main Analyses
                </CardTitle>
                <CardDescription>
                  Overall game performance metrics
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <Button
                    onClick={() => setSelectedView("main")}
                    className="w-full justify-start text-left h-auto py-3"
                    variant="outline"
                  >
                    <div className="flex flex-col items-start w-full">
                      <span className="font-semibold">Main Leaderboard</span>
                      <span className="text-sm text-slate-500 font-normal">Sortable by Eco, Env, Soc, and Credits</span>
                    </div>
                  </Button>
                  <Button
                    onClick={() => setSelectedView("main")}
                    className="w-full justify-start text-left h-auto py-3"
                    variant="outline"
                  >
                    <div className="flex flex-col items-start w-full">
                      <span className="font-semibold">Most Order Winners</span>
                      <span className="text-sm text-slate-500 font-normal">Teams ranked by total orders won</span>
                    </div>
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Scenario-Based Analyses */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-2xl">
                  <Award className="h-6 w-6 text-purple-600" />
                  Scenario-Based Analyses
                </CardTitle>
                <CardDescription>
                  Detailed scenario impact analysis with bar and line graphs
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {availableScenarios.map((scenario: any) => {
                    const teamDist = isLong ? scenario.teamDistribution?.long : scenario.teamDistribution?.short
                    const round = isLong ? (scenario.roundLong || scenario.round) : scenario.round
                    const teamNumbers = Array.isArray(teamDist) ? teamDist : []
                    
                    return (
                      <Button
                        key={scenario.id}
                        onClick={() => {
                          setSelectedView("scenario")
                          setSelectedScenario(scenario.id)
                        }}
                        className="w-full justify-start text-left h-auto py-3"
                        variant="outline"
                      >
                        <div className="flex flex-col items-start w-full">
                          <div className="flex items-center gap-2 mb-1">
                            <Badge variant="outline" className="font-mono">
                              {scenario.id}
                            </Badge>
                            <span className="font-semibold">{scenario.name}</span>
                          </div>
                          <span className="text-sm text-slate-500 font-normal">
                            Round {round} • Teams: {teamNumbers.length > 0 ? teamNumbers.join(", ") : "All"}
                          </span>
                        </div>
                      </Button>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          </div>
        ) : selectedView === "main" ? (
          /* Main Analyses View */
          <div className="space-y-6">
            <Button
              variant="outline"
              onClick={() => setSelectedView(null)}
              className="mb-4"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Menu
            </Button>
            
            <MainLeaderboard gameMode={gameMode} sessionName={sessionName} />
            <OrderWinners gameMode={gameMode} sessionName={sessionName} />
          </div>
        ) : (
          /* Scenario Analysis View - Direct navigation from button */
          selectedScenario ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelectedScenario(null)
                    setSelectedView(null)
                  }}
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to Menu
                </Button>
                
                {/* Metric Selector */}
                <div className="flex gap-2">
                  <Button
                    variant={selectedMetric === "eco" ? "default" : "outline"}
                    onClick={() => setSelectedMetric("eco")}
                    size="sm"
                    className={selectedMetric === "eco" ? "bg-emerald-600 hover:bg-emerald-700" : ""}
                  >
                    Eco
                  </Button>
                  <Button
                    variant={selectedMetric === "env" ? "default" : "outline"}
                    onClick={() => setSelectedMetric("env")}
                    size="sm"
                    className={selectedMetric === "env" ? "bg-sky-600 hover:bg-sky-700" : ""}
                  >
                    Env
                  </Button>
                  <Button
                    variant={selectedMetric === "soc" ? "default" : "outline"}
                    onClick={() => setSelectedMetric("soc")}
                    size="sm"
                    className={selectedMetric === "soc" ? "bg-violet-600 hover:bg-violet-700" : ""}
                  >
                    Soc
                  </Button>
                </div>
              </div>
              
              <ScenarioAnalysis
                scenarioId={selectedScenario}
                gameMode={gameMode}
                metric={selectedMetric}
                gameLength={gameLength}
                sessionName={sessionName}
              />
            </div>
          ) : (
            /* Scenario Selection - Fallback if needed */
            <div className="space-y-4">
              <Button
                variant="outline"
                onClick={() => setSelectedView(null)}
                className="mb-4"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Menu
              </Button>
              
              <h2 className="text-2xl font-bold text-slate-800 mb-4">Select a Scenario</h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {availableScenarios.map((scenario: any) => {
                  const teamDist = isLong ? scenario.teamDistribution?.long : scenario.teamDistribution?.short
                  const round = isLong ? (scenario.roundLong || scenario.round) : scenario.round
                  const affectedRounds = isLong ? (scenario.affectedRoundsLong || scenario.affectedRounds) : scenario.affectedRounds
                  
                  return (
                    <Card
                      key={scenario.id}
                      className="hover:shadow-lg transition-shadow cursor-pointer"
                      onClick={() => {
                        setSelectedView("scenario")
                        setSelectedScenario(scenario.id)
                      }}
                    >
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Badge variant="outline">{scenario.id}</Badge>
                          {scenario.name}
                        </CardTitle>
                        <CardDescription>
                          {scenario.headline}
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-2 text-sm">
                          <p><strong>Round:</strong> {round}</p>
                          <p><strong>Affected Rounds:</strong> {affectedRounds?.join(", ") || "N/A"}</p>
                          <p><strong>Teams:</strong> {Array.isArray(teamDist) ? teamDist.join(", ") : teamDist || "All"}</p>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  )
}

