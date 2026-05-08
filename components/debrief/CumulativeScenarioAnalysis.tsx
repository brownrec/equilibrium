"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  getAllSessions,
  getAggregatedTeamRoundStats,
  SessionInfo,
  TeamRoundData,
  getScenario3StrategyCohorts,
  getBalancedScenarioRoleAssignments,
  getTeamsByNumbers,
  getTeamsByNumbersAcrossUniverses,
  ScenarioRoleAssignments,
} from "@/lib/debrief-operations"
import { getGameLength, isLargeCohortGame, isLongGame } from "@/lib/game-mode-utils"
import scenariosData from "@/data/scenarios.json"
import LineChartComponent from "./LineChartComponent"
import BarChartComponent from "./BarChartComponent"
import { SCENARIO_QUESTION_TEXT } from "@/lib/scenario-copy"

type Metric = "eco" | "env" | "soc"
type StrategyProfile = "eco" | "sust" | "balanced"
type RoleNameGroup = {
  label: string
  teams: Array<{ name: string; strategy: StrategyProfile }>
}
type ScenarioTeamGroups = {
  control?: string[]
  affected?: string[]
  other?: string[]
  roleNameGroups?: RoleNameGroup[]
}
const PRESSURE_DIFFERENCE_QUESTION = "4. Is there a pressure difference of facing coercive or mimetic pressure?"
const PUBLIC_GOODS_PRESSURE_QUESTION = "Is there a pressure difference of facing any of the pressures?"
const REWARD_POOLING_BENCHMARKING_QUESTION =
  "What is the difference between active (Reward Pooling) vs passive (Mimetic) benchmarking?"

