"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import scenariosData from "@/data/scenarios.json"
import { 
  getTeamsByNumbers, 
  getAveragedTeamsByNumbers,
  getAveragedTeamGroup,
  getBadgePathTeams, 
  getGreenwashingTeams,
  getNonBadgePathTeams,
  getBadgePathTeamsByGroup,
  getBadgePathPenalizedTeams,
  TeamRoundData
} from "@/lib/debrief-operations"
import { getAllTeams } from "@/lib/team-operations"
import { getScenarioTeamDistribution, getScenarioRound, getScenarioAffectedRounds, isLargeCohortGame } from "@/lib/game-mode-utils"
import { isLongGame } from "@/lib/game-mode-utils"
import BarChartComponent from "./BarChartComponent"
import LineChartComponent from "./LineChartComponent"

type Metric = "eco" | "env" | "soc"

export default function ScenarioAnalysis({
  scenarioId,
  gameMode,
  metric,
  onMetricChange,
  gameLength,
  sessionName,
}: {
  scenarioId: string
  gameMode: string
  metric: Metric
  onMetricChange: (metric: Metric) => void
  gameLength: number
  sessionName?: string | null
}) {
  const [scenario, setScenario] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [charts, setCharts] = useState<Array<{ 
    type: "bar" | "line"; 
    title: string; 
    data: any[]; 
    teamGroups?: { 
      control?: string[]; 
      affected?: string[]; 
      other?: string[] 
    } 
  }>>([])
  const [teamNames, setTeamNames] = useState<string[]>([])
  const [allTeamsMap, setAllTeamsMap] = useState<Map<number, string>>(new Map())

  useEffect(() => {
    loadScenario()
    loadAllTeams()
  }, [scenarioId, gameMode, metric])

  // Load all teams and create mapping from team number to team name
  const loadAllTeams = async () => {
    try {
      const allTeams = await getAllTeams(gameMode, undefined, sessionName || undefined)
      const sortedTeams = allTeams.sort((a, b) => 
        new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
      )
      const teamMap = new Map<number, string>()
      sortedTeams.forEach((team, index) => {
        // Only set team name if it exists and is not empty
        if (team.team_name && team.team_name.trim() && team.team_name.trim().length > 0) {
          teamMap.set(index + 1, team.team_name.trim()) // Team numbers are 1-indexed
        }
      })
      setAllTeamsMap(teamMap)
    } catch (error) {
      console.error("Error loading all teams:", error)
    }
  }

  // Load team names for display
  useEffect(() => {
    const loadTeamNames = async () => {
      if (scenario) {
        const isLong = isLongGame(gameMode)
        const teamDist = getScenarioTeamDistribution(scenario, gameMode)
        if (Array.isArray(teamDist) && teamDist.length > 0) {
          try {
            const teamsData = await getTeamsByNumbers(gameMode, teamDist, sessionName || undefined)
            const names = teamsData.map(t => t.team_name)
            setTeamNames(names)
          } catch (error) {
            console.error("Error loading team names:", error)
            setTeamNames([])
          }
        } else {
          setTeamNames([])
        }
      }
    }
    loadTeamNames()
  }, [scenario, gameMode, allTeamsMap])

  const loadScenario = async () => {
    try {
      setLoading(true)
      const scenarioData = (scenariosData as any[]).find(s => s.id === scenarioId)
      if (!scenarioData) return

      setScenario(scenarioData)
      await loadChartData(scenarioData)
    } catch (error) {
      console.error("Error loading scenario:", error)
    } finally {
      setLoading(false)
    }
  }

  const getMetricValue = (stats: any[], round: number): number => {
    const roundStat = stats.find(s => s.round === round)
    if (!roundStat) return 0
    return metric === "eco" ? roundStat.eco_points : metric === "env" ? roundStat.env_points : roundStat.soc_points
  }

  const getAverageMetricValue = (stats: any[], rounds: number[]): number => {
    const values = rounds.map(r => getMetricValue(stats, r)).filter(v => v > 0)
    return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0
  }

  const loadChartData = async (scenarioData: any) => {
    console.log("ScenarioAnalysis - loadChartData called for scenario:", scenarioData.id, "gameMode:", gameMode, "sessionName:", sessionName)
    // Load teams directly to get fresh data (don't rely on state)
    let currentTeamsMap = allTeamsMap
    if (currentTeamsMap.size === 0) {
      // Load teams and create map directly
      const allTeams = await getAllTeams(gameMode, undefined, sessionName || undefined)
      console.log("ScenarioAnalysis - Loaded teams:", allTeams.length)
      const sortedTeams = allTeams.sort((a, b) => 
        new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
      )
      const teamMap = new Map<number, string>()
      sortedTeams.forEach((team, index) => {
        if (team.team_name && team.team_name.trim() && team.team_name.trim().length > 0) {
          teamMap.set(index + 1, team.team_name.trim())
        }
      })
      currentTeamsMap = teamMap
      setAllTeamsMap(teamMap) // Update state for future use
      console.log("ScenarioAnalysis - Created team map with", teamMap.size, "entries")
    }
    
    const isLong = isLongGame(gameMode)
    const teamDist = getScenarioTeamDistribution(scenarioData, gameMode)
    const round = getScenarioRound(scenarioData, gameMode)
    const affectedRounds = getScenarioAffectedRounds(scenarioData, gameMode)
    const newCharts: Array<{ 
      type: "bar" | "line"; 
      title: string; 
      data: any[]; 
      teamGroups?: { 
        control?: string[]; 
        affected?: string[]; 
        other?: string[] 
      } 
    }> = []

    // Normalize gameMode to handle variations
    const normalizedGameMode = gameMode?.toLowerCase().trim() || ""
    const isUniverseGame = isLargeCohortGame(normalizedGameMode) || 
                          normalizedGameMode === "champions-league" || 
                          normalizedGameMode === "executive-series" ||
                          normalizedGameMode.includes("champions") ||
                          normalizedGameMode.includes("executive-series")
    
    // Debug: Log game mode and universe game status
    console.log("ScenarioAnalysis - gameMode:", gameMode, "normalized:", normalizedGameMode, "isUniverseGame:", isUniverseGame)
    
    try {
      if (scenarioData.id === "1a") {
        // Scenario 1a: Coercive Pressure
        const affectedTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 6]
        
        // Within team: Rounds 1-2 VS 3-5 (short) or 3-5 (long)
        const beforeRounds = isLong ? [1, 2] : [1, 2]
        const afterRounds = isLong ? [3, 4, 5] : [3, 4, 5]
        
        // Use averaging for universe-based games
        let affectedTeamsData: TeamRoundData[]
        let controlTeamsData: TeamRoundData[]
        
        if (isUniverseGame) {
          // For universe games, average teams by group
          console.log("Universe game detected - using averaging for scenario 1a")
          const controlGroup = await getAveragedTeamGroup(gameMode, controlTeams, "Control Teams", sessionName || undefined)
          const coerciveGroup = await getAveragedTeamGroup(gameMode, affectedTeams, "Coercive Teams", sessionName || undefined)
          console.log("Control group result:", controlGroup ? "Found" : "Not found")
          console.log("Coercive group result:", coerciveGroup ? "Found" : "Not found")
          controlTeamsData = controlGroup ? [controlGroup] : []
          affectedTeamsData = coerciveGroup ? [coerciveGroup] : []
          
          // If averaging returned no data, still create empty data structures with correct names
          if (!controlGroup) {
            controlTeamsData = [{
              team_id: "averaged-control",
              team_name: "Control Teams",
              universe: null,
              stats: []
            }]
          }
          if (!coerciveGroup) {
            affectedTeamsData = [{
              team_id: "averaged-coercive",
              team_name: "Coercive Teams",
              universe: null,
              stats: []
            }]
          }
        } else {
          console.log("Non-universe game - using individual teams")
          affectedTeamsData = await getTeamsByNumbers(gameMode, affectedTeams, undefined, sessionName || undefined)
          controlTeamsData = await getTeamsByNumbers(gameMode, controlTeams, undefined, sessionName || undefined)
        }

        // Between teams: Control vs Coercive - Only one graph, no Within Team chart
        const maxRound = isLong ? 5 : gameLength
        const lineData: any[] = []
        
        // For universe games, use group names; otherwise use individual team names
        const controlTeamLabels = isUniverseGame
          ? ["Control Teams"]
          : controlTeams.map((num, idx) => {
              const teamData = controlTeamsData[idx]
              const teamName = teamData?.team_name || 
                              currentTeamsMap.get(num) || 
                              (teamData && typeof teamData === 'object' && 'team_name' in teamData ? (teamData as any).team_name : null)
              
              if (teamName && typeof teamName === 'string' && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        
        const coerciveTeamLabels = isUniverseGame
          ? ["Coercive Teams"]
          : affectedTeams.map((num, idx) => {
              const teamName = affectedTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && typeof teamName === 'string' && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        
        for (let r = 1; r <= maxRound; r++) {
          const roundData: any = { round: r }
          
          if (isUniverseGame) {
            // For universe games, use averaged group data
            const controlData = controlTeamsData[0]
            const coerciveData = affectedTeamsData[0]
            const controlValue = controlData ? getMetricValue(controlData.stats, r) : 0
            const coerciveValue = coerciveData ? getMetricValue(coerciveData.stats, r) : 0
            roundData["Control Teams"] = controlValue
            roundData["Coercive Teams"] = coerciveValue
            if (r === 1) {
              console.log(`Round ${r} - Control data:`, controlData ? `Found, stats count: ${controlData.stats.length}` : "Not found")
              console.log(`Round ${r} - Coercive data:`, coerciveData ? `Found, stats count: ${coerciveData.stats.length}` : "Not found")
              if (controlData && controlData.stats.length > 0) {
                console.log(`Round ${r} - Control stats:`, controlData.stats)
              }
              if (coerciveData && coerciveData.stats.length > 0) {
                console.log(`Round ${r} - Coercive stats:`, coerciveData.stats)
              }
            }
            console.log(`Round ${r} - Control Teams: ${controlValue}, Coercive Teams: ${coerciveValue}`)
          } else {
            // Original logic for non-universe games
            controlTeamLabels.forEach((teamLabel, idx) => {
              const teamNum = controlTeams[idx]
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            coerciveTeamLabels.forEach((teamLabel, idx) => {
              const teamNum = affectedTeams[idx]
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? affectedTeamsData.find(t => t.team_name === teamName)
                : affectedTeamsData[idx]
              roundData[`${teamLabel} (Coercive)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
          }
          
          lineData.push(roundData)
        }
        if (lineData.length > 0) {
          // Get team names for groups - match the keys used in lineData
          const controlKeys: string[] = []
          const coerciveKeys: string[] = []
          
          if (lineData.length > 0) {
            Object.keys(lineData[0]).forEach(key => {
              if (key !== 'round') {
                if (isUniverseGame) {
                  if (key === "Control Teams") {
                    controlKeys.push(key)
                  } else if (key === "Coercive Teams") {
                    coerciveKeys.push(key)
                  }
                } else {
                  if (key.includes('(Control)')) {
                    controlKeys.push(key)
                  } else if (key.includes('(Coercive)')) {
                    coerciveKeys.push(key)
                  }
                }
              }
            })
          }
          
          newCharts.push({ 
            type: "line", 
            title: "Coercive Pressured vs Control", 
            data: lineData,
            teamGroups: {
              control: controlKeys,
              affected: coerciveKeys
            }
          })
        }

      } else if (scenarioData.id === "1b") {
        // Scenario 1b: Mimetic Pressure
        const mimeticTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 6]
        const coerciveTeams = [2, 7]
        
        // Use averaging for universe-based games
        let mimeticTeamsData: TeamRoundData[]
        let controlTeamsData: TeamRoundData[]
        let coerciveTeamsData: TeamRoundData[]
        
        if (isUniverseGame) {
          const controlGroup = await getAveragedTeamGroup(gameMode, controlTeams, "Control Teams", sessionName || undefined)
          const mimeticGroup = await getAveragedTeamGroup(gameMode, mimeticTeams, "Mimetic Teams", sessionName || undefined)
          const coerciveGroup = await getAveragedTeamGroup(gameMode, coerciveTeams, "Coercive Teams", sessionName || undefined)
          controlTeamsData = controlGroup ? [controlGroup] : []
          mimeticTeamsData = mimeticGroup ? [mimeticGroup] : []
          coerciveTeamsData = coerciveGroup ? [coerciveGroup] : []
        } else {
          mimeticTeamsData = await getTeamsByNumbers(gameMode, mimeticTeams, sessionName || undefined)
          controlTeamsData = await getTeamsByNumbers(gameMode, controlTeams, sessionName || undefined)
          coerciveTeamsData = await getTeamsByNumbers(gameMode, coerciveTeams, sessionName || undefined)
        }

        // Graph 1: Control vs Mimetic
        const maxRound = isLong ? 5 : gameLength
        const lineData1: any[] = []
        
        const controlTeamLabels1 = isUniverseGame
          ? ["Control Teams"]
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const mimeticTeamLabels1 = isUniverseGame
          ? ["Mimetic Teams"]
          : mimeticTeams.map((num, idx) => {
              const teamName = mimeticTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        
        for (let r = 1; r <= maxRound; r++) {
          const roundData: any = { round: r }
          if (isUniverseGame) {
            const controlValue = controlTeamsData[0] ? getMetricValue(controlTeamsData[0].stats, r) : 0
            const mimeticValue = mimeticTeamsData[0] ? getMetricValue(mimeticTeamsData[0].stats, r) : 0
            roundData["Control Teams"] = controlValue
            roundData["Mimetic Teams"] = mimeticValue
          } else {
            controlTeamLabels1.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            mimeticTeamLabels1.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? mimeticTeamsData.find(t => t.team_name === teamName)
                : mimeticTeamsData[idx]
              roundData[`${teamLabel} (Mimetic)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
          }
          lineData1.push(roundData)
        }
        if (lineData1.length > 0) {
          const controlKeys1: string[] = []
          const mimeticKeys1: string[] = []
          
          if (lineData1.length > 0) {
            Object.keys(lineData1[0]).forEach(key => {
              if (key !== 'round') {
                if (isUniverseGame) {
                  if (key === "Control Teams") controlKeys1.push(key)
                  else if (key === "Mimetic Teams") mimeticKeys1.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys1.push(key)
                  else if (key.includes('(Mimetic)')) mimeticKeys1.push(key)
                }
              }
            })
          }
          
          newCharts.push({ 
            type: "line", 
            title: "Mimetic Pressured vs Control", 
            data: lineData1,
            teamGroups: {
              control: controlKeys1,
              affected: mimeticKeys1
            }
          })
        }

        // Graph 2: Control vs Coercive vs Mimetic
        const lineData2: any[] = []
        
        const controlTeamLabels2 = isUniverseGame
          ? ["Control Teams"]
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const coerciveTeamLabels = isUniverseGame
          ? ["Coercive Teams"]
          : coerciveTeams.map((num, idx) => {
              const teamName = coerciveTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const mimeticTeamLabels2 = isUniverseGame
          ? ["Mimetic Teams"]
          : mimeticTeams.map((num, idx) => {
              const teamName = mimeticTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        
        for (let r = 1; r <= maxRound; r++) {
          const roundData: any = { round: r }
          if (isUniverseGame) {
            const controlValue = controlTeamsData[0] ? getMetricValue(controlTeamsData[0].stats, r) : 0
            const coerciveValue = coerciveTeamsData[0] ? getMetricValue(coerciveTeamsData[0].stats, r) : 0
            const mimeticValue = mimeticTeamsData[0] ? getMetricValue(mimeticTeamsData[0].stats, r) : 0
            roundData["Control Teams"] = controlValue
            roundData["Coercive Teams"] = coerciveValue
            roundData["Mimetic Teams"] = mimeticValue
          } else {
            controlTeamLabels2.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            coerciveTeamLabels.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? coerciveTeamsData.find(t => t.team_name === teamName)
                : coerciveTeamsData[idx]
              roundData[`${teamLabel} (Coercive)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            mimeticTeamLabels2.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? mimeticTeamsData.find(t => t.team_name === teamName)
                : mimeticTeamsData[idx]
              roundData[`${teamLabel} (Mimetic)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
          }
          lineData2.push(roundData)
        }
        if (lineData2.length > 0) {
          const controlKeys2: string[] = []
          const coerciveKeys: string[] = []
          const mimeticKeys: string[] = []
          
          if (lineData2.length > 0) {
            Object.keys(lineData2[0]).forEach(key => {
              if (key !== 'round') {
                if (isUniverseGame) {
                  if (key === "Control Teams") controlKeys2.push(key)
                  else if (key === "Coercive Teams") coerciveKeys.push(key)
                  else if (key === "Mimetic Teams") mimeticKeys.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys2.push(key)
                  else if (key.includes('(Coercive)')) coerciveKeys.push(key)
                  else if (key.includes('(Mimetic)')) mimeticKeys.push(key)
                }
              }
            })
          }
          
          newCharts.push({ 
            type: "line", 
            title: "Coercive vs Mimetic vs Control", 
            data: lineData2,
            teamGroups: {
              control: controlKeys2,
              other: coerciveKeys,
              affected: mimeticKeys
            }
          })
        }

      } else if (scenarioData.id === "2a") {
        // Scenario 2a: Public Goods
        const publicGoodsTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 6]
        
        // Use averaging for universe-based games
        let publicGoodsTeamsData: TeamRoundData[]
        let controlTeamsData: TeamRoundData[]
        
        if (isUniverseGame) {
          const controlGroup = await getAveragedTeamGroup(gameMode, controlTeams, "Control Teams", sessionName || undefined)
          const publicGoodsGroup = await getAveragedTeamGroup(gameMode, publicGoodsTeams, "Public Goods Teams", sessionName || undefined)
          controlTeamsData = controlGroup ? [controlGroup] : []
          publicGoodsTeamsData = publicGoodsGroup ? [publicGoodsGroup] : []
        } else {
          publicGoodsTeamsData = await getTeamsByNumbers(gameMode, publicGoodsTeams, sessionName || undefined)
          controlTeamsData = await getTeamsByNumbers(gameMode, controlTeams, sessionName || undefined)
        }

        // Between teams: Public Goods vs Control - Full game
        const lineData: any[] = []
        
        const controlTeamLabels3 = isUniverseGame
          ? ["Control Teams"]
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const publicGoodsTeamLabels3 = isUniverseGame
          ? ["Public Goods Teams"]
          : publicGoodsTeams.map((num, idx) => {
              const teamName = publicGoodsTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          if (isUniverseGame) {
            const controlValue = controlTeamsData[0] ? getMetricValue(controlTeamsData[0].stats, r) : 0
            const publicGoodsValue = publicGoodsTeamsData[0] ? getMetricValue(publicGoodsTeamsData[0].stats, r) : 0
            roundData["Control Teams"] = controlValue
            roundData["Public Goods Teams"] = publicGoodsValue
          } else {
            controlTeamLabels3.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            publicGoodsTeamLabels3.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? publicGoodsTeamsData.find(t => t.team_name === teamName)
                : publicGoodsTeamsData[idx]
              roundData[`${teamLabel} (Public Goods)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
          }
          lineData.push(roundData)
        }
        if (lineData.length > 0) {
          const controlKeys3: string[] = []
          const publicGoodsKeys3: string[] = []
          
          if (lineData.length > 0) {
            Object.keys(lineData[0]).forEach(key => {
              if (key !== 'round') {
                if (isUniverseGame) {
                  if (key === "Control Teams") controlKeys3.push(key)
                  else if (key === "Public Goods Teams") publicGoodsKeys3.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys3.push(key)
                  else if (key.includes('(Public Goods)')) publicGoodsKeys3.push(key)
                }
              }
            })
          }
          
          newCharts.push({ 
            type: "line", 
            title: "Public Goods vs Control", 
            data: lineData,
            teamGroups: {
              control: controlKeys3,
              affected: publicGoodsKeys3
            }
          })
        }

      } else if (scenarioData.id === "2b") {
        // Scenario 2b: Reward Pooling
        const rewardPoolingTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 6]
        const publicGoodsTeams = [4, 9]
        const coerciveTeams = [2, 7]
        const mimeticTeams = [3, 8]
        
        // Use averaging for universe-based games
        let rewardPoolingTeamsData: TeamRoundData[]
        let controlTeamsData: TeamRoundData[]
        let publicGoodsTeamsData: TeamRoundData[]
        let coerciveTeamsData: TeamRoundData[]
        let mimeticTeamsData: TeamRoundData[]
        
        if (isUniverseGame) {
          const controlGroup = await getAveragedTeamGroup(gameMode, controlTeams, "Control Teams", sessionName || undefined)
          const rewardPoolingGroup = await getAveragedTeamGroup(gameMode, rewardPoolingTeams, "Reward Pooling Teams", sessionName || undefined)
          const publicGoodsGroup = await getAveragedTeamGroup(gameMode, publicGoodsTeams, "Public Goods Teams", sessionName || undefined)
          const coerciveGroup = await getAveragedTeamGroup(gameMode, coerciveTeams, "Coercive Teams", sessionName || undefined)
          const mimeticGroup = await getAveragedTeamGroup(gameMode, mimeticTeams, "Mimetic Teams", sessionName || undefined)
          controlTeamsData = controlGroup ? [controlGroup] : []
          rewardPoolingTeamsData = rewardPoolingGroup ? [rewardPoolingGroup] : []
          publicGoodsTeamsData = publicGoodsGroup ? [publicGoodsGroup] : []
          coerciveTeamsData = coerciveGroup ? [coerciveGroup] : []
          mimeticTeamsData = mimeticGroup ? [mimeticGroup] : []
        } else {
          rewardPoolingTeamsData = await getTeamsByNumbers(gameMode, rewardPoolingTeams, sessionName || undefined)
          controlTeamsData = await getTeamsByNumbers(gameMode, controlTeams, sessionName || undefined)
          publicGoodsTeamsData = await getTeamsByNumbers(gameMode, publicGoodsTeams, sessionName || undefined)
          coerciveTeamsData = await getTeamsByNumbers(gameMode, coerciveTeams, sessionName || undefined)
          mimeticTeamsData = await getTeamsByNumbers(gameMode, mimeticTeams, sessionName || undefined)
        }

        // Graph 1: Control vs Reward Pooling
        const lineData1: any[] = []
        
        const controlTeamLabels4 = isUniverseGame
          ? ["Control Teams"]
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const rewardPoolingTeamLabels1 = isUniverseGame
          ? ["Reward Pooling Teams"]
          : rewardPoolingTeams.map((num, idx) => {
              const teamName = rewardPoolingTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          if (isUniverseGame) {
            const controlValue = controlTeamsData[0] ? getMetricValue(controlTeamsData[0].stats, r) : 0
            const rewardPoolingValue = rewardPoolingTeamsData[0] ? getMetricValue(rewardPoolingTeamsData[0].stats, r) : 0
            roundData["Control Teams"] = controlValue
            roundData["Reward Pooling Teams"] = rewardPoolingValue
          } else {
            controlTeamLabels4.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            rewardPoolingTeamLabels1.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? rewardPoolingTeamsData.find(t => t.team_name === teamName)
                : rewardPoolingTeamsData[idx]
              roundData[`${teamLabel} (Reward Pooling)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
          }
          lineData1.push(roundData)
        }
        if (lineData1.length > 0) {
          const controlKeys4: string[] = []
          const rewardPoolingKeys1: string[] = []
          
          if (lineData1.length > 0) {
            Object.keys(lineData1[0]).forEach(key => {
              if (key !== 'round') {
                if (isUniverseGame) {
                  if (key === "Control Teams") controlKeys4.push(key)
                  else if (key === "Reward Pooling Teams") rewardPoolingKeys1.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys4.push(key)
                  else if (key.includes('(Reward Pooling)')) rewardPoolingKeys1.push(key)
                }
              }
            })
          }
          
          newCharts.push({ 
            type: "line", 
            title: "Reward Pooling vs Control", 
            data: lineData1,
            teamGroups: {
              control: controlKeys4,
              affected: rewardPoolingKeys1
            }
          })
        }

        // Graph 2: Control vs Reward Pooling vs Public Goods
        const lineData2: any[] = []
        
        const controlTeamLabels5 = isUniverseGame
          ? ["Control Teams"]
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const publicGoodsTeamLabels = isUniverseGame
          ? ["Public Goods Teams"]
          : publicGoodsTeams.map((num, idx) => {
              const teamName = publicGoodsTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const rewardPoolingTeamLabels2 = isUniverseGame
          ? ["Reward Pooling Teams"]
          : rewardPoolingTeams.map((num, idx) => {
              const teamName = rewardPoolingTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          if (isUniverseGame) {
            const controlValue = controlTeamsData[0] ? getMetricValue(controlTeamsData[0].stats, r) : 0
            const publicGoodsValue = publicGoodsTeamsData[0] ? getMetricValue(publicGoodsTeamsData[0].stats, r) : 0
            const rewardPoolingValue = rewardPoolingTeamsData[0] ? getMetricValue(rewardPoolingTeamsData[0].stats, r) : 0
            roundData["Control Teams"] = controlValue
            roundData["Public Goods Teams"] = publicGoodsValue
            roundData["Reward Pooling Teams"] = rewardPoolingValue
          } else {
            controlTeamLabels5.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            publicGoodsTeamLabels.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? publicGoodsTeamsData.find(t => t.team_name === teamName)
                : publicGoodsTeamsData[idx]
              roundData[`${teamLabel} (Public Goods)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            rewardPoolingTeamLabels2.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? rewardPoolingTeamsData.find(t => t.team_name === teamName)
                : rewardPoolingTeamsData[idx]
              roundData[`${teamLabel} (Reward Pooling)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
          }
          lineData2.push(roundData)
        }
        if (lineData2.length > 0) {
          const controlKeys5: string[] = []
          const publicGoodsKeys: string[] = []
          const rewardPoolingKeys2: string[] = []
          
          if (lineData2.length > 0) {
            Object.keys(lineData2[0]).forEach(key => {
              if (key !== 'round') {
                if (isUniverseGame) {
                  if (key === "Control Teams") controlKeys5.push(key)
                  else if (key === "Public Goods Teams") publicGoodsKeys.push(key)
                  else if (key === "Reward Pooling Teams") rewardPoolingKeys2.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys5.push(key)
                  else if (key.includes('(Public Goods)')) publicGoodsKeys.push(key)
                  else if (key.includes('(Reward Pooling)')) rewardPoolingKeys2.push(key)
                }
              }
            })
          }
          
          newCharts.push({ 
            type: "line", 
            title: "Reward Pooling vs Public Goods vs Control", 
            data: lineData2,
            teamGroups: {
              control: controlKeys5,
              other: publicGoodsKeys,
              affected: rewardPoolingKeys2
            }
          })
        }

        // Graph 3: All 5 groups - Control, Coercive, Mimetic, Public Goods, Reward Pooling
        const lineData3: any[] = []
        
        const controlTeamLabels6 = isUniverseGame
          ? ["Control Teams"]
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const coerciveTeamLabels = isUniverseGame
          ? ["Coercive Teams"]
          : coerciveTeams.map((num, idx) => {
              const teamName = coerciveTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const mimeticTeamLabels = isUniverseGame
          ? ["Mimetic Teams"]
          : mimeticTeams.map((num, idx) => {
              const teamName = mimeticTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const publicGoodsTeamLabels2 = isUniverseGame
          ? ["Public Goods Teams"]
          : publicGoodsTeams.map((num, idx) => {
              const teamName = publicGoodsTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const rewardPoolingTeamLabels3 = isUniverseGame
          ? ["Reward Pooling Teams"]
          : rewardPoolingTeams.map((num, idx) => {
              const teamName = rewardPoolingTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          if (isUniverseGame) {
            const controlValue = controlTeamsData[0] ? getMetricValue(controlTeamsData[0].stats, r) : 0
            const coerciveValue = coerciveTeamsData[0] ? getMetricValue(coerciveTeamsData[0].stats, r) : 0
            const mimeticValue = mimeticTeamsData[0] ? getMetricValue(mimeticTeamsData[0].stats, r) : 0
            const publicGoodsValue = publicGoodsTeamsData[0] ? getMetricValue(publicGoodsTeamsData[0].stats, r) : 0
            const rewardPoolingValue = rewardPoolingTeamsData[0] ? getMetricValue(rewardPoolingTeamsData[0].stats, r) : 0
            roundData["Control Teams"] = controlValue
            roundData["Coercive Teams"] = coerciveValue
            roundData["Mimetic Teams"] = mimeticValue
            roundData["Public Goods Teams"] = publicGoodsValue
            roundData["Reward Pooling Teams"] = rewardPoolingValue
          } else {
            controlTeamLabels6.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            coerciveTeamLabels.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? coerciveTeamsData.find(t => t.team_name === teamName)
                : coerciveTeamsData[idx]
              roundData[`${teamLabel} (Coercive)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            mimeticTeamLabels.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? mimeticTeamsData.find(t => t.team_name === teamName)
                : mimeticTeamsData[idx]
              roundData[`${teamLabel} (Mimetic)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            publicGoodsTeamLabels2.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? publicGoodsTeamsData.find(t => t.team_name === teamName)
                : publicGoodsTeamsData[idx]
              roundData[`${teamLabel} (Public Goods)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
            rewardPoolingTeamLabels3.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? rewardPoolingTeamsData.find(t => t.team_name === teamName)
                : rewardPoolingTeamsData[idx]
              roundData[`${teamLabel} (Reward Pooling)`] = teamData ? getMetricValue(teamData.stats, r) : 0
            })
          }
          lineData3.push(roundData)
        }
        if (lineData3.length > 0) {
          const controlKeys6: string[] = []
          const coerciveKeys: string[] = []
          const mimeticKeys: string[] = []
          const publicGoodsKeys2: string[] = []
          const rewardPoolingKeys3: string[] = []
          
          if (lineData3.length > 0) {
            Object.keys(lineData3[0]).forEach(key => {
              if (key !== 'round') {
                if (isUniverseGame) {
                  if (key === "Control Teams") controlKeys6.push(key)
                  else if (key === "Coercive Teams") coerciveKeys.push(key)
                  else if (key === "Mimetic Teams") mimeticKeys.push(key)
                  else if (key === "Public Goods Teams") publicGoodsKeys2.push(key)
                  else if (key === "Reward Pooling Teams") rewardPoolingKeys3.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys6.push(key)
                  else if (key.includes('(Coercive)')) coerciveKeys.push(key)
                  else if (key.includes('(Mimetic)')) mimeticKeys.push(key)
                  else if (key.includes('(Public Goods)')) publicGoodsKeys2.push(key)
                  else if (key.includes('(Reward Pooling)')) rewardPoolingKeys3.push(key)
                }
              }
            })
          }
          
          newCharts.push({ 
            type: "line", 
            title: "All Groups: Control vs Coercive vs Mimetic vs Public Goods vs Reward Pooling", 
            data: lineData3,
            teamGroups: {
              control: controlKeys6,
              other: [...coerciveKeys, ...mimeticKeys, ...publicGoodsKeys2, ...rewardPoolingKeys3]
            }
          })
        }

      } else if (scenarioData.id === "3") {
        // Scenario 3: Media (Promise Checks)
        // Part 1: Opt-in vs NOT
        const badgePathTeams = await getBadgePathTeams(gameMode, sessionName || undefined)
        const nonBadgePathTeams = await getNonBadgePathTeams(gameMode, sessionName || undefined)
        
        // Between teams: Opt-in vs NOT - Full game
        const lineData1: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          
          // Average for opt-in teams
          const optInAvg = badgePathTeams.length > 0
            ? badgePathTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / badgePathTeams.length
            : 0
          roundData["Opt-in Teams (Avg)"] = optInAvg
          
          // Average for non-opt-in teams
          const nonOptInAvg = nonBadgePathTeams.length > 0
            ? nonBadgePathTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / nonBadgePathTeams.length
            : 0
          roundData["Non Opt-in Teams (Avg)"] = nonOptInAvg
          
          lineData1.push(roundData)
        }
        if (lineData1.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: "Opting in", 
            data: lineData1,
            teamGroups: {
              control: ["Opt-in Teams (Avg)"],
              affected: ["Non Opt-in Teams (Avg)"]
            }
          })
        }

        // Within team (Penalized): Rounds 1-5 VS 6-8 (short) or 6-11 (long)
        const penalizedTeams = await getBadgePathPenalizedTeams(gameMode, sessionName || undefined)
        const beforeRounds = [1, 2, 3, 4, 5]
        const afterRounds = isLong ? [6, 7, 8, 9, 10, 11] : [6, 7, 8]
        
        const penalizedData = penalizedTeams.map((team, idx) => ({
          name: team.team_name || `Team ${idx + 1}`,
          "Before Penalty": getAverageMetricValue(team.stats, beforeRounds),
          "After Penalty": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (penalizedData.length > 0) {
          newCharts.push({ 
            type: "bar", 
            title: "Penalties", 
            data: penalizedData 
          })
        }

        // Between teams incentivised: Penalised vs NOT
        const nonPenalizedTeams = badgePathTeams.filter(team => 
          !penalizedTeams.some(p => p.team_id === team.team_id)
        )
        const lineData2: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          
          const penalizedAvg = penalizedTeams.length > 0
            ? penalizedTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / penalizedTeams.length
            : 0
          roundData["Penalized Teams (Avg)"] = penalizedAvg
          
          const nonPenalizedAvg = nonPenalizedTeams.length > 0
            ? nonPenalizedTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / nonPenalizedTeams.length
            : 0
          roundData["Non-Penalized Teams (Avg)"] = nonPenalizedAvg
          
          lineData2.push(roundData)
        }
        if (lineData2.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: "Penalties", 
            data: lineData2,
            teamGroups: {
              control: ["Penalized Teams (Avg)"],
              affected: ["Non-Penalized Teams (Avg)"]
            }
          })
        }

        // Part 2: Threatening vs Incentivizing
        const threateningTeams = await getBadgePathTeamsByGroup(gameMode, "threatening", sessionName || undefined)
        const incentivizingTeams = await getBadgePathTeamsByGroup(gameMode, "incentivizing", sessionName || undefined)
        
        // Within team (Threatened): Rounds 1-5 VS 6-8/6-11
        const threatenedData = threateningTeams.map((team, idx) => ({
          name: team.team_name || `Team ${idx + 1}`,
          "Before Reminder": getAverageMetricValue(team.stats, beforeRounds),
          "After Reminder": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (threatenedData.length > 0) {
          newCharts.push({ 
            type: "bar", 
            title: "Incentivisation", 
            data: threatenedData 
          })
        }

        // Within team (Incentivised): Rounds 1-5 VS 6-8/6-11
        const incentivizedData = incentivizingTeams.map((team, idx) => ({
          name: team.team_name || `Team ${idx + 1}`,
          "Before Reminder": getAverageMetricValue(team.stats, beforeRounds),
          "After Reminder": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (incentivizedData.length > 0) {
          newCharts.push({ 
            type: "bar", 
            title: "Incentivisation", 
            data: incentivizedData 
          })
        }

        // Between teams Opt-in: Threatened vs Incentivised
        const lineData3: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          
          const threatenedAvg = threateningTeams.length > 0
            ? threateningTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / threateningTeams.length
            : 0
          roundData["Threatened Teams (Avg)"] = threatenedAvg
          
          const incentivizedAvg = incentivizingTeams.length > 0
            ? incentivizingTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / incentivizingTeams.length
            : 0
          roundData["Incentivized Teams (Avg)"] = incentivizedAvg
          
          lineData3.push(roundData)
        }
        if (lineData3.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: "Threat vs Incentive", 
            data: lineData3,
            teamGroups: {
              control: ["Threatened Teams (Avg)"],
              affected: ["Incentivized Teams (Avg)"]
            }
          })
        }

        // All teams: Opt-out penalised vs opt-in penalised vs opt-in threatened vs opt-in incentivised
        const lineData4: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          
          // Non-opt-in penalized (if any exist - this would need additional logic)
          roundData["Opt-out (Avg)"] = nonBadgePathTeams.length > 0
            ? nonBadgePathTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / nonBadgePathTeams.length
            : 0
          
          roundData["Opt-in Penalized (Avg)"] = penalizedTeams.length > 0
            ? penalizedTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / penalizedTeams.length
            : 0
          
          roundData["Opt-in Threatened (Avg)"] = threateningTeams.length > 0
            ? threateningTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / threateningTeams.length
            : 0
          
          roundData["Opt-in Incentivized (Avg)"] = incentivizingTeams.length > 0
            ? incentivizingTeams.reduce((sum, team) => sum + getMetricValue(team.stats, r), 0) / incentivizingTeams.length
            : 0
          
          lineData4.push(roundData)
        }
        if (lineData4.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: "Altogether", 
            data: lineData4,
            teamGroups: {
              control: ["Opt-out (Avg)"],
              affected: ["Opt-in Penalized (Avg)", "Opt-in Threatened (Avg)", "Opt-in Incentivized (Avg)"]
            }
          })
        }
      }

      console.log("ScenarioAnalysis - Setting charts, count:", newCharts.length)
      if (newCharts.length > 0) {
        console.log("ScenarioAnalysis - First chart data:", newCharts[0].data.length, "points")
        if (newCharts[0].data.length > 0) {
          console.log("ScenarioAnalysis - First chart first data point:", newCharts[0].data[0])
        }
      }
      setCharts(newCharts)
    } catch (error) {
      console.error("Error loading chart data:", error)
      setCharts([]) // Set empty charts on error
    }
  }

  // Get research questions for a scenario
  const getResearchQuestions = (scenarioId: string, teamDist: number[] | string, teamMap: Map<number, string>) => {
    const getTeamNames = (teamNumbers: number[]) => {
      return teamNumbers.map(num => teamMap.get(num) || `Team ${num}`).join(', ')
    }

    if (scenarioId === "1a") {
      const affectedTeams = Array.isArray(teamDist) ? teamDist : []
      const controlTeams = [1, 6]
      const affectedNames = getTeamNames(affectedTeams)
      const controlNames = getTeamNames(controlTeams)
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>
            <strong>1. Within-Team:</strong> How does the introduction of mandatory compliance (Rounds 3-5) shift supplier behaviour compared to the initial voluntary period (Rounds 1-2)?
          </div>
          <div>
            <strong>2. Between-Teams:</strong> Does top-down coercive pressure produce higher compliance levels than the organic behaviour observed in the control group?
          </div>
        </div>
      )
    } else if (scenarioId === "1b") {
      const affectedTeams = Array.isArray(teamDist) ? teamDist : []
      const controlTeams = [1, 6]
      const affectedNames = getTeamNames(affectedTeams)
      const controlNames = getTeamNames(controlTeams)
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>
            <strong>1. Within-Team:</strong> To what extent does the visibility of "best practice" or peer performance in later rounds trigger a convergence in strategy compared to early-game isolation?
          </div>
          <div>
            <strong>2. Between-Teams:</strong> Is peer-imitation (mimetic) a more effective driver of performance than the control, and how does it compare to the enforcement-heavy coercive model?
          </div>
        </div>
      )
    } else if (scenarioId === "2a") {
      const affectedTeams = Array.isArray(teamDist) ? teamDist : []
      const controlTeams = [1, 6]
      const affectedNames = getTeamNames(affectedTeams)
      const controlNames = getTeamNames(controlTeams)
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>
            <strong>1. Within-Team:</strong> Does the realization of shared benefits in later rounds mitigate the "free-rider" problem observed in the initial stages?
          </div>
          <div>
            <strong>2. Between-Teams:</strong> Does a pooled-benefit structure yield higher collective investment than the individualistic approach of the control group?
          </div>
        </div>
      )
    } else if (scenarioId === "2b") {
      const affectedTeams = Array.isArray(teamDist) ? teamDist : []
      const controlTeams = [1, 6]
      const affectedNames = getTeamNames(affectedTeams)
      const controlNames = getTeamNames(controlTeams)
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>
            <strong>1. Within-Team:</strong> How does the prospect of a performance-based reward pool alter risk-taking and investment from the baseline to the final rounds?
          </div>
          <div>
            <strong>2. Between-Teams:</strong> Does a competitive reward structure outperform a cooperative public goods structure and the control in driving total output?
          </div>
        </div>
      )
    } else if (scenarioId === "3") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>
            <strong>1. Between (Opt-in):</strong> Does the act of "opting in" to media transparency serve as a reliable signal of superior performance compared to those who remain opaque?
          </div>
          <div>
            <strong>2. Within (Penalised):</strong> What is the immediate behavioral correction—or "reputation repair" effort—following a public media penalty in the latter half of the game?
          </div>
          <div>
            <strong>3. Between (Incentivised):</strong> Do penalties act as a more effective deterrent for transparent teams compared to those who face no public consequences?
          </div>
          <div>
            <strong>4. Within (Threatened):</strong> Does the fear of media exposure (Rounds 6-8) create a significant shift in compliance compared to the pre-threat baseline?
          </div>
          <div>
            <strong>5. Within (Incentivised):</strong> Does the promise of positive media coverage drive higher engagement than the pre-incentive rounds?
          </div>
          <div>
            <strong>6. Between (Opt-in Comparison):</strong> Is the "stick" (threat of exposure) or the "carrot" (incentive for coverage) more effective at governing the behaviour of teams who have chosen transparency?
          </div>
        </div>
      )
    }
    return null
  }

  if (loading || !scenario) {
    return <Card><CardContent className="py-8 text-center text-slate-500">Loading scenario analysis...</CardContent></Card>
  }

  const isLong = isLongGame(gameMode)
  const teamDist = getScenarioTeamDistribution(scenario, gameMode)
  const round = getScenarioRound(scenario, gameMode)
  const affectedRounds = getScenarioAffectedRounds(scenario, gameMode)

  return (
    <div className="space-y-6 scenario-analysis-root" style={{ maxWidth: '62rem', margin: '0 auto' }}>
      <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
        <CardHeader style={{ padding: '1.5rem', paddingBottom: '1rem' }}>
          <CardTitle style={{ fontSize: '1.5rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.75rem' }}>
            {scenario.name}
          </CardTitle>
          <CardDescription style={{ fontSize: '1rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0, fontStyle: 'italic' }}>
            {scenario.headline}
          </CardDescription>
        </CardHeader>
        <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
          <div style={{ marginBottom: '1.25rem', fontSize: '0.875rem', color: '#475569', letterSpacing: '-0.02em' }}>
            <span style={{ fontWeight: 600, color: '#0f172a' }}>Round {round}</span>
            <span> • </span>
            <span style={{ fontWeight: 500 }}>Allocated Teams:</span>
            <span style={{ marginLeft: '0.35rem' }}>
              {Array.isArray(teamDist) && teamDist.length > 0
                ? teamDist.map((num: number) => allTeamsMap.get(num) || `Team ${num}`).join(", ")
                : "All Teams"}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            <div style={{ backgroundColor: '#f1f5f9', borderRadius: '0.375rem', padding: '0.85rem' }}>
              <h4 style={{ fontSize: '0.875rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>Briefing</h4>
              <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.65', whiteSpace: 'pre-line', margin: 0 }}>
                {scenario.briefing}
              </p>
            </div>

            {getResearchQuestions(scenario.id, teamDist, allTeamsMap) && (
              <div style={{ backgroundColor: '#dde5b6', borderRadius: '0.375rem', padding: '0.85rem' }}>
                <h4 style={{ fontSize: '0.875rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>Potential Insights</h4>
                <div style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.65' }}>
                  {getResearchQuestions(scenario.id, teamDist, allTeamsMap)}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.1rem', flexWrap: 'wrap' }}>
            {(['eco', 'env', 'soc'] as const).map((metricOption) => (
              <button
                key={metricOption}
                type="button"
                onClick={() => onMetricChange(metricOption)}
                style={{
                  backgroundColor: metric === metricOption ? (metricOption === 'eco' ? '#edae49' : metricOption === 'env' ? '#00798c' : '#d1495b') : '#ffffff',
                  color: metric === metricOption ? '#ffffff' : '#374151',
                  border: '1px solid #e2e8f0',
                  borderRadius: '0.5rem',
                  padding: '0.5rem 1rem',
                  fontSize: '0.875rem',
                  letterSpacing: '-0.02em',
                  fontWeight: 500,
                  cursor: 'pointer'
                }}
              >
                {metricOption.toUpperCase()}
              </button>
            ))}
          </div>

          {charts.length === 0 ? (
            <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0', marginTop: '1rem' }}>
              <CardContent style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontSize: '0.875rem', letterSpacing: '-0.02em' }}>
                No chart data available. Make sure round stats have been recorded.
              </CardContent>
            </Card>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
              {charts.map((chart, index) => (
                <Card key={index} style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
                  <CardContent style={{ padding: '1.5rem' }}>
                    {chart.type === "bar" ? (
                      <BarChartComponent data={chart.data} metric={metric} title={chart.title} />
                    ) : (
                      <LineChartComponent
                        data={chart.data}
                        metric={metric}
                        title={chart.title}
                        maxRounds={chart.title.includes("1-5") ? 5 : undefined}
                        teamGroups={chart.teamGroups}
                      />
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
