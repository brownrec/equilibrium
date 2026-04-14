"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllSessions, getAggregatedTeamRoundStats, SessionInfo, TeamRoundData, getBadgePathTeams, getNonBadgePathTeams, getBadgePathPenalizedTeams, getBadgePathTeamsByGroup } from "@/lib/debrief-operations"
import { getAllTeams } from "@/lib/team-operations"
import { getGameLength, isLongGame } from "@/lib/game-mode-utils"
import scenariosData from "@/data/scenarios.json"
import LineChartComponent from "./LineChartComponent"
import BarChartComponent from "./BarChartComponent"

type Metric = "eco" | "env" | "soc"

export default function CumulativeScenarioAnalysis({
  selectedGameModes,
  selectedSessions,
  dateFilter
}: {
  selectedGameModes: string[]
  selectedSessions: string[]
  dateFilter: { type: "before" | "after" | "between" | "all"; date1?: string; date2?: string }
}) {
  const [selectedScenario, setSelectedScenario] = useState<string | null>(null)
  const [selectedMetric, setSelectedMetric] = useState<Metric>("eco")
  const [charts, setCharts] = useState<Array<{ type: "line" | "bar"; title: string; data: any[]; teamGroups?: { control?: string[]; affected?: string[]; other?: string[] } }>>([])
  const [loading, setLoading] = useState(false)

  const availableScenarios = (scenariosData as any[]).filter(scenario => scenario.id !== "3-badge")
  const selectedScenarioIndex = selectedScenario
    ? availableScenarios.findIndex((scenario) => scenario.id === selectedScenario)
    : -1
  const previousScenario = selectedScenarioIndex > 0 ? availableScenarios[selectedScenarioIndex - 1] : null
  const nextScenario =
    selectedScenarioIndex >= 0 && selectedScenarioIndex < availableScenarios.length - 1
      ? availableScenarios[selectedScenarioIndex + 1]
      : null

  const loadChartData = async (scenarioData: any) => {
    setLoading(true)
    try {
      const newCharts: Array<{ type: "line" | "bar"; title: string; data: any[]; teamGroups?: { control?: string[]; affected?: string[]; other?: string[] } }> = []
      
      // Determine game mode from selected sessions (use first session's game mode or default)
      const gameMode = selectedGameModes.length > 0 ? selectedGameModes[0] : "executive"
      const isLong = isLongGame(gameMode)
      const gameLength = getGameLength(gameMode)
      const teamDist = isLong ? scenarioData.teamDistribution?.long : scenarioData.teamDistribution?.short

      const getMetricValue = (stats: any[], round: number): number => {
        const roundStat = stats.find(s => s.round === round)
        if (!roundStat) return 0
        const metricKey = `${selectedMetric}_points` as keyof typeof roundStat
        return roundStat[metricKey] || 0
      }

      const getTotalPointsValue = (stats: any[], round: number): number => {
        const roundStat = stats.find(s => s.round === round)
        if (!roundStat) return 0
        return (roundStat.eco_points || 0) + (roundStat.env_points || 0) + (roundStat.soc_points || 0)
      }

      if (scenarioData.id === "1a") {
        // Coercive Pressure
        const affectedTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 6]
        
        const controlGroup = await getAggregatedTeamRoundStats(controlTeams, selectedSessions, "Control Teams")
        const coerciveGroup = await getAggregatedTeamRoundStats(affectedTeams, selectedSessions, "Coercive Teams")
        
        const maxRound = isLong ? 5 : gameLength
        const lineData: any[] = []
        
        for (let r = 1; r <= maxRound; r++) {
          const roundData: any = { round: r }
          const controlValue = controlGroup ? getMetricValue(controlGroup.stats, r) : 0
          const coerciveValue = coerciveGroup ? getMetricValue(coerciveGroup.stats, r) : 0
          roundData["Control Teams"] = controlValue
          roundData["Coercive Teams"] = coerciveValue
          roundData["Control Teams__total"] = controlGroup ? getTotalPointsValue(controlGroup.stats, r) : 0
          roundData["Coercive Teams__total"] = coerciveGroup ? getTotalPointsValue(coerciveGroup.stats, r) : 0
          lineData.push(roundData)
        }
        
        if (lineData.length > 0) {
          newCharts.push({
            type: "line",
            title: "Coercive Pressured vs Control",
            data: lineData,
            teamGroups: {
              control: ["Control Teams"],
              affected: ["Coercive Teams"]
            }
          })
        }
      } else if (scenarioData.id === "1b") {
        // Mimetic Pressure
        const mimeticTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 6]
        const coerciveTeams = [2, 7]
        
        const controlGroup = await getAggregatedTeamRoundStats(controlTeams, selectedSessions, "Control Teams")
        const mimeticGroup = await getAggregatedTeamRoundStats(mimeticTeams, selectedSessions, "Mimetic Teams")
        const coerciveGroup = await getAggregatedTeamRoundStats(coerciveTeams, selectedSessions, "Coercive Teams")
        
        const maxRound = isLong ? 5 : gameLength
        
        // Graph 1: Control vs Mimetic
        const lineData1: any[] = []
        for (let r = 1; r <= maxRound; r++) {
          const roundData: any = { round: r }
          roundData["Control Teams"] = controlGroup ? getMetricValue(controlGroup.stats, r) : 0
          roundData["Mimetic Teams"] = mimeticGroup ? getMetricValue(mimeticGroup.stats, r) : 0
          roundData["Control Teams__total"] = controlGroup ? getTotalPointsValue(controlGroup.stats, r) : 0
          roundData["Mimetic Teams__total"] = mimeticGroup ? getTotalPointsValue(mimeticGroup.stats, r) : 0
          lineData1.push(roundData)
        }
        if (lineData1.length > 0) {
          newCharts.push({
            type: "line",
            title: "Mimetic Pressured vs Control",
            data: lineData1,
            teamGroups: { control: ["Control Teams"], affected: ["Mimetic Teams"] }
          })
        }
        
        // Graph 2: Control vs Coercive vs Mimetic
        const lineData2: any[] = []
        for (let r = 1; r <= maxRound; r++) {
          const roundData: any = { round: r }
          roundData["Control Teams"] = controlGroup ? getMetricValue(controlGroup.stats, r) : 0
          roundData["Coercive Teams"] = coerciveGroup ? getMetricValue(coerciveGroup.stats, r) : 0
          roundData["Mimetic Teams"] = mimeticGroup ? getMetricValue(mimeticGroup.stats, r) : 0
          roundData["Control Teams__total"] = controlGroup ? getTotalPointsValue(controlGroup.stats, r) : 0
          roundData["Coercive Teams__total"] = coerciveGroup ? getTotalPointsValue(coerciveGroup.stats, r) : 0
          roundData["Mimetic Teams__total"] = mimeticGroup ? getTotalPointsValue(mimeticGroup.stats, r) : 0
          lineData2.push(roundData)
        }
        if (lineData2.length > 0) {
          newCharts.push({
            type: "line",
            title: "Coercive vs Mimetic vs Control",
            data: lineData2,
            teamGroups: { control: ["Control Teams"], other: ["Coercive Teams"], affected: ["Mimetic Teams"] }
          })
        }
      } else if (scenarioData.id === "2a") {
        // Public Goods
        const publicGoodsTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 6]
        
        const controlGroup = await getAggregatedTeamRoundStats(controlTeams, selectedSessions, "Control Teams")
        const publicGoodsGroup = await getAggregatedTeamRoundStats(publicGoodsTeams, selectedSessions, "Public Goods Teams")
        
        const lineData: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          roundData["Control Teams"] = controlGroup ? getMetricValue(controlGroup.stats, r) : 0
          roundData["Public Goods Teams"] = publicGoodsGroup ? getMetricValue(publicGoodsGroup.stats, r) : 0
          roundData["Control Teams__total"] = controlGroup ? getTotalPointsValue(controlGroup.stats, r) : 0
          roundData["Public Goods Teams__total"] = publicGoodsGroup ? getTotalPointsValue(publicGoodsGroup.stats, r) : 0
          lineData.push(roundData)
        }
        if (lineData.length > 0) {
          newCharts.push({
            type: "line",
            title: "Public Goods vs Control",
            data: lineData,
            teamGroups: { control: ["Control Teams"], affected: ["Public Goods Teams"] }
          })
        }
      } else if (scenarioData.id === "2b") {
        // Reward Pooling
        const rewardPoolingTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 6]
        const publicGoodsTeams = [4, 9]
        const coerciveTeams = [2, 7]
        const mimeticTeams = [3, 8]
        
        const controlGroup = await getAggregatedTeamRoundStats(controlTeams, selectedSessions, "Control Teams")
        const rewardPoolingGroup = await getAggregatedTeamRoundStats(rewardPoolingTeams, selectedSessions, "Reward Pooling Teams")
        const publicGoodsGroup = await getAggregatedTeamRoundStats(publicGoodsTeams, selectedSessions, "Public Goods Teams")
        const coerciveGroup = await getAggregatedTeamRoundStats(coerciveTeams, selectedSessions, "Coercive Teams")
        const mimeticGroup = await getAggregatedTeamRoundStats(mimeticTeams, selectedSessions, "Mimetic Teams")
        
        // Graph 1: Control vs Reward Pooling
        const lineData1: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          roundData["Control Teams"] = controlGroup ? getMetricValue(controlGroup.stats, r) : 0
          roundData["Reward Pooling Teams"] = rewardPoolingGroup ? getMetricValue(rewardPoolingGroup.stats, r) : 0
          roundData["Control Teams__total"] = controlGroup ? getTotalPointsValue(controlGroup.stats, r) : 0
          roundData["Reward Pooling Teams__total"] = rewardPoolingGroup ? getTotalPointsValue(rewardPoolingGroup.stats, r) : 0
          lineData1.push(roundData)
        }
        if (lineData1.length > 0) {
          newCharts.push({
            type: "line",
            title: "Reward Pooling vs Control",
            data: lineData1,
            teamGroups: { control: ["Control Teams"], affected: ["Reward Pooling Teams"] }
          })
        }
        
        // Graph 2: Control vs Reward Pooling vs Public Goods
        const lineData2: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          roundData["Control Teams"] = controlGroup ? getMetricValue(controlGroup.stats, r) : 0
          roundData["Public Goods Teams"] = publicGoodsGroup ? getMetricValue(publicGoodsGroup.stats, r) : 0
          roundData["Reward Pooling Teams"] = rewardPoolingGroup ? getMetricValue(rewardPoolingGroup.stats, r) : 0
          roundData["Control Teams__total"] = controlGroup ? getTotalPointsValue(controlGroup.stats, r) : 0
          roundData["Public Goods Teams__total"] = publicGoodsGroup ? getTotalPointsValue(publicGoodsGroup.stats, r) : 0
          roundData["Reward Pooling Teams__total"] = rewardPoolingGroup ? getTotalPointsValue(rewardPoolingGroup.stats, r) : 0
          lineData2.push(roundData)
        }
        if (lineData2.length > 0) {
          newCharts.push({
            type: "line",
            title: "Reward Pooling vs Public Goods vs Control",
            data: lineData2,
            teamGroups: { control: ["Control Teams"], other: ["Public Goods Teams"], affected: ["Reward Pooling Teams"] }
          })
        }
        
        // Graph 3: All 5 groups
        const lineData3: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          roundData["Control Teams"] = controlGroup ? getMetricValue(controlGroup.stats, r) : 0
          roundData["Coercive Teams"] = coerciveGroup ? getMetricValue(coerciveGroup.stats, r) : 0
          roundData["Mimetic Teams"] = mimeticGroup ? getMetricValue(mimeticGroup.stats, r) : 0
          roundData["Public Goods Teams"] = publicGoodsGroup ? getMetricValue(publicGoodsGroup.stats, r) : 0
          roundData["Reward Pooling Teams"] = rewardPoolingGroup ? getMetricValue(rewardPoolingGroup.stats, r) : 0
          roundData["Control Teams__total"] = controlGroup ? getTotalPointsValue(controlGroup.stats, r) : 0
          roundData["Coercive Teams__total"] = coerciveGroup ? getTotalPointsValue(coerciveGroup.stats, r) : 0
          roundData["Mimetic Teams__total"] = mimeticGroup ? getTotalPointsValue(mimeticGroup.stats, r) : 0
          roundData["Public Goods Teams__total"] = publicGoodsGroup ? getTotalPointsValue(publicGoodsGroup.stats, r) : 0
          roundData["Reward Pooling Teams__total"] = rewardPoolingGroup ? getTotalPointsValue(rewardPoolingGroup.stats, r) : 0
          lineData3.push(roundData)
        }
        if (lineData3.length > 0) {
          newCharts.push({
            type: "line",
            title: "All Groups: Control vs Coercive vs Mimetic vs Public Goods vs Reward Pooling",
            data: lineData3,
            teamGroups: {
              control: ["Control Teams"],
              other: ["Coercive Teams", "Mimetic Teams", "Public Goods Teams", "Reward Pooling Teams"]
            }
          })
        }
      } else if (scenarioData.id === "3") {
        // Promise Checks - aggregate across all selected sessions
        // For cumulative analysis, we need to aggregate badge path teams across all sessions
        
        // Collect all badge path and non-badge path teams from all sessions
        const allBadgePathTeams: TeamRoundData[] = []
        const allNonBadgePathTeams: TeamRoundData[] = []
        const allPenalizedTeams: TeamRoundData[] = []
        const allThreateningTeams: TeamRoundData[] = []
        const allIncentivizingTeams: TeamRoundData[] = []

        for (const sessionName of selectedSessions) {
          // Get game mode for this session by checking teams
          const sessionTeams = await getAllTeams(undefined, undefined, sessionName)
          if (sessionTeams.length === 0) continue
          
          const sessionGameMode = sessionTeams[0].game_mode || (selectedGameModes.length > 0 ? selectedGameModes[0] : "executive")

          try {
            // Get all teams for this session and filter badge path teams
            const badgePathTeams = await getBadgePathTeams(sessionGameMode, undefined)
            const nonBadgePathTeams = await getNonBadgePathTeams(sessionGameMode, undefined)
            const penalizedTeams = await getBadgePathPenalizedTeams(sessionGameMode, undefined)
            const threateningTeams = await getBadgePathTeamsByGroup(sessionGameMode, "threatening", undefined)
            const incentivizingTeams = await getBadgePathTeamsByGroup(sessionGameMode, "incentivizing", undefined)

            // Filter teams to only include those from this session
            const sessionTeamIds = new Set(sessionTeams.map(t => t.id))
            
            const filterBySession = (teams: TeamRoundData[]) => 
              teams.filter(team => sessionTeamIds.has(team.team_id))

            allBadgePathTeams.push(...filterBySession(badgePathTeams))
            allNonBadgePathTeams.push(...filterBySession(nonBadgePathTeams))
            allPenalizedTeams.push(...filterBySession(penalizedTeams))
            allThreateningTeams.push(...filterBySession(threateningTeams))
            allIncentivizingTeams.push(...filterBySession(incentivizingTeams))
          } catch (error) {
            console.error(`Error loading Promise Check data for session ${sessionName}:`, error)
          }
        }

        // Helper to aggregate stats across teams
        const aggregateStats = (teams: TeamRoundData[], round: number): number => {
          if (teams.length === 0) return 0
          const total = teams.reduce((sum, team) => {
            const roundStat = team.stats.find(s => s.round === round)
            if (!roundStat) return sum
            const metricKey = `${selectedMetric}_points` as keyof typeof roundStat
            return sum + (roundStat[metricKey] || 0)
          }, 0)
          return total / teams.length
        }

        // Graph 1: Opting in - Opt-in vs Non Opt-in
        const lineData1: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          lineData1.push({
            round: r,
            "Opt-in Teams (Avg)": aggregateStats(allBadgePathTeams, r),
            "Non Opt-in Teams (Avg)": aggregateStats(allNonBadgePathTeams, r)
          })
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

        // Graph 2: Penalties - Penalized vs Non-Penalized
        const nonPenalizedTeams = allBadgePathTeams.filter(team => 
          !allPenalizedTeams.some(p => p.team_id === team.team_id)
        )
        const lineData2: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          lineData2.push({
            round: r,
            "Penalized Teams (Avg)": aggregateStats(allPenalizedTeams, r),
            "Non-Penalized Teams (Avg)": aggregateStats(nonPenalizedTeams, r)
          })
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

        // Graph 3: Threat vs Incentive
        const lineData3: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          lineData3.push({
            round: r,
            "Threatened Teams (Avg)": aggregateStats(allThreateningTeams, r),
            "Incentivized Teams (Avg)": aggregateStats(allIncentivizingTeams, r)
          })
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

        // Graph 4: Altogether - All groups
        const lineData4: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          lineData4.push({
            round: r,
            "Opt-out (Avg)": aggregateStats(allNonBadgePathTeams, r),
            "Opt-in Penalized (Avg)": aggregateStats(allPenalizedTeams, r),
            "Opt-in Threatened (Avg)": aggregateStats(allThreateningTeams, r),
            "Opt-in Incentivized (Avg)": aggregateStats(allIncentivizingTeams, r)
          })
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
      
      setCharts(newCharts)
    } catch (error) {
      console.error("Error loading cumulative chart data:", error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (selectedScenario && selectedSessions.length > 0) {
      const scenario = availableScenarios.find(s => s.id === selectedScenario)
      if (scenario) {
        loadChartData(scenario)
      }
    }
  }, [selectedScenario, selectedSessions, selectedMetric, selectedGameModes])

  if (!selectedScenario) {
    return (
      <div className="cumulative-scenario-grid-wrap" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: '75%', margin: '0 auto' }}>
        <div className="cumulative-scenario-grid-row1" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
          {availableScenarios.slice(0, 3).map((scenario: any) => (
            <Card
              key={scenario.id}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '0.5rem',
                boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
                border: '1px solid #e2e8f0',
                cursor: 'pointer',
                transition: 'all 0.2s ease-in-out'
              }}
              onClick={() => setSelectedScenario(scenario.id)}
            >
              <CardHeader style={{ padding: '1rem' }}>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {scenario.name}
                </CardTitle>
              </CardHeader>
              <CardContent style={{ padding: '0 1rem 1rem 1rem' }}>
                <div style={{ backgroundColor: '#f1f5f9', borderRadius: '0.375rem', padding: '0.75rem', marginBottom: '0.75rem' }}>
                  <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0, fontStyle: 'italic' }}>
                    {scenario.headline}
                  </CardDescription>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="cumulative-scenario-grid-row2" style={{ display: 'flex', justifyContent: 'center', gap: '1rem', marginTop: '1rem' }}>
          {availableScenarios.slice(3).map((scenario: any) => (
            <Card
              key={scenario.id}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '0.5rem',
                boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
                border: '1px solid #e2e8f0',
                cursor: 'pointer',
                transition: 'all 0.2s ease-in-out',
                width: 'calc(33.333% - 0.5rem)'
              }}
              onClick={() => setSelectedScenario(scenario.id)}
            >
              <CardHeader style={{ padding: '1rem' }}>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {scenario.name}
                </CardTitle>
              </CardHeader>
              <CardContent style={{ padding: '0 1rem 1rem 1rem' }}>
                <div style={{ backgroundColor: '#f1f5f9', borderRadius: '0.375rem', padding: '0.75rem', marginBottom: '0.75rem' }}>
                  <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0, fontStyle: 'italic' }}>
                    {scenario.headline}
                  </CardDescription>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  const scenario = availableScenarios.find(s => s.id === selectedScenario)
  const getPotentialInsights = (scenarioId: string) => {
    if (scenarioId === "1a") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a coercive pressure (coming from regulations or the contract) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing a coercive pressure?</div>
          <div>3. What is the performance difference between a team facing a coercive pressure and another one not facing?</div>
        </div>
      )
    }
    if (scenarioId === "1b") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a mimetic pressure (coming from competitors&apos; activities or industry benchmarks) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing a mimetic pressure?</div>
          <div>3. What is the performance difference between a team facing a mimetic pressure and another one not facing?</div>
          <div>4. Is there a pressure difference of facing coercive or mimetic pressure?</div>
        </div>
      )
    }
    if (scenarioId === "2a") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a normative pressure (public goods, where every firm untransparently invests for a common purpose) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing such a public goods-like pressure?</div>
          <div>3. What is the performance difference between a team facing a public goods-like pressure and another one not facing?</div>
        </div>
      )
    }
    if (scenarioId === "2b") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a normative pressure (reward pool, where every firm invests for a common purpose and returns proportionately) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing such a reward pool-like pressure?</div>
          <div>3. What is the performance difference between a team facing a reward pool-like pressure and another one not facing?</div>
          <div>4. Is there a pressure difference of facing any of the pressures?</div>
        </div>
      )
    }
    if (scenarioId === "3") {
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

  return (
    <div className="cumulative-analysis-root" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="cumulative-analysis-header" style={{ display: 'flex', alignItems: 'center', marginBottom: '1rem', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {previousScenario && (
          <Button
            variant="outline"
            onClick={() => setSelectedScenario(previousScenario.id)}
            style={{
              backgroundColor: '#ffffff',
              color: '#374151',
              border: '1px solid #e2e8f0',
              borderRadius: '0.5rem',
              padding: '0.5rem 1rem',
              fontSize: '0.875rem',
              letterSpacing: '-0.02em'
            }}
          >
            {`< Previous: ${previousScenario.name}`}
          </Button>
        )}
        {nextScenario && (
          <Button
            variant="outline"
            onClick={() => setSelectedScenario(nextScenario.id)}
            style={{
              backgroundColor: '#ffffff',
              color: '#374151',
              border: '1px solid #e2e8f0',
              borderRadius: '0.5rem',
              padding: '0.5rem 1rem',
              fontSize: '0.875rem',
              letterSpacing: '-0.02em',
              marginLeft: 'auto'
            }}
          >
            {`Next: ${nextScenario.name} >`}
          </Button>
        )}
      </div>

      {scenario && (
        <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
          <CardHeader style={{ padding: '1.5rem', textAlign: 'center' }}>
            <CardTitle style={{ fontSize: '1.5rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.75rem' }}>
              {scenario.name}
            </CardTitle>
            <CardDescription style={{ fontSize: '1rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0, fontStyle: 'italic' }}>
              {scenario.headline}
            </CardDescription>
          </CardHeader>
          <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '2rem' }}>
                <p style={{ color: '#64748b', letterSpacing: '-0.02em' }}>Loading cumulative data...</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                <div style={{ fontSize: '0.875rem', color: '#475569', letterSpacing: '-0.02em', textAlign: 'center' }}>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>
                    Round {isLongGame(selectedGameModes.length > 0 ? selectedGameModes[0] : "executive") ? (scenario.roundLong || scenario.round) : scenario.round}
                  </span>
                  <span> • </span>
                  <span style={{ fontWeight: 500 }}>Allocated Teams:</span>
                  <span style={{ marginLeft: '0.35rem' }}>
                    {(() => {
                      const teamDist = isLongGame(selectedGameModes.length > 0 ? selectedGameModes[0] : "executive")
                        ? scenario.teamDistribution?.long
                        : scenario.teamDistribution?.short
                      if (!Array.isArray(teamDist) || teamDist.length === 0) return "All Teams"
                      return teamDist.map((n: number) => `Team ${n}`).join(", ")
                    })()}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                  <div style={{ backgroundColor: '#f1f5f9', borderRadius: '0.375rem', padding: '0.85rem' }}>
                    <h4 style={{ fontSize: '0.875rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>Briefing</h4>
                    <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.65', whiteSpace: 'pre-line', margin: 0 }}>
                      {scenario.briefing}
                    </p>
                  </div>
                  <div style={{ backgroundColor: '#dde5b6', borderRadius: '0.375rem', padding: '0.85rem' }}>
                    <h4 style={{ fontSize: '0.875rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>Potential Insights</h4>
                    <div style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.65', margin: 0 }}>
                      {getPotentialInsights(scenario.id)}
                    </div>
                  </div>
                </div>

                <div className="cumulative-analysis-metric-selector" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                  {(["eco", "env", "soc"] as Metric[]).map(metric => (
                    <Button
                      key={metric}
                      variant={selectedMetric === metric ? "default" : "outline"}
                      onClick={() => setSelectedMetric(metric)}
                      style={{
                        backgroundColor: selectedMetric === metric ? '#0f172a' : '#ffffff',
                        color: selectedMetric === metric ? '#ffffff' : '#374151',
                        border: '1px solid #e2e8f0',
                        borderRadius: '0.5rem',
                        padding: '0.5rem 1rem',
                        fontSize: '0.875rem',
                        letterSpacing: '-0.02em',
                        textTransform: 'capitalize'
                      }}
                    >
                      {metric.toUpperCase()}
                    </Button>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {charts.map((chart, idx) => (
                    <Card key={idx} style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0' }}>
                      <CardContent style={{ padding: '1rem' }}>
                        {chart.type === "line" ? (
                          <LineChartComponent
                            data={chart.data}
                            metric={selectedMetric}
                            title={chart.title}
                            teamGroups={chart.teamGroups}
                            thresholdRound={
                              isLongGame(selectedGameModes.length > 0 ? selectedGameModes[0] : "executive")
                                ? (scenario.roundLong || scenario.round)
                                : scenario.round
                            }
                          />
                        ) : (
                          <BarChartComponent
                            data={chart.data}
                            metric={selectedMetric}
                            title={chart.title}
                          />
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