function getScenarioRoleNumbers(
  scenarioId: string,
  assignments: ScenarioRoleAssignments,
  fallback: number[]
): number[] {
  if (scenarioId === "1a") return assignments.coercive.length ? assignments.coercive : fallback
  if (scenarioId === "1b") return assignments.mimetic.length ? assignments.mimetic : fallback
  if (scenarioId === "2a") return assignments.publicGoods.length ? assignments.publicGoods : fallback
  if (scenarioId === "2b") return assignments.rewardPooling.length ? assignments.rewardPooling : fallback
  return fallback
}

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
  const [charts, setCharts] = useState<Array<{ type: "line" | "bar"; title: string; data: any[]; questionBoxText?: string; teamGroups?: ScenarioTeamGroups }>>([])
  const [loading, setLoading] = useState(false)

  const availableScenarios = (scenariosData as any[]).filter(scenario => scenario.id !== "3-badge")
  const orderedScenarioIds = ["1a", "1b", "2b", "2a", "3"]
  const orderedScenarios = orderedScenarioIds
    .map((scenarioId) => availableScenarios.find((scenario: any) => scenario.id === scenarioId))
    .filter(Boolean) as any[]
  const selectedScenarioIndex = selectedScenario
    ? orderedScenarios.findIndex((scenario) => scenario.id === selectedScenario)
    : -1
  const previousScenario = selectedScenarioIndex > 0 ? orderedScenarios[selectedScenarioIndex - 1] : null
  const nextScenario =
    selectedScenarioIndex >= 0 && selectedScenarioIndex < orderedScenarios.length - 1
      ? orderedScenarios[selectedScenarioIndex + 1]
      : null

  const loadChartData = async (scenarioData: any) => {
    setLoading(true)
    try {
      const newCharts: Array<{ type: "line" | "bar"; title: string; data: any[]; questionBoxText?: string; teamGroups?: ScenarioTeamGroups }> = []
      
      // Determine game mode from selected sessions (use first session's game mode or default)
      const gameMode = selectedGameModes.length > 0 ? selectedGameModes[0] : "executive"
      const isLong = isLongGame(gameMode)
      const gameLength = getGameLength(gameMode)
      const teamDist = isLong ? scenarioData.teamDistribution?.long : scenarioData.teamDistribution?.short
      const fallbackTeamDist = Array.isArray(teamDist) ? teamDist : []
      const assignmentSession = selectedSessions[0] || null
      const roleAssignments = await getBalancedScenarioRoleAssignments(gameMode, assignmentSession)
      const useUniversePositions = isLargeCohortGame(gameMode)

      const getTeamStrategyProfile = (team: TeamRoundData): StrategyProfile => {
        const latestStat = [...team.stats].sort((a, b) => b.round - a.round)[0]
        if (!latestStat) return "balanced"
        const eco = latestStat.eco_points || 0
        const env = latestStat.env_points || 0
        const soc = latestStat.soc_points || 0
        if (eco >= env && eco >= soc) return "eco"
        if ((env + soc) > eco) return "sust"
        return "balanced"
      }

      const getRoleNameGroup = async (label: string, teamNumbers: number[]): Promise<RoleNameGroup> => {
        if (!assignmentSession) {
          return { label, teams: [] }
        }
        const teams = useUniversePositions
          ? await getTeamsByNumbersAcrossUniverses(gameMode, teamNumbers, assignmentSession)
          : await getTeamsByNumbers(gameMode, teamNumbers, undefined, assignmentSession)
        return {
          label,
          teams: teams.map((team) => ({
            name: team.team_name || "Unknown",
            strategy: getTeamStrategyProfile(team),
          })),
        }
      }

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
        const affectedTeams = getScenarioRoleNumbers("1a", roleAssignments, fallbackTeamDist)
        const controlTeams = roleAssignments.control.length ? roleAssignments.control : [1, 6]
        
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
              affected: ["Coercive Teams"],
              roleNameGroups: [
                await getRoleNameGroup("Control Teams", controlTeams),
                await getRoleNameGroup("Coercive Teams", affectedTeams),
              ],
            }
          })
        }
      } else if (scenarioData.id === "1b") {
        // Mimetic Pressure
        const mimeticTeams = getScenarioRoleNumbers("1b", roleAssignments, fallbackTeamDist)
        const controlTeams = roleAssignments.control.length ? roleAssignments.control : [1, 6]
        const coerciveTeams = roleAssignments.coercive.length ? roleAssignments.coercive : [2, 7]
        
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
            teamGroups: {
              control: ["Control Teams"],
              affected: ["Mimetic Teams"],
              roleNameGroups: [
                await getRoleNameGroup("Control Teams", controlTeams),
                await getRoleNameGroup("Mimetic Teams", mimeticTeams),
              ],
            }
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
            questionBoxText: PRESSURE_DIFFERENCE_QUESTION,
            teamGroups: {
              control: ["Control Teams"],
              other: ["Coercive Teams"],
              affected: ["Mimetic Teams"],
              roleNameGroups: [
                await getRoleNameGroup("Control Teams", controlTeams),
                await getRoleNameGroup("Coercive Teams", coerciveTeams),
                await getRoleNameGroup("Mimetic Teams", mimeticTeams),
              ],
            }
          })
        }
      } else if (scenarioData.id === "2a") {
        // Public Goods
        const publicGoodsTeams = getScenarioRoleNumbers("2a", roleAssignments, fallbackTeamDist)
        const controlTeams = roleAssignments.control.length ? roleAssignments.control : [1, 6]
        const coerciveTeams = roleAssignments.coercive.length ? roleAssignments.coercive : [2, 7]
        const mimeticTeams = roleAssignments.mimetic.length ? roleAssignments.mimetic : [3, 8]
        const rewardPoolingTeams = roleAssignments.rewardPooling.length ? roleAssignments.rewardPooling : [5, 10]
        
        const controlGroup = await getAggregatedTeamRoundStats(controlTeams, selectedSessions, "Control Teams")
        const publicGoodsGroup = await getAggregatedTeamRoundStats(publicGoodsTeams, selectedSessions, "Public Goods Teams")
        const coerciveGroup = await getAggregatedTeamRoundStats(coerciveTeams, selectedSessions, "Coercive Teams")
        const mimeticGroup = await getAggregatedTeamRoundStats(mimeticTeams, selectedSessions, "Mimetic Teams")
        const rewardPoolingGroup = await getAggregatedTeamRoundStats(rewardPoolingTeams, selectedSessions, "Reward Pooling Teams")
        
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
            teamGroups: {
              control: ["Control Teams"],
              affected: ["Public Goods Teams"],
              roleNameGroups: [
                await getRoleNameGroup("Control Teams", controlTeams),
                await getRoleNameGroup("Public Goods Teams", publicGoodsTeams),
              ],
            }
          })
        }

        const allGroupsData: any[] = []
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
          allGroupsData.push(roundData)
        }
        if (allGroupsData.length > 0) {
          newCharts.push({
            type: "line",
            title: "All Groups: Control vs Coercive vs Mimetic vs Public Goods vs Reward Pooling",
            data: allGroupsData,
            questionBoxText: PUBLIC_GOODS_PRESSURE_QUESTION,
            teamGroups: {
              control: ["Control Teams"],
              other: ["Coercive Teams", "Mimetic Teams", "Public Goods Teams", "Reward Pooling Teams"],
              roleNameGroups: [
                await getRoleNameGroup("Control Teams", controlTeams),
                await getRoleNameGroup("Coercive Teams", coerciveTeams),
                await getRoleNameGroup("Mimetic Teams", mimeticTeams),
                await getRoleNameGroup("Public Goods Teams", publicGoodsTeams),
                await getRoleNameGroup("Reward Pooling Teams", rewardPoolingTeams),
              ],
            },
          })
        }
      } else if (scenarioData.id === "2b") {
        // Reward Pooling
        const rewardPoolingTeams = getScenarioRoleNumbers("2b", roleAssignments, fallbackTeamDist)
        const controlTeams = roleAssignments.control.length ? roleAssignments.control : [1, 6]
        const mimeticTeams = roleAssignments.mimetic.length ? roleAssignments.mimetic : [3, 8]
        
        const controlGroup = await getAggregatedTeamRoundStats(controlTeams, selectedSessions, "Control Teams")
        const rewardPoolingGroup = await getAggregatedTeamRoundStats(rewardPoolingTeams, selectedSessions, "Reward Pooling Teams")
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
            teamGroups: {
              control: ["Control Teams"],
              affected: ["Reward Pooling Teams"],
              roleNameGroups: [
                await getRoleNameGroup("Control Teams", controlTeams),
                await getRoleNameGroup("Reward Pooling Teams", rewardPoolingTeams),
              ],
            }
          })
        }
        
        // Graph 2: Mimetic teams vs Reward Pooling vs Control teams
        const lineData2: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          const roundData: any = { round: r }
          roundData["Control Teams"] = controlGroup ? getMetricValue(controlGroup.stats, r) : 0
          roundData["Mimetic Teams"] = mimeticGroup ? getMetricValue(mimeticGroup.stats, r) : 0
          roundData["Reward Pooling Teams"] = rewardPoolingGroup ? getMetricValue(rewardPoolingGroup.stats, r) : 0
          roundData["Control Teams__total"] = controlGroup ? getTotalPointsValue(controlGroup.stats, r) : 0
          roundData["Mimetic Teams__total"] = mimeticGroup ? getTotalPointsValue(mimeticGroup.stats, r) : 0
          roundData["Reward Pooling Teams__total"] = rewardPoolingGroup ? getTotalPointsValue(rewardPoolingGroup.stats, r) : 0
          lineData2.push(roundData)
        }
        if (lineData2.length > 0) {
          newCharts.push({
            type: "line",
            title: "Mimetic Teams vs Reward Pooling vs Control Teams",
            data: lineData2,
            questionBoxText: REWARD_POOLING_BENCHMARKING_QUESTION,
            teamGroups: {
              control: ["Control Teams"],
              other: ["Mimetic Teams"],
              affected: ["Reward Pooling Teams"],
              roleNameGroups: [
                await getRoleNameGroup("Control Teams", controlTeams),
                await getRoleNameGroup("Mimetic Teams", mimeticTeams),
                await getRoleNameGroup("Reward Pooling Teams", rewardPoolingTeams),
              ],
            }
          })
        }
      } else if (scenarioData.id === "3") {
        const allEcoTeams: TeamRoundData[] = []
        const allSustTeams: TeamRoundData[] = []
        const allBalancedTeams: TeamRoundData[] = []
        const allSustPenalized: TeamRoundData[] = []
        const allSustNonPenalized: TeamRoundData[] = []
        const allBalancedPenalized: TeamRoundData[] = []
        const allBalancedNonPenalized: TeamRoundData[] = []
        const allSustThreatened: TeamRoundData[] = []
        const allSustIncentivized: TeamRoundData[] = []
        const allBalancedThreatened: TeamRoundData[] = []
        const allBalancedIncentivized: TeamRoundData[] = []

        for (const sessionName of selectedSessions) {
          const candidateModes = selectedGameModes.length > 0 ? selectedGameModes : ["executive"]
          let cohortsLoaded = false
          for (const sessionGameMode of candidateModes) {
            const cohorts = await getScenario3StrategyCohorts(sessionGameMode, sessionName)
            const hasData = (
              cohorts.eco.length +
              cohorts.sust.length +
              cohorts.balanced.length +
              cohorts.sustPenalized.length +
              cohorts.balancedPenalized.length
            ) > 0
            if (!hasData) continue
            cohortsLoaded = true
            allEcoTeams.push(...cohorts.eco)
            allSustTeams.push(...cohorts.sust)
            allBalancedTeams.push(...cohorts.balanced)
            allSustPenalized.push(...cohorts.sustPenalized)
            allSustNonPenalized.push(...cohorts.sustNonPenalized)
            allBalancedPenalized.push(...cohorts.balancedPenalized)
            allBalancedNonPenalized.push(...cohorts.balancedNonPenalized)
            allSustThreatened.push(...cohorts.sustThreatened)
            allSustIncentivized.push(...cohorts.sustIncentivized)
            allBalancedThreatened.push(...cohorts.balancedThreatened)
            allBalancedIncentivized.push(...cohorts.balancedIncentivized)
            break
          }
          if (!cohortsLoaded) continue
        }

        const aggregateStats = (teams: TeamRoundData[], round: number): number => {
          if (teams.length === 0) return 0
          const total = teams.reduce((sum, team) => {
            const roundStat = team.stats.find((s) => s.round === round)
            if (!roundStat) return sum
            const metricKey = `${selectedMetric}_points` as keyof typeof roundStat
            return sum + (roundStat[metricKey] || 0)
          }, 0)
          return total / teams.length
        }
        const aggregateTotalPoints = (teams: TeamRoundData[], round: number): number => {
          if (teams.length === 0) return 0
          const total = teams.reduce((sum, team) => {
            const roundStat = team.stats.find((s) => s.round === round)
            if (!roundStat) return sum
            return sum + ((roundStat.eco_points || 0) + (roundStat.env_points || 0) + (roundStat.soc_points || 0))
          }, 0)
          return total / teams.length
        }

        const lineData1: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          lineData1.push({
            round: r,
            "ECO Teams (Avg)": aggregateStats(allEcoTeams, r),
            "SUST Teams (Avg)": aggregateStats(allSustTeams, r),
            "BALANCED Teams (Avg)": aggregateStats(allBalancedTeams, r),
            "ECO Teams (Avg)__total": aggregateTotalPoints(allEcoTeams, r),
            "SUST Teams (Avg)__total": aggregateTotalPoints(allSustTeams, r),
            "BALANCED Teams (Avg)__total": aggregateTotalPoints(allBalancedTeams, r),
          })
        }
        newCharts.push({
          type: "line",
          title: "Team strategies",
          data: lineData1,
          teamGroups: { control: ["ECO Teams (Avg)"], affected: ["SUST Teams (Avg)", "BALANCED Teams (Avg)"] },
        })

        const lineDataPenalties: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          lineDataPenalties.push({
            round: r,
            "Penalized SUST Teams (Avg)": aggregateStats(allSustPenalized, r),
            "Non-Penalized SUST Teams (Avg)": aggregateStats(allSustNonPenalized, r),
            "Penalized BALANCED Teams (Avg)": aggregateStats(allBalancedPenalized, r),
            "Non-Penalized BALANCED Teams (Avg)": aggregateStats(allBalancedNonPenalized, r),
            "Penalized SUST Teams (Avg)__total": aggregateTotalPoints(allSustPenalized, r),
            "Non-Penalized SUST Teams (Avg)__total": aggregateTotalPoints(allSustNonPenalized, r),
            "Penalized BALANCED Teams (Avg)__total": aggregateTotalPoints(allBalancedPenalized, r),
            "Non-Penalized BALANCED Teams (Avg)__total": aggregateTotalPoints(allBalancedNonPenalized, r),
          })
        }

        const lineData3: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          lineData3.push({
            round: r,
            "Threatened SUST Teams (Avg)": aggregateStats(allSustThreatened, r),
            "Incentivized SUST Teams (Avg)": aggregateStats(allSustIncentivized, r),
            "Threatened BALANCED Teams (Avg)": aggregateStats(allBalancedThreatened, r),
            "Incentivized BALANCED Teams (Avg)": aggregateStats(allBalancedIncentivized, r),
            "Threatened SUST Teams (Avg)__total": aggregateTotalPoints(allSustThreatened, r),
            "Incentivized SUST Teams (Avg)__total": aggregateTotalPoints(allSustIncentivized, r),
            "Threatened BALANCED Teams (Avg)__total": aggregateTotalPoints(allBalancedThreatened, r),
            "Incentivized BALANCED Teams (Avg)__total": aggregateTotalPoints(allBalancedIncentivized, r),
          })
        }
        newCharts.push({
          type: "line",
          title: "Threat vs Incentive",
          data: lineData3,
          teamGroups: {
            affected: [
              "Threatened SUST Teams (Avg)",
              "Incentivized SUST Teams (Avg)",
              "Threatened BALANCED Teams (Avg)",
              "Incentivized BALANCED Teams (Avg)",
            ],
          },
        })

        newCharts.push({
          type: "line",
          title: "Penalties",
          data: lineDataPenalties,
          teamGroups: {
            affected: [
              "Penalized SUST Teams (Avg)",
              "Non-Penalized SUST Teams (Avg)",
              "Penalized BALANCED Teams (Avg)",
              "Non-Penalized BALANCED Teams (Avg)",
            ],
          },
        })

        const lineData4: any[] = []
        for (let r = 1; r <= gameLength; r++) {
          lineData4.push({
            round: r,
            "ECO Teams (Avg)": aggregateStats(allEcoTeams, r),
            "SUST Penalized (Avg)": aggregateStats(allSustPenalized, r),
            "SUST Threatened (Avg)": aggregateStats(allSustThreatened, r),
            "SUST Incentivized (Avg)": aggregateStats(allSustIncentivized, r),
            "BALANCED Penalized (Avg)": aggregateStats(allBalancedPenalized, r),
            "BALANCED Threatened (Avg)": aggregateStats(allBalancedThreatened, r),
            "BALANCED Incentivized (Avg)": aggregateStats(allBalancedIncentivized, r),
            "ECO Teams (Avg)__total": aggregateTotalPoints(allEcoTeams, r),
            "SUST Penalized (Avg)__total": aggregateTotalPoints(allSustPenalized, r),
            "SUST Threatened (Avg)__total": aggregateTotalPoints(allSustThreatened, r),
            "SUST Incentivized (Avg)__total": aggregateTotalPoints(allSustIncentivized, r),
            "BALANCED Penalized (Avg)__total": aggregateTotalPoints(allBalancedPenalized, r),
            "BALANCED Threatened (Avg)__total": aggregateTotalPoints(allBalancedThreatened, r),
            "BALANCED Incentivized (Avg)__total": aggregateTotalPoints(allBalancedIncentivized, r),
          })
        }
        newCharts.push({
          type: "line",
          title: "Altogether",
          data: lineData4,
          teamGroups: {
            control: ["ECO Teams (Avg)"],
            affected: [
              "SUST Penalized (Avg)",
              "SUST Threatened (Avg)",
              "SUST Incentivized (Avg)",
              "BALANCED Penalized (Avg)",
              "BALANCED Threatened (Avg)",
              "BALANCED Incentivized (Avg)",
            ],
          },
        })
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
        {orderedScenarios.map((scenario: any, index: number) => (
          <Card
            key={scenario.id}
            className="cumulative-scenario-card"
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '0.5rem',
              boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
              border: '1px solid #e2e8f0',
              cursor: 'pointer',
              transition: 'all 0.2s ease-in-out'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.boxShadow = '0 1px 3px 0 rgba(0, 0, 0, 0.1)'
            }}
            onClick={() => setSelectedScenario(scenario.id)}
          >
            <CardHeader style={{ padding: '1rem 1.25rem' }}>
              <CardTitle style={{ fontSize: '1rem', fontWeight: '400', color: '#0f172a', letterSpacing: '-0.02em', lineHeight: '1.45', margin: 0 }}>
                {`${index + 1}. ${SCENARIO_QUESTION_TEXT[scenario.id] || scenario.headline}`}
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
    )
  }

  const scenario = orderedScenarios.find(s => s.id === selectedScenario)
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
          <div>4. Is there a pressure difference of facing any of the pressures?</div>
        </div>
      )
    }
    if (scenarioId === "2b") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>1. How does a normative pressure (reward pool, where every firm invests for a common purpose and returns proportionately) impact of the ECO/ENV/SOC performance of a team?</div>
          <div>2. How does the performance of a team changes after facing such a reward pool-like pressure?</div>
          <div>3. What is the performance difference between a team facing a reward pool-like pressure and another one not facing?</div>
          <div>4. What is the difference between active (Reward Pooling) vs passive (Mimetic) benchmarking?</div>
        </div>
      )
    }
    if (scenarioId === "3") {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ fontWeight: 600 }}>Threat/Incentive</div>
          <div>1. If a team mentions sustainability-dominant strategy at the beginning...</div>
          <div>2. How does the performance of a sustainability-dominant team changes after facing threat via media pressure?</div>
          <div>3. How does the performance of sustainability-dominant team changes after seeing an incentive via media?</div>
          <div>4. What is the performance difference between a economically-dominant, balanced, sustainability-dominant when penalised, threatened or incentivised?</div>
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
                        {chart.questionBoxText && (
                          <div style={{ display: "flex", justifyContent: "center", marginBottom: "0.75rem" }}>
                            <div
                              style={{
                                backgroundColor: "#dde5b6",
                                borderRadius: "0.375rem",
                                padding: "0.65rem 0.9rem",
                                width: "fit-content",
                                maxWidth: "100%",
                              }}
                            >
                              <p
                                style={{
                                  margin: 0,
                                  fontSize: "0.95rem",
                                  color: "#334155",
                                  letterSpacing: "-0.02em",
                                  lineHeight: 1.45,
                                  textAlign: "center",
                                }}
                              >
                                {chart.questionBoxText}
                              </p>
                            </div>
                          </div>
                        )}
                        {chart.type === "line" ? (
                          <LineChartComponent
                            data={chart.data}
                            metric={selectedMetric}
                            title={chart.title}
                            maxRounds={
                              !isLongGame(selectedGameModes.length > 0 ? selectedGameModes[0] : "executive") && scenario.id !== "3"
                                ? 6
                                : undefined
                            }
                            teamGroups={chart.teamGroups}
                            thresholdRound={
                              isLongGame(selectedGameModes.length > 0 ? selectedGameModes[0] : "executive")
                                ? (scenario.roundLong || scenario.round)
                                : scenario.round
                            }
                            showThresholdGuides={!(scenario.id === "3" && chart.title === "Team strategies")}
                            showTooltip={!(scenario.id === "3" && chart.title === "Team strategies")}
                            showControlRoundsColumn={scenario.id === "3" && chart.title !== "Team strategies"}
                            controlThresholdRound={scenario.id === "3" && chart.title !== "Team strategies" ? 2 : undefined}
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

