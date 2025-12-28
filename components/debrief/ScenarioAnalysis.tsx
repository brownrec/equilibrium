"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import scenariosData from "@/data/scenarios.json"
import { 
  getTeamsByNumbers, 
  getBadgePathTeams, 
  getGreenwashingTeams,
  getNonBadgePathTeams,
  getBadgePathTeamsByGroup,
  getBadgePathPenalizedTeams,
  TeamRoundData
} from "@/lib/debrief-operations"
import { getScenarioTeamDistribution, getScenarioRound, getScenarioAffectedRounds } from "@/lib/game-mode-utils"
import { isLongGame } from "@/lib/game-mode-utils"
import BarChartComponent from "./BarChartComponent"
import LineChartComponent from "./LineChartComponent"

type Metric = "eco" | "env" | "soc"

export default function ScenarioAnalysis({
  scenarioId,
  gameMode,
  metric,
  gameLength,
  sessionName,
}: {
  scenarioId: string
  gameMode: string
  metric: Metric
  gameLength: number
  sessionName?: string | null
}) {
  const [scenario, setScenario] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [charts, setCharts] = useState<Array<{ type: "bar" | "line"; title: string; data: any[] }>>([])
  const [teamNames, setTeamNames] = useState<string[]>([])

  useEffect(() => {
    loadScenario()
  }, [scenarioId, gameMode, metric])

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
  }, [scenario, gameMode])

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
    const isLong = isLongGame(gameMode)
    const teamDist = getScenarioTeamDistribution(scenarioData, gameMode)
    const round = getScenarioRound(scenarioData, gameMode)
    const affectedRounds = getScenarioAffectedRounds(scenarioData, gameMode)
    const newCharts: Array<{ type: "bar" | "line"; title: string; data: any[] }> = []

    try {
      if (scenarioData.id === "1a") {
        // Scenario 1a: Coercive Pressure
        const affectedTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 2]
        
        // Within team: Rounds 1-2 VS 3-5 (short) or 3-5 (long)
        const beforeRounds = isLong ? [1, 2] : [1, 2]
        const afterRounds = isLong ? [3, 4, 5] : [3, 4, 5]
        
        const affectedTeamsData = await getTeamsByNumbers(gameMode, affectedTeams, sessionName || undefined)
        const withinTeamData = affectedTeamsData.map(team => ({
          name: team.team_name,
          "Before Scenario": getAverageMetricValue(team.stats, beforeRounds),
          "After Scenario": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (withinTeamData.length > 0) {
          newCharts.push({ type: "bar", title: "Within Team: Rounds 1-2 VS 3-5", data: withinTeamData })
        }

        // Between teams: Teams 1,2 vs affected teams
        const controlTeamsData = await getTeamsByNumbers(gameMode, controlTeams, sessionName || undefined)
        const allTeamsForComparison = [...controlTeamsData, ...affectedTeamsData]
        
        // Create line chart data
        const maxRound = isLong ? 5 : gameLength
        const lineData: any[] = []
        for (let r = 1; r <= maxRound; r++) {
          const roundData: any = { round: r }
          controlTeamsData.forEach(team => {
            roundData[`${team.team_name} (Control)`] = getMetricValue(team.stats, r)
          })
          affectedTeamsData.forEach(team => {
            roundData[`${team.team_name} (Affected)`] = getMetricValue(team.stats, r)
          })
          lineData.push(roundData)
        }
        if (lineData.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: `Between Teams: Teams 1,2 vs ${affectedTeams.join(",")}`, 
            data: lineData 
          })
        }

      } else if (scenarioData.id === "1b") {
        // Scenario 1b: Mimetic Pressure
        const affectedTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 2]
        const otherTeams = isLong ? [3, 5, 7, 9] : [3, 4]
        
        // Within team: Rounds 1-2 VS 3-5
        const beforeRounds = [1, 2]
        const afterRounds = isLong ? [3, 4, 5] : [3, 4, 5]
        
        const affectedTeamsData = await getTeamsByNumbers(gameMode, affectedTeams, sessionName || undefined)
        const withinTeamData = affectedTeamsData.map(team => ({
          name: team.team_name,
          "Before Scenario": getAverageMetricValue(team.stats, beforeRounds),
          "After Scenario": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (withinTeamData.length > 0) {
          newCharts.push({ type: "bar", title: "Within Team: Rounds 1-2 VS 3-5", data: withinTeamData })
        }

        // Between teams: Teams 1,2 vs affected teams
        const controlTeamsData = await getTeamsByNumbers(gameMode, controlTeams, sessionName || undefined)
        const allTeamsForComparison = [...controlTeamsData, ...affectedTeamsData]
        
        const maxRound = isLong ? 5 : gameLength
        const lineData1: any[] = []
        for (let r = 1; r <= maxRound; r++) {
          const roundData: any = { round: r }
          controlTeamsData.forEach(team => {
            roundData[`${team.team_name} (Control)`] = getMetricValue(team.stats, r)
          })
          affectedTeamsData.forEach(team => {
            roundData[`${team.team_name} (Affected)`] = getMetricValue(team.stats, r)
          })
          lineData1.push(roundData)
        }
        if (lineData1.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: `Between Teams: Teams 1,2 vs ${affectedTeams.join(",")}`, 
            data: lineData1 
          })
        }

        // All three: Teams 1,2 vs other teams vs affected teams
        const otherTeamsData = await getTeamsByNumbers(gameMode, otherTeams, sessionName || undefined)
        const maxRound2 = isLong ? 5 : gameLength
        const lineData2: any[] = []
        for (let r = 1; r <= maxRound2; r++) {
          const roundData: any = { round: r }
          controlTeamsData.forEach(team => {
            roundData[`${team.team_name} (Control)`] = getMetricValue(team.stats, r)
          })
          otherTeamsData.forEach(team => {
            roundData[`${team.team_name} (Other)`] = getMetricValue(team.stats, r)
          })
          affectedTeamsData.forEach(team => {
            roundData[`${team.team_name} (Affected)`] = getMetricValue(team.stats, r)
          })
          lineData2.push(roundData)
        }
        if (lineData2.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: `All Three: Teams 1,2 vs ${otherTeams.join(",")} vs ${affectedTeams.join(",")}`, 
            data: lineData2 
          })
        }

      } else if (scenarioData.id === "2a") {
        // Scenario 2a: Public Goods
        const affectedTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 2]
        
        // Within team: Rounds 1-2 VS 3-5 (short) or 9-11 (long)
        const beforeRounds = [1, 2]
        const afterRounds = isLong ? [9, 10, 11] : [3, 4, 5]
        
        const affectedTeamsData = await getTeamsByNumbers(gameMode, affectedTeams)
        const withinTeamData = affectedTeamsData.map(team => ({
          name: team.team_name,
          "Before Scenario": getAverageMetricValue(team.stats, beforeRounds),
          "After Scenario": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (withinTeamData.length > 0) {
          newCharts.push({ type: "bar", title: `Within Team: Rounds 1-2 VS ${afterRounds[0]}-${afterRounds[afterRounds.length - 1]}`, data: withinTeamData })
        }

        // Between teams: Teams 1,2 vs affected teams - Full game
        const controlTeamsData = await getTeamsByNumbers(gameMode, controlTeams)
        const lineData: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          controlTeamsData.forEach(team => {
            roundData[`${team.team_name} (Control)`] = getMetricValue(team.stats, r)
          })
          affectedTeamsData.forEach(team => {
            roundData[`${team.team_name} (Affected)`] = getMetricValue(team.stats, r)
          })
          lineData.push(roundData)
        }
        if (lineData.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: `Between Teams: Teams 1,2 vs ${affectedTeams.join(",")} - Full Game`, 
            data: lineData 
          })
        }

      } else if (scenarioData.id === "2b") {
        // Scenario 2b: Reward Pool
        const affectedTeams = Array.isArray(teamDist) ? teamDist : []
        const controlTeams = [1, 2]
        const otherTeams = isLong ? [3, 5, 7, 9] : [3, 4, 5, 6, 7, 8]
        
        // Within team: Rounds 1-2 VS 3-5 (short) or 9-11 (long)
        const beforeRounds = [1, 2]
        const afterRounds = isLong ? [9, 10, 11] : [3, 4, 5]
        
        const affectedTeamsData = await getTeamsByNumbers(gameMode, affectedTeams)
        const withinTeamData = affectedTeamsData.map(team => ({
          name: team.team_name,
          "Before Scenario": getAverageMetricValue(team.stats, beforeRounds),
          "After Scenario": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (withinTeamData.length > 0) {
          newCharts.push({ type: "bar", title: `Within Team: Rounds 1-2 VS ${afterRounds[0]}-${afterRounds[afterRounds.length - 1]}`, data: withinTeamData })
        }

        // Between teams: Teams 1,2 vs affected teams
        const controlTeamsData = await getTeamsByNumbers(gameMode, controlTeams)
        const lineData1: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          controlTeamsData.forEach(team => {
            roundData[`${team.team_name} (Control)`] = getMetricValue(team.stats, r)
          })
          affectedTeamsData.forEach(team => {
            roundData[`${team.team_name} (Affected)`] = getMetricValue(team.stats, r)
          })
          lineData1.push(roundData)
        }
        if (lineData1.length > 0) {
          newCharts.push({ 
            type: "line", 
            title: `Between Teams: Teams 1,2 vs ${affectedTeams.join(",")}`, 
            data: lineData1 
          })
        }

        // All teams comparison (if applicable)
        if (isLong) {
          const otherTeamsData = await getTeamsByNumbers(gameMode, otherTeams, sessionName || undefined)
          const lineData2: any[] = []
          for (let r = 1; r <= gameLength; r++) {
            const roundData: any = { round: r }
            controlTeamsData.forEach(team => {
              roundData[`${team.team_name} (Control)`] = getMetricValue(team.stats, r)
            })
            otherTeamsData.forEach(team => {
              roundData[`${team.team_name} (Other)`] = getMetricValue(team.stats, r)
            })
            affectedTeamsData.forEach(team => {
              roundData[`${team.team_name} (Affected)`] = getMetricValue(team.stats, r)
            })
            lineData2.push(roundData)
          }
          if (lineData2.length > 0) {
            newCharts.push({ 
              type: "line", 
              title: `All Teams: Teams 1,2 vs ${otherTeams.join(",")} vs ${affectedTeams.join(",")}`, 
              data: lineData2 
            })
          }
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
            title: "Between Teams: Teams Opt-in VS NOT - Full Game", 
            data: lineData1 
          })
        }

        // Within team (Penalized): Rounds 1-5 VS 6-8 (short) or 6-11 (long)
        const penalizedTeams = await getBadgePathPenalizedTeams(gameMode, sessionName || undefined)
        const beforeRounds = [1, 2, 3, 4, 5]
        const afterRounds = isLong ? [6, 7, 8, 9, 10, 11] : [6, 7, 8]
        
        const penalizedData = penalizedTeams.map(team => ({
          name: team.team_name,
          "Before Penalty": getAverageMetricValue(team.stats, beforeRounds),
          "After Penalty": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (penalizedData.length > 0) {
          newCharts.push({ 
            type: "bar", 
            title: `Within Team (Penalized): Rounds 1-5 VS ${afterRounds[0]}-${afterRounds[afterRounds.length - 1]}`, 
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
            title: "Between Teams Incentivised: Teams Penalised vs NOT - Full Game", 
            data: lineData2 
          })
        }

        // Part 2: Threatening vs Incentivizing
        const threateningTeams = await getBadgePathTeamsByGroup(gameMode, "threatening", sessionName || undefined)
        const incentivizingTeams = await getBadgePathTeamsByGroup(gameMode, "incentivizing", sessionName || undefined)
        
        // Within team (Threatened): Rounds 1-5 VS 6-8/6-11
        const threatenedData = threateningTeams.map(team => ({
          name: team.team_name,
          "Before Reminder": getAverageMetricValue(team.stats, beforeRounds),
          "After Reminder": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (threatenedData.length > 0) {
          newCharts.push({ 
            type: "bar", 
            title: `Within Team (Threatened): Rounds 1-5 VS ${afterRounds[0]}-${afterRounds[afterRounds.length - 1]}`, 
            data: threatenedData 
          })
        }

        // Within team (Incentivised): Rounds 1-5 VS 6-8/6-11
        const incentivizedData = incentivizingTeams.map(team => ({
          name: team.team_name,
          "Before Reminder": getAverageMetricValue(team.stats, beforeRounds),
          "After Reminder": getAverageMetricValue(team.stats, afterRounds),
        }))
        if (incentivizedData.length > 0) {
          newCharts.push({ 
            type: "bar", 
            title: `Within Team (Incentivised): Rounds 1-5 VS ${afterRounds[0]}-${afterRounds[afterRounds.length - 1]}`, 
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
            title: "Between Teams Opt-in: Teams Threatened vs Incentivised - Full Game", 
            data: lineData3 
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
            title: "All Teams: Opt-out Penalised vs Opt-in Penalised vs Opt-in Threatened vs Opt-in Incentivised - Full Game", 
            data: lineData4 
          })
        }
      }

      setCharts(newCharts)
    } catch (error) {
      console.error("Error loading chart data:", error)
    }
  }

  if (loading || !scenario) {
    return <Card><CardContent className="py-8 text-center text-slate-500">Loading scenario analysis...</CardContent></Card>
  }

  const isLong = isLongGame(gameMode)
  const teamDist = getScenarioTeamDistribution(scenario, gameMode)
  const round = getScenarioRound(scenario, gameMode)
  const affectedRounds = getScenarioAffectedRounds(scenario, gameMode)

  return (
    <div className="space-y-6">
      {/* Scenario Brief */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="font-mono text-base">{scenario.id}</Badge>
            <span className="text-2xl">{scenario.name}</span>
          </CardTitle>
          <CardDescription className="text-base mt-2">{scenario.headline}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Team Allocation Info */}
          <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
            <h4 className="font-semibold text-blue-900 mb-2">Scenario Details</h4>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="font-medium text-blue-800">Round:</span>
                <span className="ml-2 text-blue-700">{round}</span>
              </div>
              <div>
                <span className="font-medium text-blue-800">Affected Rounds:</span>
                <span className="ml-2 text-blue-700">{affectedRounds.join(", ")}</span>
              </div>
              <div className="col-span-2">
                <span className="font-medium text-blue-800">Allocated Teams:</span>
                <div className="mt-1 flex flex-wrap gap-2">
                  {Array.isArray(teamDist) && teamDist.length > 0 ? (
                    teamNames.length > 0 ? (
                      teamNames.map((name, idx) => (
                        <Badge key={idx} variant="secondary" className="bg-blue-100 text-blue-800">
                          Team {teamDist[idx]}: {name}
                        </Badge>
                      ))
                    ) : (
                      teamDist.map((num: number) => (
                        <Badge key={num} variant="secondary" className="bg-blue-100 text-blue-800">
                          Team {num}
                        </Badge>
                      ))
                    )
                  ) : (
                    <Badge variant="secondary" className="bg-blue-100 text-blue-800">All Teams</Badge>
                  )}
                </div>
              </div>
            </div>
          </div>
          
          {/* Briefing */}
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
            <h4 className="font-semibold text-slate-900 mb-2">Briefing</h4>
            <p className="text-slate-700 whitespace-pre-line">{scenario.briefing}</p>
          </div>
        </CardContent>
      </Card>

      {/* Analysis Charts */}
      {charts.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-slate-500">
            No chart data available. Make sure round stats have been recorded.
          </CardContent>
        </Card>
      ) : (
        charts.map((chart, index) => (
          <Card key={index}>
            <CardHeader>
              <CardTitle>{chart.title}</CardTitle>
              <CardDescription>
                {metric.toUpperCase()} Points Analysis
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chart.type === "bar" ? (
                <BarChartComponent data={chart.data} metric={metric} title={chart.title} />
              ) : (
                <LineChartComponent 
                  data={chart.data} 
                  metric={metric} 
                  title={chart.title}
                  maxRounds={chart.title.includes("1-5") ? 5 : undefined}
                />
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}
