"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import scenariosData from "@/data/scenarios.json"
import { SCENARIO_DISPLAY_NAME, SCENARIO_QUESTION_TEXT } from "@/lib/scenario-copy"
import { 
  getTeamsByNumbers, 
  getTeamsByNumbersAcrossUniverses,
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
      other?: string[];
      controlNames?: string[];
      affectedNames?: string[];
      affectedLabel?: string;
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
            const teamsData = isLargeCohortGame(gameMode)
              ? await getTeamsByNumbersAcrossUniverses(gameMode, teamDist, sessionName || undefined)
              : await getTeamsByNumbers(gameMode, teamDist, undefined, sessionName || undefined)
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

  const getTotalPointsValue = (stats: any[], round: number): number => {
    const roundStat = stats.find(s => s.round === round)
    if (!roundStat) return 0
    return (roundStat.eco_points || 0) + (roundStat.env_points || 0) + (roundStat.soc_points || 0)
  }

  const getAverageMetricValue = (stats: any[], rounds: number[]): number => {
    const values = rounds.map(r => getMetricValue(stats, r)).filter(v => v > 0)
    return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0
  }

  const getTeamStrategyLetter = (team: TeamRoundData): "E" | "S" | "B" => {
    const latestStat = [...team.stats].sort((a, b) => b.round - a.round)[0]
    if (!latestStat) return "B"
    const eco = latestStat.eco_points || 0
    const env = latestStat.env_points || 0
    const soc = latestStat.soc_points || 0
    if (eco >= env && eco >= soc) return "E"
    if ((env + soc) > eco) return "S"
    return "B"
  }

  const applyUniverseStrategySeries = (
    roundData: Record<string, any>,
    teamsData: TeamRoundData[],
    round: number,
    groupLabel: string,
    includeTotal = true
  ) => {
    const buckets: Record<"E" | "S" | "B", TeamRoundData[]> = { E: [], S: [], B: [] }
    teamsData.forEach((team) => {
      buckets[getTeamStrategyLetter(team)].push(team)
    })

    ;(["E", "S", "B"] as const).forEach((letter) => {
      const key = `${groupLabel} (${letter})`
      const bucketTeams = buckets[letter]
      if (bucketTeams.length === 0) {
        roundData[key] = 0
        if (includeTotal) roundData[`${key}__total`] = 0
        return
      }
      const avgMetric = bucketTeams.reduce((sum, team) => sum + getMetricValue(team.stats, round), 0) / bucketTeams.length
      roundData[key] = avgMetric
      if (includeTotal) {
        const avgTotal = bucketTeams.reduce((sum, team) => sum + getTotalPointsValue(team.stats, round), 0) / bucketTeams.length
        roundData[`${key}__total`] = avgTotal
      }
    })
  }

  const getAveragedMetricForGroup = (teamsData: TeamRoundData[], round: number): number => {
    if (!teamsData.length) return 0
    const values = teamsData.map((team) => getMetricValue(team.stats, round))
    return values.reduce((sum, value) => sum + value, 0) / values.length
  }

  const getAveragedTotalForGroup = (teamsData: TeamRoundData[], round: number): number => {
    if (!teamsData.length) return 0
    const totals = teamsData.map((team) => getTotalPointsValue(team.stats, round))
    return totals.reduce((sum, value) => sum + value, 0) / totals.length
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
        other?: string[];
        controlNames?: string[];
        affectedNames?: string[];
        affectedLabel?: string;
      } 
    }> = []

    // Normalize gameMode to handle variations
    const normalizedGameMode = gameMode?.toLowerCase().trim() || ""
    const isUniverseGame = isLargeCohortGame(normalizedGameMode) || 
                          normalizedGameMode === "champions-league" || 
                          normalizedGameMode === "executive-series" ||
                          normalizedGameMode.includes("champions") ||
                          normalizedGameMode.includes("executive-series")
    // Product decision: scenario charts in large games should show all relevant teams
    // (across universes) rather than universe-separated averaged groups.
    const showUniverseSeparatedGroups = false

    const getUniverseTeamNames = async (teamNumbers: number[]): Promise<string[]> => {
      if (!isUniverseGame) return []
      const rawTeams = await getTeamsByNumbersAcrossUniverses(gameMode, teamNumbers, sessionName || undefined)
      return rawTeams
        .map((team) => team.team_name?.trim())
        .filter((name): name is string => !!name && name.length > 0)
    }

    const averageGroupAcrossUniverses = (
      rawTeams: TeamRoundData[],
      groupLabel: string
    ): TeamRoundData[] => {
      if (rawTeams.length === 0) return []
      const rounds = new Set<number>()
      rawTeams.forEach((team) => {
        team.stats.forEach((stat) => rounds.add(stat.round))
      })
      const averagedStats = Array.from(rounds)
        .sort((a, b) => a - b)
        .map((round) => {
          const statsAtRound = rawTeams
            .map((team) => team.stats.find((stat) => stat.round === round))
            .filter((stat): stat is NonNullable<typeof stat> => !!stat)
          if (statsAtRound.length === 0) {
            return {
              round,
              credits: 0,
              eco_points: 0,
              env_points: 0,
              soc_points: 0,
              orders_won: 0,
            }
          }
          return {
            round,
            credits: statsAtRound.reduce((sum, stat) => sum + stat.credits, 0) / statsAtRound.length,
            eco_points: statsAtRound.reduce((sum, stat) => sum + stat.eco_points, 0) / statsAtRound.length,
            env_points: statsAtRound.reduce((sum, stat) => sum + stat.env_points, 0) / statsAtRound.length,
            soc_points: statsAtRound.reduce((sum, stat) => sum + stat.soc_points, 0) / statsAtRound.length,
            orders_won: statsAtRound.reduce((sum, stat) => sum + stat.orders_won, 0) / statsAtRound.length,
          }
        })

      return [
        {
          team_id: `avg-${groupLabel.toLowerCase().replace(/\s+/g, "-")}`,
          team_name: groupLabel,
          universe: null,
          stats: averagedStats,
        },
      ]
    }

    const getScenarioTeams = async (teamNumbers: number[], groupLabel: string): Promise<TeamRoundData[]> => {
      if (isUniverseGame) {
        const rawTeams = await getTeamsByNumbersAcrossUniverses(gameMode, teamNumbers, sessionName || undefined)
        return rawTeams
      }
      const teams = await getTeamsByNumbers(gameMode, teamNumbers, undefined, sessionName || undefined)
      return teams.map((team) => ({
        ...team,
        team_name: `${team.team_name} (${getTeamStrategyLetter(team)})`,
      }))
    }
    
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
        
        if (isUniverseGame && showUniverseSeparatedGroups) {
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
          affectedTeamsData = await getScenarioTeams(affectedTeams, "Coercive Teams")
          controlTeamsData = await getScenarioTeams(controlTeams, "Control Teams")
        }

        // Between teams: Control vs Coercive - Only one graph, no Within Team chart
        const maxRound = isLong ? 5 : gameLength
        const lineData: any[] = []
        
        // For universe games, use group names; otherwise use individual team names
        const controlTeamLabels = isUniverseGame
          ? controlTeamsData.map((team) => team.team_name)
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
          ? affectedTeamsData.map((team) => team.team_name)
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
            applyUniverseStrategySeries(roundData, controlTeamsData, r, "Control Teams", true)
            applyUniverseStrategySeries(roundData, affectedTeamsData, r, "Coercive Teams", true)
          } else {
            // Original logic for non-universe games
            controlTeamLabels.forEach((teamLabel, idx) => {
              const teamNum = controlTeams[idx]
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
              roundData[`${teamLabel} (Control)__total`] = teamData ? getTotalPointsValue(teamData.stats, r) : 0
            })
            coerciveTeamLabels.forEach((teamLabel, idx) => {
              const teamNum = affectedTeams[idx]
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? affectedTeamsData.find(t => t.team_name === teamName)
                : affectedTeamsData[idx]
              roundData[`${teamLabel} (Coercive)`] = teamData ? getMetricValue(teamData.stats, r) : 0
              roundData[`${teamLabel} (Coercive)__total`] = teamData ? getTotalPointsValue(teamData.stats, r) : 0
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
                  if (key.startsWith("Control Teams (")) {
                    controlKeys.push(key)
                  } else if (key.startsWith("Coercive Teams (")) {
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
          
          const controlNames = isUniverseGame ? await getUniverseTeamNames(controlTeams) : undefined
          const coerciveNames = isUniverseGame ? await getUniverseTeamNames(affectedTeams) : undefined
          newCharts.push({ 
            type: "line", 
            title: "Coercive Pressured vs Control", 
            data: lineData,
            teamGroups: {
              control: controlKeys,
              affected: coerciveKeys,
              controlNames,
              affectedNames: coerciveNames,
              affectedLabel: "Coercive Teams",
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
        
        if (isUniverseGame && showUniverseSeparatedGroups) {
          const controlGroup = await getAveragedTeamGroup(gameMode, controlTeams, "Control Teams", sessionName || undefined)
          const mimeticGroup = await getAveragedTeamGroup(gameMode, mimeticTeams, "Mimetic Teams", sessionName || undefined)
          const coerciveGroup = await getAveragedTeamGroup(gameMode, coerciveTeams, "Coercive Teams", sessionName || undefined)
          controlTeamsData = controlGroup ? [controlGroup] : []
          mimeticTeamsData = mimeticGroup ? [mimeticGroup] : []
          coerciveTeamsData = coerciveGroup ? [coerciveGroup] : []
        } else {
          mimeticTeamsData = await getScenarioTeams(mimeticTeams, "Mimetic Teams")
          controlTeamsData = await getScenarioTeams(controlTeams, "Control Teams")
          coerciveTeamsData = await getScenarioTeams(coerciveTeams, "Coercive Teams")
        }

        // Graph 1: Control vs Mimetic
        const maxRound = isLong ? 5 : gameLength
        const lineData1: any[] = []
        
        const controlTeamLabels1 = isUniverseGame
          ? controlTeamsData.map((team) => team.team_name)
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const mimeticTeamLabels1 = isUniverseGame
          ? mimeticTeamsData.map((team) => team.team_name)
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
            applyUniverseStrategySeries(roundData, controlTeamsData, r, "Control Teams", true)
            applyUniverseStrategySeries(roundData, mimeticTeamsData, r, "Mimetic Teams", true)
          } else {
            controlTeamLabels1.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
              roundData[`${teamLabel} (Control)__total`] = teamData ? getTotalPointsValue(teamData.stats, r) : 0
            })
            mimeticTeamLabels1.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? mimeticTeamsData.find(t => t.team_name === teamName)
                : mimeticTeamsData[idx]
              roundData[`${teamLabel} (Mimetic)`] = teamData ? getMetricValue(teamData.stats, r) : 0
              roundData[`${teamLabel} (Mimetic)__total`] = teamData ? getTotalPointsValue(teamData.stats, r) : 0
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
                  if (key.startsWith("Control Teams (")) controlKeys1.push(key)
                  else if (key.startsWith("Mimetic Teams (")) mimeticKeys1.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys1.push(key)
                  else if (key.includes('(Mimetic)')) mimeticKeys1.push(key)
                }
              }
            })
          }
          
          const controlNames = isUniverseGame ? await getUniverseTeamNames(controlTeams) : undefined
          const mimeticNames = isUniverseGame ? await getUniverseTeamNames(mimeticTeams) : undefined
          newCharts.push({ 
            type: "line", 
            title: "Mimetic Pressured vs Control", 
            data: lineData1,
            teamGroups: {
              control: controlKeys1,
              affected: mimeticKeys1,
              controlNames,
              affectedNames: mimeticNames,
              affectedLabel: "Mimetic Teams",
            }
          })
        }

        // Graph 2: Control vs Coercive vs Mimetic
        const lineData2: any[] = []
        
        const controlTeamLabels2 = isUniverseGame
          ? controlTeamsData.map((team) => team.team_name)
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const coerciveTeamLabels = isUniverseGame
          ? coerciveTeamsData.map((team) => team.team_name)
          : coerciveTeams.map((num, idx) => {
              const teamName = coerciveTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const mimeticTeamLabels2 = isUniverseGame
          ? mimeticTeamsData.map((team) => team.team_name)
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
            applyUniverseStrategySeries(roundData, controlTeamsData, r, "Control Teams", true)
            applyUniverseStrategySeries(roundData, coerciveTeamsData, r, "Coercive Teams", true)
            applyUniverseStrategySeries(roundData, mimeticTeamsData, r, "Mimetic Teams", true)
          } else {
            controlTeamLabels2.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? controlTeamsData.find(t => t.team_name === teamName)
                : controlTeamsData[idx]
              roundData[`${teamLabel} (Control)`] = teamData ? getMetricValue(teamData.stats, r) : 0
              roundData[`${teamLabel} (Control)__total`] = teamData ? getTotalPointsValue(teamData.stats, r) : 0
            })
            coerciveTeamLabels.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? coerciveTeamsData.find(t => t.team_name === teamName)
                : coerciveTeamsData[idx]
              roundData[`${teamLabel} (Coercive)`] = teamData ? getMetricValue(teamData.stats, r) : 0
              roundData[`${teamLabel} (Coercive)__total`] = teamData ? getTotalPointsValue(teamData.stats, r) : 0
            })
            mimeticTeamLabels2.forEach((teamLabel, idx) => {
              const teamName = teamLabel.includes('.') ? teamLabel.split('.')[1] : null
              const teamData = teamName 
                ? mimeticTeamsData.find(t => t.team_name === teamName)
                : mimeticTeamsData[idx]
              roundData[`${teamLabel} (Mimetic)`] = teamData ? getMetricValue(teamData.stats, r) : 0
              roundData[`${teamLabel} (Mimetic)__total`] = teamData ? getTotalPointsValue(teamData.stats, r) : 0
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
                  if (key.startsWith("Control Teams (")) controlKeys2.push(key)
                  else if (key.startsWith("Coercive Teams (")) coerciveKeys.push(key)
                  else if (key.startsWith("Mimetic Teams (")) mimeticKeys.push(key)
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
        
        if (isUniverseGame && showUniverseSeparatedGroups) {
          const controlGroup = await getAveragedTeamGroup(gameMode, controlTeams, "Control Teams", sessionName || undefined)
          const publicGoodsGroup = await getAveragedTeamGroup(gameMode, publicGoodsTeams, "Public Goods Teams", sessionName || undefined)
          controlTeamsData = controlGroup ? [controlGroup] : []
          publicGoodsTeamsData = publicGoodsGroup ? [publicGoodsGroup] : []
        } else {
          publicGoodsTeamsData = await getScenarioTeams(publicGoodsTeams, "Public Goods Teams")
          controlTeamsData = await getScenarioTeams(controlTeams, "Control Teams")
        }

        // Between teams: Public Goods vs Control - Full game
        const lineData: any[] = []
        
        const controlTeamLabels3 = isUniverseGame
          ? controlTeamsData.map((team) => team.team_name)
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const publicGoodsTeamLabels3 = isUniverseGame
          ? publicGoodsTeamsData.map((team) => team.team_name)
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
            applyUniverseStrategySeries(roundData, controlTeamsData, r, "Control Teams", false)
            applyUniverseStrategySeries(roundData, publicGoodsTeamsData, r, "Public Goods Teams", false)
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
                  if (key.startsWith("Control Teams (")) controlKeys3.push(key)
                  else if (key.startsWith("Public Goods Teams (")) publicGoodsKeys3.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys3.push(key)
                  else if (key.includes('(Public Goods)')) publicGoodsKeys3.push(key)
                }
              }
            })
          }
          
          const controlNames = isUniverseGame ? await getUniverseTeamNames(controlTeams) : undefined
          const publicGoodsNames = isUniverseGame ? await getUniverseTeamNames(publicGoodsTeams) : undefined
          newCharts.push({ 
            type: "line", 
            title: "Public Goods vs Control", 
            data: lineData,
            teamGroups: {
              control: controlKeys3,
              affected: publicGoodsKeys3,
              controlNames,
              affectedNames: publicGoodsNames,
              affectedLabel: "Public Goods Teams",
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
        
        if (isUniverseGame && showUniverseSeparatedGroups) {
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
          rewardPoolingTeamsData = await getScenarioTeams(rewardPoolingTeams, "Reward Pooling Teams")
          controlTeamsData = await getScenarioTeams(controlTeams, "Control Teams")
          publicGoodsTeamsData = await getScenarioTeams(publicGoodsTeams, "Public Goods Teams")
          coerciveTeamsData = await getScenarioTeams(coerciveTeams, "Coercive Teams")
          mimeticTeamsData = await getScenarioTeams(mimeticTeams, "Mimetic Teams")
        }

        // Graph 1: Control vs Reward Pooling
        const lineData1: any[] = []
        
        const controlTeamLabels4 = isUniverseGame
          ? controlTeamsData.map((team) => team.team_name)
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const rewardPoolingTeamLabels1 = isUniverseGame
          ? rewardPoolingTeamsData.map((team) => team.team_name)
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
            applyUniverseStrategySeries(roundData, controlTeamsData, r, "Control Teams", false)
            applyUniverseStrategySeries(roundData, rewardPoolingTeamsData, r, "Reward Pooling Teams", false)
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
                  if (key.startsWith("Control Teams (")) controlKeys4.push(key)
                  else if (key.startsWith("Reward Pooling Teams (")) rewardPoolingKeys1.push(key)
                } else {
                  if (key.includes('(Control)')) controlKeys4.push(key)
                  else if (key.includes('(Reward Pooling)')) rewardPoolingKeys1.push(key)
                }
              }
            })
          }
          
          const controlNames = isUniverseGame ? await getUniverseTeamNames(controlTeams) : undefined
          const rewardPoolingNames = isUniverseGame ? await getUniverseTeamNames(rewardPoolingTeams) : undefined
          newCharts.push({ 
            type: "line", 
            title: "Reward Pooling vs Control", 
            data: lineData1,
            teamGroups: {
              control: controlKeys4,
              affected: rewardPoolingKeys1,
              controlNames,
              affectedNames: rewardPoolingNames,
              affectedLabel: "Reward Pooling Teams",
            }
          })
        }

        // Graph 2: Control vs Reward Pooling vs Public Goods
        const lineData2: any[] = []
        
        const controlTeamLabels5 = isUniverseGame
          ? controlTeamsData.map((team) => team.team_name)
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const publicGoodsTeamLabels = isUniverseGame
          ? publicGoodsTeamsData.map((team) => team.team_name)
          : publicGoodsTeams.map((num, idx) => {
              const teamName = publicGoodsTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const rewardPoolingTeamLabels2 = isUniverseGame
          ? rewardPoolingTeamsData.map((team) => team.team_name)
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
            applyUniverseStrategySeries(roundData, controlTeamsData, r, "Control Teams", false)
            applyUniverseStrategySeries(roundData, publicGoodsTeamsData, r, "Public Goods Teams", false)
            applyUniverseStrategySeries(roundData, rewardPoolingTeamsData, r, "Reward Pooling Teams", false)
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
                  if (key.startsWith("Control Teams (")) controlKeys5.push(key)
                  else if (key.startsWith("Public Goods Teams (")) publicGoodsKeys.push(key)
                  else if (key.startsWith("Reward Pooling Teams (")) rewardPoolingKeys2.push(key)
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
          ? controlTeamsData.map((team) => team.team_name)
          : controlTeams.map((num, idx) => {
              const teamName = controlTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const coerciveTeamLabels = isUniverseGame
          ? coerciveTeamsData.map((team) => team.team_name)
          : coerciveTeams.map((num, idx) => {
              const teamName = coerciveTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const mimeticTeamLabels = isUniverseGame
          ? mimeticTeamsData.map((team) => team.team_name)
          : mimeticTeams.map((num, idx) => {
              const teamName = mimeticTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const publicGoodsTeamLabels2 = isUniverseGame
          ? publicGoodsTeamsData.map((team) => team.team_name)
          : publicGoodsTeams.map((num, idx) => {
              const teamName = publicGoodsTeamsData[idx]?.team_name || currentTeamsMap.get(num)
              if (teamName && teamName.trim() && teamName.trim().length > 0) {
                return `${num}.${teamName.trim()}`
              }
              return `Team ${num}`
            })
        const rewardPoolingTeamLabels3 = isUniverseGame
          ? rewardPoolingTeamsData.map((team) => team.team_name)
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
            applyUniverseStrategySeries(roundData, controlTeamsData, r, "Control Teams", false)
            applyUniverseStrategySeries(roundData, coerciveTeamsData, r, "Coercive Teams", false)
            applyUniverseStrategySeries(roundData, mimeticTeamsData, r, "Mimetic Teams", false)
            applyUniverseStrategySeries(roundData, publicGoodsTeamsData, r, "Public Goods Teams", false)
            applyUniverseStrategySeries(roundData, rewardPoolingTeamsData, r, "Reward Pooling Teams", false)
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
                  if (key.startsWith("Control Teams (")) controlKeys6.push(key)
                  else if (key.startsWith("Coercive Teams (")) coerciveKeys.push(key)
                  else if (key.startsWith("Mimetic Teams (")) mimeticKeys.push(key)
                  else if (key.startsWith("Public Goods Teams (")) publicGoodsKeys2.push(key)
                  else if (key.startsWith("Reward Pooling Teams (")) rewardPoolingKeys3.push(key)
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

  // Get potential insights for a scenario
  const getResearchQuestions = (scenarioId: string) => {
    if (scenarioId === "1a") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a coercive pressure (coming from regulations or the contract) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing a coercive pressure?</div>
          <div>3. What is the performance difference between a team facing a coercive pressure and another one not facing?</div>
        </div>
      )
    } else if (scenarioId === "1b") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a mimetic pressure (coming from competitors&apos; activities or industry benchmarks) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing a mimetic pressure?</div>
          <div>3. What is the performance difference between a team facing a mimetic pressure and another one not facing?</div>
          <div>4. Is there a pressure difference of facing coercive or mimetic pressure?</div>
        </div>
      )
    } else if (scenarioId === "2a") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a normative pressure (public goods, where every firm untransparently invests for a common purpose) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing such a public goods-like pressure?</div>
          <div>3. What is the performance difference between a team facing a public goods-like pressure and another one not facing?</div>
        </div>
      )
    } else if (scenarioId === "2b") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a normative pressure (reward pool, where every firm invests for a common purpose and returns proportionately) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing such a reward pool-like pressure?</div>
          <div>3. What is the performance difference between a team facing a reward pool-like pressure and another one not facing?</div>
          <div>4. Is there a pressure difference of facing any of the pressures?</div>
        </div>
      )
    } else if (scenarioId === "3") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ fontWeight: 600 }}>Threat/Incentive</div>
          <div>1. If a team opts in to be more ethical at the beginning and sets a target, if they are publicly threatened or incentivised via media/social media, how does such a combination of coercive and mimetic pressures (by bringing the pressure of customers, competitors, customers and the sector via media news) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of well-intended team changes after facing threat via media pressure?</div>
          <div>3. How does the performance of well-intended team changes after seeing an incentive via media?</div>
          <div>4. What is the performance difference between a team opted-out, opted-in but penalised, opted-in but threatened, opted-in and incentivised?</div>
          <div style={{ fontWeight: 600, marginTop: '0.25rem' }}>Penality</div>
          <div>1. When a greenwashing penalty was publicised via media/social media, how does a combination of coercive and mimetic pressures (by bringing the pressure of customers, competitors, customers and the sector via media news) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a greenwashing team changes after facing a media pressure?</div>
          <div>- when observed with no other impact?</div>
          <div>- when also threatened a few rounds later?</div>
          <div>- when instead incentivised a few rounds later?</div>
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
  const scenarioTitle = SCENARIO_QUESTION_TEXT[scenario.id] || scenario.headline
  const scenarioSubtitle = SCENARIO_DISPLAY_NAME[scenario.id] || scenario.name

  return (
    <div className="space-y-6 scenario-analysis-root" style={{ maxWidth: '62rem', margin: '0 auto' }}>
      <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
        <CardHeader style={{ padding: '1.5rem', paddingBottom: '1rem', textAlign: 'center' }}>
          <CardTitle style={{ fontSize: '1.5rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.75rem' }}>
            {scenarioTitle}
          </CardTitle>
          <CardDescription style={{ fontSize: '1rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0, fontStyle: 'italic' }}>
            {scenarioSubtitle}
          </CardDescription>
        </CardHeader>
        <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
          <div style={{ marginBottom: '1.25rem', fontSize: '0.875rem', color: '#475569', letterSpacing: '-0.02em', textAlign: 'center' }}>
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

            {getResearchQuestions(scenario.id) && (
              <div style={{ backgroundColor: '#dde5b6', borderRadius: '0.375rem', padding: '0.85rem' }}>
                <h4 style={{ fontSize: '0.875rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>Potential Insights</h4>
                <div style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.65' }}>
                  {getResearchQuestions(scenario.id)}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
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
                        thresholdRound={round}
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
