"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { ArrowLeft, BarChart3, TrendingUp, Award } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getAllTeams, getGameState } from "@/lib/team-operations"
import { getOrderWinnersCount } from "@/lib/debrief-operations"
import { isLargeCohortGame, getGameLength, isLongGame } from "@/lib/game-mode-utils"
import scenariosData from "@/data/scenarios.json"
import MainLeaderboard from "@/components/debrief/MainLeaderboard"
import OrderWinners from "@/components/debrief/OrderWinners"
import MostPopularInvestments from "@/components/debrief/MostPopularInvestments"
import ScenarioAnalysis from "@/components/debrief/ScenarioAnalysis"
import CumulativeScenarioAnalysis from "@/components/debrief/CumulativeScenarioAnalysis"
import { getAllSessions, SessionInfo } from "@/lib/debrief-operations"

export default function DebriefPage() {
  const router = useRouter()
  const [selectedView, setSelectedView] = useState<"main" | "scenario" | null>(null)
  const [activeTab, setActiveTab] = useState<string>("main")
  const [selectedScenario, setSelectedScenario] = useState<string | null>(null)
  const [selectedMetric, setSelectedMetric] = useState<"eco" | "env" | "soc">("eco")
  const [gameMode, setGameMode] = useState<string>("executive")
  const [sessionName, setSessionName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [scenarioTeamNames, setScenarioTeamNames] = useState<Record<string, string[]>>({})
  const [allTeams, setAllTeams] = useState<any[]>([])
  const [allSessions, setAllSessions] = useState<SessionInfo[]>([])
  const [selectedGameModes, setSelectedGameModes] = useState<string[]>([])
  const [selectedSessions, setSelectedSessions] = useState<string[]>([])
  const [dateFilter, setDateFilter] = useState<{ type: "before" | "after" | "between" | "all"; date1?: string; date2?: string }>({ type: "all" })

  useEffect(() => {
    loadGameMode()
    loadAllSessions()
  }, [])

  const loadAllSessions = async () => {
    try {
      const sessions = await getAllSessions()
      console.log("Debrief page - Loaded sessions:", sessions.length, sessions.map(s => ({ name: s.session_name, end_time: s.session_end_time, game_mode: s.game_mode })))
      setAllSessions(sessions)
    } catch (error) {
      console.error("Error loading sessions:", error)
    }
  }

  // Filter sessions based on selected filters
  const filteredSessions = allSessions.filter(session => {
    // Filter by game mode
    if (selectedGameModes.length > 0) {
      if (!session.game_mode || !selectedGameModes.includes(session.game_mode)) {
        return false
      }
    }
    
    // Filter by date (use session_end_time if available, otherwise session_started_at)
    if (dateFilter.type !== "all") {
      const dateToCheck = session.session_end_time || session.session_started_at
      if (!dateToCheck) {
        // If no date available and we're filtering by date, exclude it
        return false
      }
      
      const checkDate = new Date(dateToCheck)
      if (dateFilter.type === "before" && dateFilter.date1) {
        const beforeDate = new Date(dateFilter.date1)
        if (checkDate > beforeDate) return false
      } else if (dateFilter.type === "after" && dateFilter.date1) {
        const afterDate = new Date(dateFilter.date1)
        if (checkDate < afterDate) return false
      } else if (dateFilter.type === "between" && dateFilter.date1 && dateFilter.date2) {
        const startDate = new Date(dateFilter.date1)
        const endDate2 = new Date(dateFilter.date2)
        if (checkDate < startDate || checkDate > endDate2) return false
      }
    }
    
    return true
  })

  // Update selected sessions when filters change
  useEffect(() => {
    if (filteredSessions.length > 0) {
      setSelectedSessions(filteredSessions.map(s => s.session_name))
    } else {
      setSelectedSessions([])
    }
  }, [selectedGameModes, dateFilter, allSessions])

  useEffect(() => {
    if (gameMode && sessionName) {
      loadTeamNames()
    }
  }, [gameMode, sessionName])

  const loadTeamNames = async () => {
    try {
      const teams = await getAllTeams(gameMode, undefined, sessionName || undefined)
      setAllTeams(teams)
      
      // Map team numbers to team names for each scenario
      // Team numbers in scenarios are 1-indexed positions in the teams array
      const teamNameMap: Record<string, string[]> = {}
      availableScenarios.forEach((scenario: any) => {
        const teamDist = isLong ? scenario.teamDistribution?.long : scenario.teamDistribution?.short
        if (Array.isArray(teamDist)) {
          const names = teamDist.map((teamNum: number) => {
            // Team numbers are 1-indexed, so subtract 1 for array index
            const teamIndex = teamNum - 1
            const team = teams[teamIndex]
            return team ? team.team_name : `Team ${teamNum}`
          })
          teamNameMap[scenario.id] = names
        }
      })
      setScenarioTeamNames(teamNameMap)
    } catch (error) {
      console.error("Error loading team names:", error)
    }
  }

  const loadGameMode = async () => {
    try {
      const gameState = await getGameState()
      // Keep session context even after ending, so scenario charts
      // can resolve team names for the most recent session.
      const currentSessionName = gameState?.session_name || null
      
      console.log("Debrief loadGameMode - gameState:", gameState, "currentSessionName:", currentSessionName)
      
      if (currentSessionName) {
        setSessionName(currentSessionName)
      }
      
      // Get teams from the current active session only
      const teams = await getAllTeams(undefined, undefined, currentSessionName || undefined)
      console.log("Debrief loadGameMode - Found", teams.length, "teams for session:", currentSessionName)
      teams.forEach((team, idx) => {
        console.log(`Team ${idx + 1}:`, team.team_name, "game_mode:", team.game_mode, "session_name:", team.session_name)
      })
      
      if (teams.length > 0) {
        // Get most common game mode from current session teams
        const gameModeCounts: Record<string, number> = {}
        teams.forEach(team => {
          const mode = team.game_mode || "executive"
          gameModeCounts[mode] = (gameModeCounts[mode] || 0) + 1
        })
        const mostCommonMode = Object.entries(gameModeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "executive"
        console.log("Debrief page - Detected gameMode:", mostCommonMode, "from", teams.length, "teams in session:", currentSessionName, "counts:", gameModeCounts)
        setGameMode(mostCommonMode)
      } else {
        console.log("Debrief page - No teams found for session:", currentSessionName)
        // Fallback: try without session filter
        const allTeams = await getAllTeams()
        if (allTeams.length > 0) {
          const gameModeCounts: Record<string, number> = {}
          allTeams.forEach(team => {
            const mode = team.game_mode || "executive"
            gameModeCounts[mode] = (gameModeCounts[mode] || 0) + 1
          })
          const mostCommonMode = Object.entries(gameModeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "executive"
          console.log("Debrief page - Fallback: Detected gameMode:", mostCommonMode, "from all teams")
          setGameMode(mostCommonMode)
        }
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
      <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <BarChart3 className="h-12 w-12 animate-pulse mx-auto mb-4" style={{ color: '#cbd5e1' }} />
          <p style={{ color: '#64748b', letterSpacing: '-0.02em' }}>Loading debrief data...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="debrief-page" style={{ minHeight: '100vh', backgroundColor: '#f8fafc', padding: '2rem' }}>
      <div className="debrief-container" style={{ maxWidth: '1200px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ marginBottom: '2rem' }}>
          <Button
            variant="outline"
            onClick={() => router.push("/admin")}
            style={{
              marginBottom: '1rem',
              backgroundColor: '#ffffff',
              color: '#374151',
              border: '1px solid #e2e8f0',
              borderRadius: '0.5rem',
              padding: '0.5rem 1rem',
              fontSize: '0.875rem',
              letterSpacing: '-0.02em',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Control Room
          </Button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
            <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#f59e0b', borderRadius: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BarChart3 className="h-6 w-6" style={{ color: '#ffffff' }} />
            </div>
            <div>
              <h1 style={{ fontSize: '2rem', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.02em', margin: 0, marginBottom: '0.25rem' }}>
                Game Debrief
              </h1>
            </div>
          </div>
          <p style={{ fontSize: '1.125rem', color: '#64748b', letterSpacing: '-0.02em' }}>
            Comprehensive analysis of game performance and scenario impacts
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={(value) => { setActiveTab(value); setSelectedView(value as "main" | "scenario") }} className="w-full">
          <TabsList 
            className="debrief-tabs-list bg-transparent border-none p-0 gap-2 mb-6"
            style={{ marginBottom: '1.5rem', backgroundColor: 'transparent', border: 'none', borderRadius: '0', padding: 0, gap: '0.5rem', display: 'flex', justifyContent: 'center' }}
          >
            <TabsTrigger 
              className="debrief-tab-trigger"
              value="main" 
              style={{ 
                letterSpacing: '-0.02em',
                borderRadius: '0.5rem',
                padding: '0.5rem 1rem',
                fontSize: '0.875rem',
                fontWeight: activeTab === 'main' ? '600' : '500',
                backgroundColor: activeTab === 'main' ? '#ffffff' : '#f1f5f9',
                color: activeTab === 'main' ? '#0f172a' : '#64748b',
                border: activeTab === 'main' ? '2px solid #0f172a' : '1px solid #e2e8f0',
                boxShadow: activeTab === 'main' ? '0 1px 3px 0 rgba(0, 0, 0, 0.1)' : 'none',
                transition: 'all 0.2s ease-in-out'
              }}
            >
              Main Analyses
            </TabsTrigger>
            <TabsTrigger 
              className="debrief-tab-trigger"
              value="scenario" 
              style={{ 
                letterSpacing: '-0.02em',
                borderRadius: '0.5rem',
                padding: '0.5rem 1rem',
                fontSize: '0.875rem',
                fontWeight: activeTab === 'scenario' ? '600' : '500',
                backgroundColor: activeTab === 'scenario' ? '#ffffff' : '#f1f5f9',
                color: activeTab === 'scenario' ? '#0f172a' : '#64748b',
                border: activeTab === 'scenario' ? '2px solid #0f172a' : '1px solid #e2e8f0',
                boxShadow: activeTab === 'scenario' ? '0 1px 3px 0 rgba(0, 0, 0, 0.1)' : 'none',
                transition: 'all 0.2s ease-in-out'
              }}
            >
              Scenario-Based Analyses
            </TabsTrigger>
            <TabsTrigger 
              className="debrief-tab-trigger"
              value="further" 
              style={{ 
                letterSpacing: '-0.02em',
                borderRadius: '0.5rem',
                padding: '0.5rem 1rem',
                fontSize: '0.875rem',
                fontWeight: activeTab === 'further' ? '600' : '500',
                backgroundColor: activeTab === 'further' ? '#ffffff' : '#f1f5f9',
                color: activeTab === 'further' ? '#0f172a' : '#64748b',
                border: activeTab === 'further' ? '2px solid #0f172a' : '1px solid #e2e8f0',
                boxShadow: activeTab === 'further' ? '0 1px 3px 0 rgba(0, 0, 0, 0.1)' : 'none',
                transition: 'all 0.2s ease-in-out'
              }}
            >
              Further Analysis
            </TabsTrigger>
          </TabsList>

          <TabsContent value="main">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <MainLeaderboard gameMode={gameMode} sessionName={sessionName} />
              <OrderWinners gameMode={gameMode} sessionName={sessionName} />
              <MostPopularInvestments gameMode={gameMode} sessionName={sessionName} />
            </div>
          </TabsContent>

          <TabsContent value="scenario">
            {!selectedScenario ? (
              /* Scenario Selection Grid - 3 in first row, 2 centered in second row */
              <div className="scenario-selection-grid-wrap" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: '75%', margin: '0 auto' }}>
                {/* First row: 3 cards */}
                <div className="scenario-selection-grid-row1" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
                  {availableScenarios.slice(0, 3).map((scenario: any) => {
                    const teamDist = isLong ? scenario.teamDistribution?.long : scenario.teamDistribution?.short
                    const round = isLong ? (scenario.roundLong || scenario.round) : scenario.round
                    const affectedRounds = isLong ? (scenario.affectedRoundsLong || scenario.affectedRounds) : scenario.affectedRounds
                    const teamNames = scenarioTeamNames[scenario.id] || []
                    const teamsDisplay = teamNames.length > 0 ? teamNames.join(", ") : (Array.isArray(teamDist) ? teamDist.map((n: number) => `Team ${n}`).join(", ") : (teamDist || "All"))
                    
                    return (
                      <Card
                        className="scenario-selection-card"
                        key={scenario.id}
                        style={{
                          backgroundColor: '#ffffff',
                          borderRadius: '0.5rem',
                          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
                          border: '1px solid #e2e8f0',
                          cursor: 'pointer',
                          transition: 'box-shadow 0.2s'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.boxShadow = '0 1px 3px 0 rgba(0, 0, 0, 0.1)'
                        }}
                        onClick={() => {
                          setSelectedScenario(scenario.id)
                          setSelectedView("scenario")
                        }}
                      >
                        <CardHeader style={{ padding: '1.5rem' }}>
                          <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.75rem' }}>
                            {scenario.name}
                          </CardTitle>
                          <div style={{ backgroundColor: '#f1f5f9', borderRadius: '0.375rem', padding: '0.75rem', marginBottom: '0.75rem' }}>
                            <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0 }}>
                              {scenario.headline}
                            </CardDescription>
                          </div>
                          <div style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                            <p>Round {round} • Teams: {teamsDisplay}</p>
                          </div>
                        </CardHeader>
                      </Card>
                    )
                  })}
                </div>
                {/* Second row: 2 cards centered */}
                {availableScenarios.length > 3 && (
                  <div className="scenario-selection-grid-row2" style={{ display: 'flex', justifyContent: 'center', gap: '1rem' }}>
                    {availableScenarios.slice(3, 5).map((scenario: any) => {
                      const teamDist = isLong ? scenario.teamDistribution?.long : scenario.teamDistribution?.short
                      const round = isLong ? (scenario.roundLong || scenario.round) : scenario.round
                      const affectedRounds = isLong ? (scenario.affectedRoundsLong || scenario.affectedRounds) : scenario.affectedRounds
                      const teamNames = scenarioTeamNames[scenario.id] || []
                      const teamsDisplay = teamNames.length > 0 ? teamNames.join(", ") : (Array.isArray(teamDist) ? teamDist.map((n: number) => `Team ${n}`).join(", ") : (teamDist || "All"))
                      
                      return (
                        <Card
                          className="scenario-selection-card"
                          key={scenario.id}
                          style={{
                            backgroundColor: '#ffffff',
                            borderRadius: '0.5rem',
                            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
                            border: '1px solid #e2e8f0',
                            cursor: 'pointer',
                            transition: 'box-shadow 0.2s',
                            width: 'calc(33.333% - 0.5rem)'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.boxShadow = '0 1px 3px 0 rgba(0, 0, 0, 0.1)'
                          }}
                          onClick={() => {
                            setSelectedScenario(scenario.id)
                            setSelectedView("scenario")
                          }}
                        >
                          <CardHeader style={{ padding: '1.5rem' }}>
                            <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.75rem' }}>
                              {scenario.name}
                            </CardTitle>
                            <div style={{ backgroundColor: '#f1f5f9', borderRadius: '0.375rem', padding: '0.75rem', marginBottom: '0.75rem' }}>
                              <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0 }}>
                                {scenario.headline}
                              </CardDescription>
                            </div>
                            <div style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                              <p>Round {round} • Teams: {teamsDisplay}</p>
                            </div>
                          </CardHeader>
                        </Card>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* Scenario Analysis View */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                {/* Sticky Header with Navigation and Metric Selector */}
                <div 
                  className="scenario-sticky-header"
                  style={{ 
                    position: 'sticky',
                    top: 0,
                    zIndex: 100,
                    backgroundColor: '#f8fafc',
                    padding: '1rem 0',
                    marginBottom: '1rem',
                    borderBottom: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <Button
                    className="scenario-back-button"
                    variant="outline"
                    onClick={() => {
                      setSelectedScenario(null)
                    }}
                    style={{
                      backgroundColor: '#ffffff',
                      color: '#374151',
                      border: '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      padding: '0.5rem 1rem',
                      fontSize: '0.875rem',
                      letterSpacing: '-0.02em',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem'
                    }}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Scenarios
                  </Button>
                  
                  {/* Metric Selector */}
                  <div className="scenario-metric-selector" style={{ display: 'flex', gap: '0.5rem' }}>
                    {(['eco', 'env', 'soc'] as const).map((metric) => (
                      <Button
                        className="scenario-metric-button"
                        key={metric}
                        variant={selectedMetric === metric ? "default" : "outline"}
                        onClick={() => setSelectedMetric(metric)}
                        size="sm"
                        style={{
                          backgroundColor: selectedMetric === metric ? (metric === 'eco' ? '#edae49' : metric === 'env' ? '#00798c' : '#d1495b') : '#ffffff',
                          color: selectedMetric === metric ? '#ffffff' : '#374151',
                          border: '1px solid #e2e8f0',
                          borderRadius: '0.5rem',
                          padding: '0.5rem 1rem',
                          fontSize: '0.875rem',
                          letterSpacing: '-0.02em',
                          textTransform: 'capitalize'
                        }}
                      >
                        {metric}
                      </Button>
                    ))}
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
            )}
          </TabsContent>

          <TabsContent value="further">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {/* Filter Section */}
              <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
                <CardHeader style={{ padding: '1rem' }}>
                  <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                    Filter Sessions
                  </CardTitle>
                </CardHeader>
                <CardContent style={{ padding: '0 1rem 1rem 1rem' }}>
                  {/* Game Mode Filter */}
                  <div style={{ marginBottom: '1.5rem' }}>
                    <label style={{ fontSize: '0.875rem', fontWeight: '500', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem', display: 'block' }}>
                      Game Modes
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      {["executive", "educative", "champions-league", "executive-series"].map(mode => (
                        <Button
                          key={mode}
                          variant={selectedGameModes.includes(mode) ? "default" : "outline"}
                          onClick={() => {
                            if (selectedGameModes.includes(mode)) {
                              setSelectedGameModes(selectedGameModes.filter(m => m !== mode))
                            } else {
                              setSelectedGameModes([...selectedGameModes, mode])
                            }
                          }}
                          style={{
                            backgroundColor: selectedGameModes.includes(mode) ? '#0f172a' : '#ffffff',
                            color: selectedGameModes.includes(mode) ? '#ffffff' : '#374151',
                            border: '1px solid #e2e8f0',
                            borderRadius: '0.5rem',
                            padding: '0.375rem 0.75rem',
                            fontSize: '0.875rem',
                            letterSpacing: '-0.02em',
                            textTransform: 'capitalize'
                          }}
                        >
                          {mode.replace('-', ' ')}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {/* Date Filter */}
                  <div>
                    <label style={{ fontSize: '0.875rem', fontWeight: '500', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem', display: 'block' }}>
                      Session End Date
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <Button
                        variant={dateFilter.type === "all" ? "default" : "outline"}
                        onClick={() => setDateFilter({ type: "all" })}
                        style={{
                          backgroundColor: dateFilter.type === "all" ? '#0f172a' : '#ffffff',
                          color: dateFilter.type === "all" ? '#ffffff' : '#374151',
                          border: '1px solid #e2e8f0',
                          borderRadius: '0.5rem',
                          padding: '0.375rem 0.75rem',
                          fontSize: '0.875rem',
                          letterSpacing: '-0.02em'
                        }}
                      >
                        All Dates
                      </Button>
                      <Button
                        variant={dateFilter.type === "before" ? "default" : "outline"}
                        onClick={() => setDateFilter({ type: "before", date1: dateFilter.date1 || new Date().toISOString().split('T')[0] })}
                        style={{
                          backgroundColor: dateFilter.type === "before" ? '#0f172a' : '#ffffff',
                          color: dateFilter.type === "before" ? '#ffffff' : '#374151',
                          border: '1px solid #e2e8f0',
                          borderRadius: '0.5rem',
                          padding: '0.375rem 0.75rem',
                          fontSize: '0.875rem',
                          letterSpacing: '-0.02em'
                        }}
                      >
                        Before
                      </Button>
                      <Button
                        variant={dateFilter.type === "after" ? "default" : "outline"}
                        onClick={() => setDateFilter({ type: "after", date1: dateFilter.date1 || new Date().toISOString().split('T')[0] })}
                        style={{
                          backgroundColor: dateFilter.type === "after" ? '#0f172a' : '#ffffff',
                          color: dateFilter.type === "after" ? '#ffffff' : '#374151',
                          border: '1px solid #e2e8f0',
                          borderRadius: '0.5rem',
                          padding: '0.375rem 0.75rem',
                          fontSize: '0.875rem',
                          letterSpacing: '-0.02em'
                        }}
                      >
                        After
                      </Button>
                      <Button
                        variant={dateFilter.type === "between" ? "default" : "outline"}
                        onClick={() => setDateFilter({ type: "between", date1: dateFilter.date1 || new Date().toISOString().split('T')[0], date2: dateFilter.date2 || new Date().toISOString().split('T')[0] })}
                        style={{
                          backgroundColor: dateFilter.type === "between" ? '#0f172a' : '#ffffff',
                          color: dateFilter.type === "between" ? '#ffffff' : '#374151',
                          border: '1px solid #e2e8f0',
                          borderRadius: '0.5rem',
                          padding: '0.375rem 0.75rem',
                          fontSize: '0.875rem',
                          letterSpacing: '-0.02em'
                        }}
                      >
                        Between
                      </Button>
                    </div>
                    {dateFilter.type !== "all" && (
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="date"
                          value={dateFilter.date1 || ''}
                          onChange={(e) => setDateFilter({ ...dateFilter, date1: e.target.value })}
                          style={{
                            padding: '0.375rem 0.75rem',
                            border: '1px solid #e2e8f0',
                            borderRadius: '0.5rem',
                            fontSize: '0.875rem',
                            letterSpacing: '-0.02em'
                          }}
                        />
                        {dateFilter.type === "between" && (
                          <>
                            <span style={{ color: '#64748b', fontSize: '0.875rem' }}>and</span>
                            <input
                              type="date"
                              value={dateFilter.date2 || ''}
                              onChange={(e) => setDateFilter({ ...dateFilter, date2: e.target.value })}
                              style={{
                                padding: '0.375rem 0.75rem',
                                border: '1px solid #e2e8f0',
                                borderRadius: '0.5rem',
                                fontSize: '0.875rem',
                                letterSpacing: '-0.02em'
                              }}
                            />
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Selected Sessions Count */}
                  <div style={{ marginTop: '1rem', padding: '0.75rem', backgroundColor: '#f1f5f9', borderRadius: '0.375rem' }}>
                    <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0, marginBottom: '0.5rem' }}>
                      <strong>Total sessions available:</strong> {allSessions.length}
                    </p>
                    <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0 }}>
                      <strong>{filteredSessions.length}</strong> session{filteredSessions.length !== 1 ? 's' : ''} selected
                      {filteredSessions.length > 0 && filteredSessions.length <= 10 && (
                        <span style={{ marginLeft: '0.5rem', color: '#0f172a' }}>
                          ({filteredSessions.map(s => s.session_name).join(', ')})
                        </span>
                      )}
                      {filteredSessions.length > 10 && (
                        <span style={{ marginLeft: '0.5rem', color: '#0f172a' }}>
                          (showing first 10: {filteredSessions.slice(0, 10).map(s => s.session_name).join(', ')}...)
                        </span>
                      )}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Cumulative Analysis */}
              {selectedSessions.length > 0 ? (
                <CumulativeScenarioAnalysis
                  selectedGameModes={selectedGameModes}
                  selectedSessions={selectedSessions}
                  dateFilter={dateFilter}
                />
              ) : (
                <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
                  <CardContent style={{ padding: '2rem', textAlign: 'center' }}>
                    <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                      Please select filters to view cumulative scenario analysis
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
      <style jsx global>{`
        @media (max-width: 768px) {
          .debrief-page {
            padding: 0.75rem !important;
          }

          .debrief-container {
            max-width: 100% !important;
          }

          .debrief-page h1 {
            font-size: 2rem !important;
            line-height: 1.1 !important;
            overflow-wrap: anywhere !important;
          }

          .debrief-page p {
            overflow-wrap: anywhere !important;
          }

          .debrief-tabs-list {
            width: 100% !important;
            display: grid !important;
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 0.375rem !important;
            justify-content: stretch !important;
          }

          .debrief-tab-trigger {
            min-width: 0 !important;
            width: 100% !important;
            padding: 0.5rem 0.375rem !important;
            font-size: 0.8rem !important;
            line-height: 1.15 !important;
            white-space: normal !important;
            word-break: normal !important;
            overflow-wrap: anywhere !important;
            text-align: center !important;
          }

          .scenario-selection-grid-wrap {
            max-width: 100% !important;
          }

          .scenario-selection-grid-row1,
          .scenario-selection-grid-row2 {
            display: grid !important;
            grid-template-columns: 1fr !important;
            gap: 0.75rem !important;
            width: 100% !important;
            justify-content: stretch !important;
          }

          .scenario-selection-card {
            width: 100% !important;
            max-width: 100% !important;
          }

          .scenario-sticky-header {
            position: static !important;
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 0.625rem !important;
            padding: 0.5rem 0 !important;
            margin-bottom: 0.5rem !important;
          }

          .scenario-back-button {
            width: 100% !important;
            justify-content: center !important;
          }

          .scenario-metric-selector {
            width: 100% !important;
            display: grid !important;
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 0.375rem !important;
          }

          .scenario-metric-button {
            width: 100% !important;
            min-width: 0 !important;
            padding: 0.45rem 0.25rem !important;
            font-size: 0.75rem !important;
          }

          .scenario-analysis-root {
            max-width: 100% !important;
            margin: 0 !important;
          }

          .cumulative-scenario-grid-wrap {
            max-width: 100% !important;
          }

          .cumulative-scenario-grid-row1,
          .cumulative-scenario-grid-row2 {
            display: grid !important;
            grid-template-columns: 1fr !important;
            gap: 0.75rem !important;
            width: 100% !important;
            justify-content: stretch !important;
          }

          .cumulative-analysis-header {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 0.625rem !important;
          }

          .cumulative-analysis-metric-selector {
            width: 100% !important;
            display: grid !important;
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 0.375rem !important;
          }
        }

        @media (max-width: 480px) {
          .debrief-page {
            padding: 0.5rem !important;
          }

          .debrief-page h1 {
            font-size: 1.85rem !important;
            margin-bottom: 0.125rem !important;
          }

          .debrief-page p {
            font-size: 0.95rem !important;
            line-height: 1.25 !important;
          }

          .debrief-tab-trigger {
            padding: 0.425rem 0.2rem !important;
            font-size: 0.73rem !important;
            line-height: 1.08 !important;
            border-radius: 0.4rem !important;
          }

          .scenario-selection-card {
            border-radius: 0.45rem !important;
          }

          .scenario-selection-card [class*="CardHeader"] {
            padding: 0.85rem !important;
          }

          .scenario-selection-card [class*="CardTitle"] {
            font-size: 1rem !important;
            line-height: 1.2 !important;
          }

          .scenario-selection-card [class*="CardDescription"] {
            font-size: 0.78rem !important;
            line-height: 1.3 !important;
          }

          .scenario-back-button,
          .scenario-metric-button {
            min-height: 2.1rem !important;
            font-size: 0.72rem !important;
            padding: 0.4rem 0.2rem !important;
          }

          .scenario-analysis-root [class*="CardContent"] {
            padding: 0.85rem !important;
          }

          .cumulative-analysis-header button {
            font-size: 0.75rem !important;
          }
        }
      `}</style>
    </div>
  )
}
