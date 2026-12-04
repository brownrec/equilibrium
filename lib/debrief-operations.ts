// Debrief operations for fetching historical data

import { supabase } from "./supabase"
import { getAllTeams, getTeamWonOrders, getBadgePathStatus, getAllBadgePathTeams, detectGreenwashingTeams, TeamData, getTeamStrategyProfile, selectWithStrategyProfileFallback, getGameStateRow, parseGamePhaseMeta } from "./team-operations"
import {
  ScenarioRole,
  ScenarioRoleAssignments as RoleAssignments,
  resolveSessionRoleMap,
  roleMapToAssignments,
  teamDominanceFromPoints as dominanceFromPoints,
  teamDominanceFromProfileOrPoints as dominanceFromProfileOrPoints,
} from "./scenario-roles"
import investmentsData from "@/data/investments.json"
import ordersData from "@/data/orders.json"
import {
  createEmptyCategoryCounts,
  getInvestmentCategory,
  getOrderCategory,
  SustainabilityCategory,
} from "./category-utils"

export type RoundStats = {
  round: number
  credits: number
  eco_points: number
  env_points: number
  soc_points: number
  orders_won: number
}

export type TeamRoundData = {
  team_id: string
  team_name: string
  universe?: string | null
  strategy_profile?: "eco" | "sust" | "balanced" | null
  stats: RoundStats[]
}

export type CategoryTrendPoint = {
  round: number
  eco: number
  env: number
  soc: number
  balanced: number
}

export type TrendsAnalysisData = {
  investmentTrend: Record<"eco" | "sust" | "balanced", CategoryTrendPoint[]>
  bidTrend: Record<"eco" | "sust" | "balanced", CategoryTrendPoint[]>
}

export const STRATEGY_COLORS = {
  eco: "#edae49",
  sust: "#16a34a",
  balanced: "#f97316",
} as const

type TrendStrategy = "eco" | "env" | "soc" | "balanced"

const DEBRIEF_TEAM_SELECT_COLUMNS = [
  "id",
  "team_name",
  "strategy_profile",
  "session_notes",
  "credits",
  "eco_points",
  "env_points",
  "soc_points",
  "current_round",
  "game_mode",
  "universe",
  "session_name",
  "created_at",
].join(", ")

const TEAM_ROUND_STATS_SELECT_COLUMNS = "team_id, round, credits, eco_points, env_points, soc_points, orders_won"

// The debrief screens ask for the same team lists and round statistics many times
// while building one page. Identical requests made within a few seconds share one
// database round-trip, so the charts load quickly and always from the same data.
const DEBRIEF_CACHE_TTL_MS = 8000
const debriefCache = new Map<string, { at: number; value: Promise<unknown> }>()
function cachedDebriefRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = debriefCache.get(key)
  if (hit && now - hit.at < DEBRIEF_CACHE_TTL_MS) return hit.value as Promise<T>
  const value = load().catch((error) => {
    debriefCache.delete(key)
    throw error
  })
  debriefCache.set(key, { at: now, value })
  if (debriefCache.size > 200) {
    debriefCache.forEach((entry, entryKey) => {
      if (now - entry.at >= DEBRIEF_CACHE_TTL_MS) debriefCache.delete(entryKey)
    })
  }
  return value
}

const chunkIds = (ids: string[], size = 60): string[][] => {
  const chunks: string[][] = []
  for (let index = 0; index < ids.length; index += size) chunks.push(ids.slice(index, index + size))
  return chunks
}

export function normalizeStrategyProfile(rawProfile: unknown): "eco" | "sust" | "balanced" | null {
  const profile = String(rawProfile || "").trim().toLowerCase()
  if (!profile) return null

  if (profile === "sust" || profile.includes("sust") || profile.includes("sustain")) {
    return "sust"
  }
  if (profile === "balanced" || profile.includes("balanc") || profile === "bal") {
    return "balanced"
  }
  if (profile === "eco" || profile.includes("eco") || profile.includes("econom") || profile.includes("environmentalist")) {
    return "eco"
  }
  return null
}

function resolveTrendStrategy(team: TeamData): TrendStrategy | null {
  const persisted = getTeamStrategyProfile(team)
  if (persisted === "eco") return "eco"
  if (persisted === "sust") return "env"
  if (persisted === "balanced") return "balanced"
  return null
}

export async function getDebriefScopedTeams(
  gameMode?: string,
  universe?: string,
  sessionName?: string | null
): Promise<TeamData[]> {
  const scopedSession = String(sessionName || "").trim()
  if (!scopedSession) return []

  const teams = await cachedDebriefRequest(`teams:${scopedSession}:${gameMode || ""}:${universe || ""}`, async () => {
    const { data, error } = await selectWithStrategyProfileFallback<any[]>(DEBRIEF_TEAM_SELECT_COLUMNS, (columns) => {
      let query = supabase.from("teams").select(columns).eq("session_name", scopedSession)
      if (gameMode) {
        query = query.eq("game_mode", gameMode)
      }
      if (universe && universe !== "all") {
        query = query.eq("universe", universe)
      }
      return query.order("created_at", { ascending: true }).order("id", { ascending: true })
    })
    if (error || !data) {
      console.error("getDebriefScopedTeams - failed to load teams:", error)
      throw new Error("Could not load the session's teams")
    }
    return data as unknown as TeamData[]
  }).catch(() => [] as TeamData[])
  // Callers sort the list in place: hand each of them their own copy.
  return teams.map((team) => ({ ...team }))
}

const getTeamsForSessionAwareAnalytics = async (
  gameMode?: string,
  universe?: string,
  sessionName?: string | null
): Promise<TeamData[]> => {
  const scopedSession = String(sessionName || "").trim()
  if (scopedSession) {
    return getDebriefScopedTeams(gameMode, universe, scopedSession)
  }
  return getAllTeams(gameMode, universe, sessionName)
}

// Record team stats for a round (should be called after each round ends)
export async function recordRoundStats(teamId: string, round: number): Promise<boolean> {
  try {
    // Get current team stats
    const { data: team, error: teamError } = await supabase
      .from("teams")
      .select("credits, eco_points, env_points, soc_points")
      .eq("id", teamId)
      .single()

    if (teamError || !team) {
      console.error("Error fetching team stats:", teamError)
      return false
    }

    // Get orders won this round
    const wonOrders = await getTeamWonOrders(teamId)
    const ordersWonThisRound = wonOrders.filter(w => w.round === round).length

    // Record stats
    const { error } = await supabase
      .from("team_round_stats")
      .upsert({
        team_id: teamId,
        round: round,
        credits: team.credits,
        eco_points: team.eco_points,
        env_points: team.env_points,
        soc_points: team.soc_points,
        orders_won: ordersWonThisRound,
      }, {
        onConflict: "team_id,round"
      })

    if (error) {
      console.error("Error recording round stats:", error)
      return false
    }

    return true
  } catch (error) {
    console.error("Error in recordRoundStats:", error)
    return false
  }
}

// Get all round stats for a team
export async function getTeamRoundStats(teamId: string): Promise<RoundStats[]> {
  const { data, error } = await supabase
    .from("team_round_stats")
    .select("round, credits, eco_points, env_points, soc_points, orders_won")
    .eq("team_id", teamId)
    .order("round", { ascending: true })

  if (error || !data) {
    return []
  }

  return data.map(r => ({
    round: r.round,
    credits: r.credits,
    eco_points: r.eco_points,
    env_points: r.env_points,
    soc_points: r.soc_points,
    orders_won: r.orders_won || 0,
  }))
}

// Get round stats for multiple teams
export async function getTeamsRoundStats(teamIds: string[]): Promise<TeamRoundData[]> {
  if (teamIds.length === 0) return []
  const uniqueIds = Array.from(new Set(teamIds.map((id) => String(id))))
  const loaded = await cachedDebriefRequest(`stats:${[...uniqueIds].sort().join(",")}`, () =>
    loadTeamsRoundStats(uniqueIds)
  ).catch(() => [] as TeamRoundData[])
  return loaded.map((team) => ({ ...team, stats: team.stats.map((stat) => ({ ...stat })) }))
}

async function loadTeamsRoundStats(teamIds: string[]): Promise<TeamRoundData[]> {
  // Team details (name, universe, declared strategy) are read once per team instead of
  // being repeated on every statistics row.
  const teamRows: any[] = []
  const statRows: any[] = []
  for (const ids of chunkIds(teamIds)) {
    const teamsResult = await selectWithStrategyProfileFallback<any[]>(
      "id, team_name, universe, strategy_profile, session_notes, credits, eco_points, env_points, soc_points, current_round",
      (columns) => supabase.from("teams").select(columns).in("id", ids)
    )
    if (teamsResult.error || !teamsResult.data) {
      console.error("getTeamsRoundStats - failed to load teams:", teamsResult.error)
      throw new Error("Could not load teams for round statistics")
    }
    teamRows.push(...teamsResult.data)

    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("team_round_stats")
        .select(TEAM_ROUND_STATS_SELECT_COLUMNS)
        .in("team_id", ids)
        .order("round", { ascending: true })
        .order("team_id", { ascending: true })
        .range(from, from + 999)
      if (error || !data) {
        console.error("getTeamsRoundStats - failed to load round stats:", error)
        throw new Error("Could not load round statistics")
      }
      statRows.push(...data)
      if (data.length < 1000) break
    }
  }

  const teamRowById = new Map(teamRows.map((row) => [String(row.id), row]))

  if (statRows.length > 0) {
    const teamsMap = new Map<string, TeamRoundData>()
    statRows.forEach((row) => {
      const teamId = String(row.team_id)
      if (!teamsMap.has(teamId)) {
        const teamRow = teamRowById.get(teamId)
        teamsMap.set(teamId, {
          team_id: teamId,
          team_name: teamRow?.team_name || "Unknown",
          universe: teamRow?.universe || null,
          strategy_profile: (teamRow && getTeamStrategyProfile(teamRow)) || null,
          stats: [],
        })
      }
      teamsMap.get(teamId)!.stats.push({
        round: Number(row.round),
        credits: Number(row.credits || 0),
        eco_points: Number(row.eco_points || 0),
        env_points: Number(row.env_points || 0),
        soc_points: Number(row.soc_points || 0),
        orders_won: Number(row.orders_won || 0),
      })
    })
    return Array.from(teamsMap.values())
  }

  // Legacy-session fallback: if no per-round snapshots exist, use current team totals
  // as a flat per-round series so scenario charts can still show role averages.
  return teamRows.map((teamRow) => {
    const roundLimitRaw = Number(teamRow.current_round)
    const roundLimit = Number.isFinite(roundLimitRaw) ? Math.max(1, Math.floor(roundLimitRaw)) : 1
    const syntheticStats: RoundStats[] = Array.from({ length: roundLimit }, (_, index) => ({
      round: index + 1,
      credits: Number(teamRow.credits || 0),
      eco_points: Number(teamRow.eco_points || 0),
      env_points: Number(teamRow.env_points || 0),
      soc_points: Number(teamRow.soc_points || 0),
      orders_won: 0,
    }))
    return {
      team_id: String(teamRow.id),
      team_name: String(teamRow.team_name || "Unknown"),
      universe: teamRow.universe ? String(teamRow.universe) : null,
      strategy_profile: getTeamStrategyProfile(teamRow) || null,
      stats: syntheticStats,
    }
  })
}

// Get teams by team numbers (for scenario analysis)
export async function getTeamsByNumbers(
  gameMode: string,
  teamNumbers: number[],
  universe?: string,
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, universe, sessionName)
  // Same order as the role numbers: registration time, then id.
  const sortedTeams = allTeams.sort((a, b) => {
    const delta = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    return delta !== 0 ? delta : String(a.id).localeCompare(String(b.id))
  })
  
  const selectedTeams = teamNumbers
    .map(num => sortedTeams[num - 1])
    .filter(t => t !== undefined)
  
  if (selectedTeams.length === 0) return []
  
  const teamIds = selectedTeams.map(t => t.id)
  const roundStats = await getTeamsRoundStats(teamIds)
  const roundStatsById = new Map(roundStats.map((stat) => [stat.team_id, stat]))
  const originalTeamById = new Map(selectedTeams.map((team) => [team.id, team]))
  return teamIds.map((teamId) => {
    const stat = roundStatsById.get(teamId)
    const originalTeam = originalTeamById.get(teamId)
    if (!originalTeam) {
      return {
        team_id: teamId,
        team_name: "Unknown",
        universe: null,
        strategy_profile: null,
        stats: [],
      }
    }
    if (!stat) {
      return {
        team_id: teamId,
        team_name: originalTeam.team_name || "Unknown",
        universe: originalTeam.universe ?? null,
        strategy_profile: getTeamStrategyProfile(originalTeam) || null,
        stats: [],
      }
    }
    return {
      ...stat,
      team_name: stat.team_name || originalTeam.team_name || "Unknown",
      strategy_profile: stat.strategy_profile || getTeamStrategyProfile(originalTeam) || null,
    }
  })
}

// Get all teams at selected positions across every universe (large cohort games).
// Example: [2,7] returns position-2 and position-7 teams from universe A, B, C...
export async function getTeamsByNumbersAcrossUniverses(
  gameMode: string,
  teamNumbers: number[],
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, "all", sessionName)
  if (allTeams.length === 0) return []

  const teamsByUniverse: Record<string, TeamData[]> = {}
  allTeams.forEach((team) => {
    const universeKey = team.universe || "Unassigned"
    if (!teamsByUniverse[universeKey]) {
      teamsByUniverse[universeKey] = []
    }
    teamsByUniverse[universeKey].push(team)
  })

  const selectedTeams: TeamData[] = []
  Object.values(teamsByUniverse).forEach((universeTeams) => {
    const sortedUniverseTeams = universeTeams.sort(
      (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    )
    teamNumbers.forEach((num) => {
      const team = sortedUniverseTeams[num - 1]
      if (team) selectedTeams.push(team)
    })
  })

  if (selectedTeams.length === 0) return []

  const teamIds = selectedTeams.map((t) => t.id)
  const roundStats = await getTeamsRoundStats(teamIds)
  const roundStatsById = new Map(roundStats.map((stat) => [stat.team_id, stat]))
  const originalTeamById = new Map(selectedTeams.map((team) => [team.id, team]))
  return teamIds.map((teamId) => {
    const stat = roundStatsById.get(teamId)
    const originalTeam = originalTeamById.get(teamId)
    if (!originalTeam) {
      return {
        team_id: teamId,
        team_name: "Unknown",
        universe: null,
        strategy_profile: null,
        stats: [],
      }
    }
    if (!stat) {
      return {
        team_id: teamId,
        team_name: originalTeam.team_name || "Unknown",
        universe: originalTeam.universe ?? null,
        strategy_profile: getTeamStrategyProfile(originalTeam) || null,
        stats: [],
      }
    }
    return {
      ...stat,
      team_name: stat.team_name || originalTeam.team_name || "Unknown",
      strategy_profile: stat.strategy_profile || getTeamStrategyProfile(originalTeam) || null,
    }
  })
}

/**
 * Round data of the teams with the given team numbers. The numbers are positions in
 * the whole session (registration order), exactly as returned by
 * getBalancedScenarioRoleAssignments(gameMode, sessionName).
 * (`_acrossUniverses` is kept for older callers and no longer changes the result:
 * re-using one list of numbers inside every universe pointed at the wrong teams.)
 */
export async function getScenarioRoleTeamsRoundData(
  gameMode: string,
  teamNumbers: number[],
  sessionName: string | null | undefined,
  _acrossUniverses?: boolean
): Promise<TeamRoundData[]> {
  return getTeamsByNumbers(gameMode, teamNumbers, undefined, sessionName)
}

// Get averaged teams across all universes for universe-based games
// Groups teams by their position (team number) and averages their stats
export async function getAveragedTeamsByNumbers(
  gameMode: string,
  teamNumbers: number[],
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  // Get all teams from all universes
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, "all", sessionName)
  
  // Group teams by universe
  const teamsByUniverse: Record<string, TeamData[]> = {}
  allTeams.forEach(team => {
    const universe = team.universe || "Unassigned"
    if (!teamsByUniverse[universe]) {
      teamsByUniverse[universe] = []
    }
    teamsByUniverse[universe].push(team)
  })
  
  // For each universe, sort teams by creation time and get teams by position
  const teamsByPosition: Record<number, TeamData[]> = {}
  Object.values(teamsByUniverse).forEach(universeTeams => {
    const sorted = universeTeams.sort((a, b) => 
      new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    )
    teamNumbers.forEach((num, idx) => {
      const team = sorted[num - 1]
      if (team) {
        if (!teamsByPosition[num]) {
          teamsByPosition[num] = []
        }
        teamsByPosition[num].push(team)
      }
    })
  })
  
  // For each team position, get stats from all universes and average them
  const averagedData: TeamRoundData[] = []
  
  for (const num of teamNumbers) {
    const teamsAtPosition = teamsByPosition[num] || []
    if (teamsAtPosition.length === 0) continue
    
    const teamIds = teamsAtPosition.map(t => t.id)
    const allStats = await getTeamsRoundStats(teamIds)
    
    // Get all unique rounds
    const allRounds = new Set<number>()
    allStats.forEach(stat => {
      stat.stats.forEach(s => allRounds.add(s.round))
    })
    
    // Average stats for each round
    const averagedStats: RoundStats[] = []
    allRounds.forEach(round => {
      const roundStats = allStats
        .flatMap(s => s.stats.filter(rs => rs.round === round))
        .filter(rs => rs !== undefined)
      
      if (roundStats.length > 0) {
        averagedStats.push({
          round,
          credits: roundStats.reduce((sum, rs) => sum + rs.credits, 0) / roundStats.length,
          eco_points: roundStats.reduce((sum, rs) => sum + rs.eco_points, 0) / roundStats.length,
          env_points: roundStats.reduce((sum, rs) => sum + rs.env_points, 0) / roundStats.length,
          soc_points: roundStats.reduce((sum, rs) => sum + rs.soc_points, 0) / roundStats.length,
          orders_won: roundStats.reduce((sum, rs) => sum + rs.orders_won, 0) / roundStats.length,
        })
      }
    })
    
    averagedStats.sort((a, b) => a.round - b.round)
    
    // Use a generic name - ScenarioAnalysis will rename based on context
    averagedData.push({
      team_id: `averaged-${num}`,
      team_name: `Team ${num}`,
      universe: null,
      stats: averagedStats
    })
  }
  
  return averagedData
}

export type ScenarioRoleAssignments = RoleAssignments
export type { ScenarioRole } from "./scenario-roles"

/**
 * Team numbers per Round-3 role.
 *  - without `universe`: positions in the whole session (registration order);
 *  - with `universe`: positions inside that universe.
 * Roles come from what the game stored on each team when Round 3 opened. Sessions
 * played before roles were stored fall back to the seeded draw the game used at the
 * time, which was made separately for each universe.
 */
export async function getBalancedScenarioRoleAssignments(
  gameMode: string,
  sessionName?: string | null,
  universe?: string
): Promise<ScenarioRoleAssignments> {
  const empty: ScenarioRoleAssignments = {
    control: [],
    coercive: [],
    mimetic: [],
    publicGoods: [],
    rewardPooling: [],
  }

  const sessionTeams = await getTeamsForSessionAwareAnalytics(gameMode, undefined, sessionName)
  if (!sessionTeams.length) return empty

  const roleMap = resolveSessionRoleMap(sessionTeams, gameMode, sessionName)
  const scopedTeams =
    universe && universe !== "all"
      ? sessionTeams.filter((team) => String(team.universe || "").trim() === universe)
      : sessionTeams
  return roleMapToAssignments(scopedTeams, roleMap)
}

const resolveGameModeFromTeams = (teams: TeamData[], fallback?: string): string => {
  const counts = new Map<string, number>()
  teams.forEach((team) => {
    const mode = String(team.game_mode || "").trim()
    if (mode) counts.set(mode, (counts.get(mode) || 0) + 1)
  })
  let best = fallback || "executive"
  let bestCount = 0
  counts.forEach((count, mode) => {
    if (count > bestCount) {
      best = mode
      bestCount = count
    }
  })
  return best
}

/** Every team of a session grouped by its Round-3 role, with its round statistics. */
export async function getSessionRoleTeams(
  sessionName: string | null | undefined
): Promise<Record<ScenarioRole, TeamRoundData[]>> {
  const grouped: Record<ScenarioRole, TeamRoundData[]> = {
    control: [],
    coercive: [],
    mimetic: [],
    publicGoods: [],
    rewardPooling: [],
  }
  const sessionTeams = await getDebriefScopedTeams(undefined, undefined, sessionName)
  if (!sessionTeams.length) return grouped

  const gameMode = resolveGameModeFromTeams(sessionTeams)
  const roleMap = resolveSessionRoleMap(sessionTeams, gameMode, sessionName)
  const roleTeams = sessionTeams.filter((team) => roleMap.has(team.id))
  if (!roleTeams.length) return grouped

  const stats = await getTeamsRoundStats(roleTeams.map((team) => team.id))
  const statsById = new Map(stats.map((team) => [team.team_id, team]))
  roleTeams.forEach((team) => {
    const role = roleMap.get(team.id)
    if (!role) return
    const existing = statsById.get(team.id)
    grouped[role].push(
      existing
        ? { ...existing, strategy_profile: existing.strategy_profile || getTeamStrategyProfile(team) || null }
        : {
            team_id: team.id,
            team_name: team.team_name,
            universe: team.universe ?? null,
            strategy_profile: getTeamStrategyProfile(team) || null,
            stats: [],
          }
    )
  })
  return grouped
}

/** Average round statistics of all teams with one Round-3 role across several sessions. */
export async function getAggregatedRoleRoundStats(
  role: ScenarioRole,
  sessionNames: string[],
  groupName: string
): Promise<TeamRoundData | null> {
  if (sessionNames.length === 0) return null
  try {
    const roleTeams: TeamRoundData[] = []
    for (const sessionName of sessionNames) {
      const grouped = await getSessionRoleTeams(sessionName)
      roleTeams.push(...grouped[role])
    }
    if (roleTeams.length === 0) return null

    const statsByRound = new Map<number, RoundStats[]>()
    roleTeams.forEach((team) => {
      team.stats.forEach((stat) => {
        const list = statsByRound.get(stat.round) || []
        list.push(stat)
        statsByRound.set(stat.round, list)
      })
    })

    const averagedStats: RoundStats[] = Array.from(statsByRound.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([round, roundStats]) => ({
        round,
        credits: roundStats.reduce((sum, rs) => sum + rs.credits, 0) / roundStats.length,
        eco_points: roundStats.reduce((sum, rs) => sum + rs.eco_points, 0) / roundStats.length,
        env_points: roundStats.reduce((sum, rs) => sum + rs.env_points, 0) / roundStats.length,
        soc_points: roundStats.reduce((sum, rs) => sum + rs.soc_points, 0) / roundStats.length,
        orders_won: roundStats.reduce((sum, rs) => sum + rs.orders_won, 0) / roundStats.length,
      }))

    return {
      team_id: `aggregated-${role}`,
      team_name: groupName,
      universe: null,
      stats: averagedStats,
    }
  } catch (error) {
    console.error("Error in getAggregatedRoleRoundStats:", error)
    return null
  }
}

// Get averaged team group across all universes (averages multiple team positions together)
// For example, [1, 2] will average all teams at positions 1 and 2 from all universes
export async function getAveragedTeamGroup(
  gameMode: string,
  teamNumbers: number[],
  groupName: string,
  sessionName?: string | null
): Promise<TeamRoundData | null> {
  // Get all teams from all universes
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, "all", sessionName)
  
  // Group teams by universe
  const teamsByUniverse: Record<string, TeamData[]> = {}
  allTeams.forEach(team => {
    const universe = team.universe || "Unassigned"
    if (!teamsByUniverse[universe]) {
      teamsByUniverse[universe] = []
    }
    teamsByUniverse[universe].push(team)
  })
  
  // Collect all teams at the specified positions from all universes
  const allTeamsAtPositions: TeamData[] = []
  Object.values(teamsByUniverse).forEach(universeTeams => {
    const sorted = universeTeams.sort((a, b) => 
      new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    )
    teamNumbers.forEach(num => {
      const team = sorted[num - 1]
      if (team) {
        allTeamsAtPositions.push(team)
      }
    })
  })
  
  if (allTeamsAtPositions.length === 0) {
    console.log(`getAveragedTeamGroup - No teams found at positions ${teamNumbers.join(', ')} for gameMode ${gameMode}, sessionName ${sessionName}`)
    return null
  }
  
  const teamIds = allTeamsAtPositions.map(t => t.id)
  console.log(`getAveragedTeamGroup - Found ${allTeamsAtPositions.length} teams at positions ${teamNumbers.join(', ')}, teamIds:`, teamIds)
  const allStats = await getTeamsRoundStats(teamIds)
  console.log(`getAveragedTeamGroup - Fetched stats for ${allStats.length} teams, total stats entries:`, allStats.reduce((sum, s) => sum + s.stats.length, 0))
  
  // Get all unique rounds
  const allRounds = new Set<number>()
  allStats.forEach(stat => {
    stat.stats.forEach(s => allRounds.add(s.round))
  })
  console.log(`getAveragedTeamGroup - Found rounds:`, Array.from(allRounds).sort((a, b) => a - b))
  
  // Average stats for each round across all teams
  const averagedStats: RoundStats[] = []
  allRounds.forEach(round => {
    const roundStats = allStats
      .flatMap(s => s.stats.filter(rs => rs.round === round))
      .filter(rs => rs !== undefined)
    
    if (roundStats.length > 0) {
      averagedStats.push({
        round,
        credits: roundStats.reduce((sum, rs) => sum + rs.credits, 0) / roundStats.length,
        eco_points: roundStats.reduce((sum, rs) => sum + rs.eco_points, 0) / roundStats.length,
        env_points: roundStats.reduce((sum, rs) => sum + rs.env_points, 0) / roundStats.length,
        soc_points: roundStats.reduce((sum, rs) => sum + rs.soc_points, 0) / roundStats.length,
        orders_won: roundStats.reduce((sum, rs) => sum + rs.orders_won, 0) / roundStats.length,
      })
    }
  })
  
  averagedStats.sort((a, b) => a.round - b.round)
  
  return {
    team_id: `averaged-group-${teamNumbers.join('-')}`,
    team_name: groupName,
    universe: null,
    stats: averagedStats
  }
}

// Get teams that opted into badge path
export async function getBadgePathTeams(
  gameMode: string,
  universe?: string,
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  const badgePathTeamIds = await getAllBadgePathTeams()
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, universe, sessionName)
  const badgePathTeams = allTeams.filter(t => badgePathTeamIds.includes(t.id))
  
  if (badgePathTeams.length === 0) return []
  
  const teamIds = badgePathTeams.map(t => t.id)
  return await getTeamsRoundStats(teamIds)
}

// Get teams that were penalized for greenwashing
export async function getGreenwashingTeams(gameMode: string, universe?: string): Promise<TeamRoundData[]> {
  const penalized = await detectGreenwashingTeams("A3", "J1")
  const allTeams = await getAllTeams(gameMode, universe)
  
  const penalizedTeamIds = new Set(penalized.map(t => t.team_id))
  const penalizedTeams = allTeams.filter(t => penalizedTeamIds.has(t.id))
  
  if (penalizedTeams.length === 0) return []
  
  const teamIds = penalizedTeams.map(t => t.id)
  return await getTeamsRoundStats(teamIds)
}

// Get teams that did NOT opt into badge path
export async function getNonBadgePathTeams(
  gameMode: string,
  universe?: string,
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  const badgePathTeamIds = await getAllBadgePathTeams()
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, universe, sessionName)
  const nonBadgePathTeams = allTeams.filter(t => !badgePathTeamIds.includes(t.id))
  
  if (nonBadgePathTeams.length === 0) return []
  
  const teamIds = nonBadgePathTeams.map(t => t.id)
  return await getTeamsRoundStats(teamIds)
}

// Get badge path teams by group type
export async function getBadgePathTeamsByGroup(
  gameMode: string,
  groupType: "threatening" | "incentivizing",
  universe?: string,
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  const badgePathTeamIds = await getAllBadgePathTeams()
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, universe, sessionName)
  const badgePathTeams: TeamRoundData[] = []
  
  for (const team of allTeams) {
    if (badgePathTeamIds.includes(team.id)) {
      const badgeStatus = await getBadgePathStatus(team.id)
      if (badgeStatus?.group_type === groupType) {
        const stats = await getTeamRoundStats(team.id)
        badgePathTeams.push({
          team_id: team.id,
          team_name: team.team_name,
          universe: team.universe,
          stats,
        })
      }
    }
  }
  
  return badgePathTeams
}

// Get badge path teams that were penalized
export async function getBadgePathPenalizedTeams(
  gameMode: string,
  universe?: string,
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  const badgePathTeamIds = await getAllBadgePathTeams()
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, universe, sessionName)
  const penalizedTeams: TeamRoundData[] = []
  
  for (const team of allTeams) {
    if (badgePathTeamIds.includes(team.id)) {
      const badgeStatus = await getBadgePathStatus(team.id)
      if (badgeStatus?.greenwashing_penalized) {
        const stats = await getTeamRoundStats(team.id)
        penalizedTeams.push({
          team_id: team.id,
          team_name: team.team_name,
          universe: team.universe,
          stats,
        })
      }
    }
  }
  
  return penalizedTeams
}

export type Scenario3StrategyCohorts = {
  eco: TeamRoundData[]
  sust: TeamRoundData[]
  balanced: TeamRoundData[]
  sustPenalized: TeamRoundData[]
  sustNonPenalized: TeamRoundData[]
  balancedPenalized: TeamRoundData[]
  balancedNonPenalized: TeamRoundData[]
  sustThreatened: TeamRoundData[]
  sustIncentivized: TeamRoundData[]
  balancedThreatened: TeamRoundData[]
  balancedIncentivized: TeamRoundData[]
}

export async function getScenario3StrategyCohorts(
  gameMode: string,
  sessionName?: string | null,
  universe?: string
): Promise<Scenario3StrategyCohorts> {
  // Registrations that never played (no declared strategy and no points) are left out,
  // otherwise they would be counted as ECO teams with zero scores and pull the averages down.
  const teams = (await getDebriefScopedTeams(gameMode, universe, sessionName)).filter((team) => {
    if (getTeamStrategyProfile(team)) return true
    return Number(team.eco_points || 0) + Number(team.env_points || 0) + Number(team.soc_points || 0) > 0
  })
  if (!teams.length) {
    return {
      eco: [],
      sust: [],
      balanced: [],
      sustPenalized: [],
      sustNonPenalized: [],
      balancedPenalized: [],
      balancedNonPenalized: [],
      sustThreatened: [],
      sustIncentivized: [],
      balancedThreatened: [],
      balancedIncentivized: [],
    }
  }

  const teamIds = teams.map((team) => team.id)
  const teamStats = await getTeamsRoundStats(teamIds)
  const statsById = new Map(teamStats.map((team) => [team.team_id, team]))
  const statusById = new Map<
    string,
    { group_type: "threatening" | "incentivizing" | null; greenwashing_penalized: boolean }
  >()

  const { data: badgeRows } = await supabase
    .from("team_badge_path")
    .select("team_id, group_type, greenwashing_penalized")
    .in("team_id", teamIds)

  ;(badgeRows || []).forEach((row: any) => {
    statusById.set(String(row.team_id), {
      group_type: row.group_type === "threatening" || row.group_type === "incentivizing" ? row.group_type : null,
      greenwashing_penalized: !!row.greenwashing_penalized,
    })
  })

  const emptyStatus = { group_type: null as "threatening" | "incentivizing" | null, greenwashing_penalized: false }
  const mapToRoundData = (teamSubset: TeamData[]): TeamRoundData[] =>
    teamSubset.map((team) => {
      const existing = statsById.get(team.id)
      if (existing) return existing
      return {
        team_id: team.id,
        team_name: team.team_name,
        universe: team.universe ?? null,
        stats: [],
      }
    })

  const ecoTeams = teams.filter((team) => teamDominanceFromProfileOrPoints(team) === "eco")
  const sustTeams = teams.filter((team) => teamDominanceFromProfileOrPoints(team) === "sust")
  const balancedTeams = teams.filter((team) => teamDominanceFromProfileOrPoints(team) === "balanced")

  const sustPenalized = sustTeams.filter((team) => (statusById.get(team.id) || emptyStatus).greenwashing_penalized)
  const sustNonPenalized = sustTeams.filter((team) => !(statusById.get(team.id) || emptyStatus).greenwashing_penalized)
  const balancedPenalized = balancedTeams.filter((team) => (statusById.get(team.id) || emptyStatus).greenwashing_penalized)
  const balancedNonPenalized = balancedTeams.filter((team) => !(statusById.get(team.id) || emptyStatus).greenwashing_penalized)

  const sustThreatened = sustTeams.filter((team) => (statusById.get(team.id) || emptyStatus).group_type === "threatening")
  const sustIncentivized = sustTeams.filter((team) => (statusById.get(team.id) || emptyStatus).group_type === "incentivizing")
  const balancedThreatened = balancedTeams.filter((team) => (statusById.get(team.id) || emptyStatus).group_type === "threatening")
  const balancedIncentivized = balancedTeams.filter((team) => (statusById.get(team.id) || emptyStatus).group_type === "incentivizing")

  return {
    eco: mapToRoundData(ecoTeams),
    sust: mapToRoundData(sustTeams),
    balanced: mapToRoundData(balancedTeams),
    sustPenalized: mapToRoundData(sustPenalized),
    sustNonPenalized: mapToRoundData(sustNonPenalized),
    balancedPenalized: mapToRoundData(balancedPenalized),
    balancedNonPenalized: mapToRoundData(balancedNonPenalized),
    sustThreatened: mapToRoundData(sustThreatened),
    sustIncentivized: mapToRoundData(sustIncentivized),
    balancedThreatened: mapToRoundData(balancedThreatened),
    balancedIncentivized: mapToRoundData(balancedIncentivized),
  }
}

// Get total orders won per team
export async function getOrderWinnersCount(
  gameMode: string,
  universe?: string,
  sessionName?: string | null
): Promise<Array<{ team_name: string; orders_won: number; dominance: "eco" | "sust" | "balanced" | "unknown" }>> {
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, universe, sessionName)
  if (allTeams.length === 0) return []

  const teamIds = allTeams.map((team) => team.id)
  const { data: wonRows, error } = await supabase
    .from("team_won_orders")
    .select("team_id")
    .in("team_id", teamIds)

  if (error) {
    console.error("Error loading team won orders for debrief:", error)
  }

  const winsByTeamId = new Map<string, number>()
  ;(wonRows || []).forEach((row: any) => {
    const teamId = String(row.team_id || "")
    if (!teamId) return
    winsByTeamId.set(teamId, (winsByTeamId.get(teamId) || 0) + 1)
  })

  const results: Array<{ team_name: string; orders_won: number; dominance: "eco" | "sust" | "balanced" | "unknown" }> = allTeams.map((team) => {
    const strategy = getTeamStrategyProfile(team)
    return {
      team_name: team.team_name,
      orders_won: winsByTeamId.get(team.id) || 0,
      dominance: strategy || "unknown",
    }
  })

  return results.sort((a, b) => b.orders_won - a.orders_won)
}

/**
 * Start time of each round. Uses the times recorded by the game when the facilitator
 * opened each round; sessions played before that was recorded fall back to the first
 * bid of the round (which misses investments made before anyone had bid).
 */
async function loadRoundStartTimes(
  sessionName: string | null | undefined,
  bidsData: any[] | null | undefined
): Promise<Map<number, number>> {
  const startTimes = new Map<number, number>()
  ;(bidsData || []).forEach((bid: any) => {
    const round = Number(bid.round)
    if (!Number.isFinite(round)) return
    const submittedAt = Date.parse(String(bid.submitted_at || ""))
    if (!Number.isFinite(submittedAt)) return
    const existing = startTimes.get(round)
    if (existing === undefined || submittedAt < existing) {
      startTimes.set(round, submittedAt)
    }
  })

  const scopedSession = String(sessionName || "").trim()
  if (scopedSession) {
    try {
      const stateRow = await cachedDebriefRequest(`state:${scopedSession}`, () => getGameStateRow(scopedSession))
      const recorded = parseGamePhaseMeta(stateRow?.game_phase).meta?.engine?.roundStarts
      if (recorded && typeof recorded === "object") {
        Object.entries(recorded as Record<string, unknown>).forEach(([roundKey, startedAt]) => {
          const round = Number(roundKey)
          const startedAtMs = Date.parse(String(startedAt || ""))
          if (Number.isFinite(round) && round >= 1 && Number.isFinite(startedAtMs)) {
            startTimes.set(round, startedAtMs)
          }
        })
      }
    } catch (error) {
      console.error("Error loading recorded round start times:", error)
    }
  }
  return startTimes
}

export async function getTrendsAnalysisData(
  gameMode: string,
  sessionName?: string | null,
  maxRounds = 8
): Promise<TrendsAnalysisData> {
  const getDebriefScopedTeams = async (): Promise<TeamData[]> => {
    const scopedSession = sessionName?.trim()
    const { data, error } = await selectWithStrategyProfileFallback<any[]>(
      "id, team_name, strategy_profile, session_notes, eco_points, env_points, soc_points, created_at",
      (columns) => {
        let query = supabase.from("teams").select(columns).eq("game_mode", gameMode)
        if (scopedSession) {
          query = query.eq("session_name", scopedSession)
        }
        return query.order("created_at", { ascending: true })
      }
    )
    if (error || !data) {
      console.error("getTrendsAnalysisData - failed to load teams:", error)
      return []
    }
    return data as unknown as TeamData[]
  }

  const totalRounds = Math.max(1, maxRounds)
  const teams = await getDebriefScopedTeams()
  const teamIds = teams.map((team) => team.id)
  const rounds = Array.from({ length: totalRounds }, (_, index) => index + 1)

  const makeEmptySeries = (): CategoryTrendPoint[] =>
    rounds.map((round) => ({
      round,
      ...createEmptyCategoryCounts(),
    }))
  const emptyTrendByCategory = {
    eco: makeEmptySeries(),
    sust: makeEmptySeries(),
    balanced: makeEmptySeries(),
  }

  if (teamIds.length === 0) {
    return {
      investmentTrend: emptyTrendByCategory,
      bidTrend: emptyTrendByCategory,
    }
  }

  const teamIdSet = new Set(teamIds)
  const teamStrategyById = new Map<string, TrendStrategy | null>()
  teams.forEach((team) => {
    teamStrategyById.set(team.id, resolveTrendStrategy(team))
  })
  const teamCountByStrategy: Record<TrendStrategy, number> = {
    eco: 0,
    env: 0,
    soc: 0,
    balanced: 0,
  }
  teamStrategyById.forEach((strategy) => {
    if (!strategy) return
    teamCountByStrategy[strategy] += 1
  })
  const sustTeamCount = Math.max(0, teamCountByStrategy.env + teamCountByStrategy.soc)
  const orderCategoryById = new Map<string, SustainabilityCategory>(
    (ordersData as Array<any>).map((order) => [String(order.id), getOrderCategory(order)])
  )
  const investmentCategoryById = new Map<string, SustainabilityCategory>(
    (investmentsData as Array<any>).map((investment) => [String(investment.id), getInvestmentCategory(investment)])
  )

  const { data: bidsData } = await supabase
    .from("team_bids")
    .select("team_id, order_id, round, submitted_at")
    .in("team_id", teamIds)
    .order("submitted_at", { ascending: true })

  const roundStartTimes = await loadRoundStartTimes(sessionName, bidsData)
  const knownRounds = Array.from(roundStartTimes.keys()).sort((a, b) => a - b)

  const inferPurchaseRound = (purchasedAtRaw: unknown): number => {
    if (knownRounds.length === 0) return 1
    const purchasedAt = Date.parse(String(purchasedAtRaw || ""))
    if (!Number.isFinite(purchasedAt)) return 1
    let inferred = knownRounds[0]
    for (const round of knownRounds) {
      const start = roundStartTimes.get(round)
      if (start !== undefined && purchasedAt >= start) {
        inferred = round
      }
    }
    return Math.max(1, Math.min(totalRounds, inferred))
  }

  const { data: investmentsRows } = await supabase
    .from("team_investments")
    .select("team_id, investment_id, purchased_at")
    .in("team_id", teamIds)
    .order("purchased_at", { ascending: true })

  const createStrategyCountRecord = () => ({
    eco: 0,
    env: 0,
    soc: 0,
    balanced: 0,
  })
  const createRoundMap = () => {
    const map = new Map<number, Record<SustainabilityCategory, number>>()
    rounds.forEach((round) => map.set(round, createStrategyCountRecord()))
    return map
  }
  const investmentBySelectedCategory: Record<"eco" | "sust" | "balanced", Map<number, Record<SustainabilityCategory, number>>> = {
    eco: createRoundMap(),
    sust: createRoundMap(),
    balanced: createRoundMap(),
  }

  let skippedInvestmentsNoStrategy = 0
  let countedInvestments = 0
  ;(investmentsRows || []).forEach((row: any) => {
    const teamId = String(row.team_id)
    if (!teamIdSet.has(teamId)) return
    const category = investmentCategoryById.get(String(row.investment_id)) || "balanced"
    const round = inferPurchaseRound(row.purchased_at)
    const strategy = teamStrategyById.get(teamId)
    if (!strategy) {
      skippedInvestmentsNoStrategy += 1
      return
    }
    if (category === "eco") {
      investmentBySelectedCategory.eco.get(round)![strategy] += 1
    } else if (category === "balanced") {
      investmentBySelectedCategory.balanced.get(round)![strategy] += 1
    } else {
      investmentBySelectedCategory.sust.get(round)![strategy] += 1
    }
    countedInvestments += 1
  })
  const bidBySelectedCategory: Record<"eco" | "sust" | "balanced", Map<number, Record<SustainabilityCategory, number>>> = {
    eco: createRoundMap(),
    sust: createRoundMap(),
    balanced: createRoundMap(),
  }

  ;(bidsData || []).forEach((bid: any) => {
    const round = Number(bid.round)
    if (!Number.isFinite(round) || round < 1 || round > totalRounds) return
    const teamId = String(bid.team_id)
    if (!teamIdSet.has(teamId)) return
    const category = orderCategoryById.get(String(bid.order_id)) || "balanced"
    const strategy = teamStrategyById.get(teamId)
    if (!strategy) return
    if (category === "eco") {
      bidBySelectedCategory.eco.get(round)![strategy] += 1
    } else if (category === "balanced") {
      bidBySelectedCategory.balanced.get(round)![strategy] += 1
    } else {
      bidBySelectedCategory.sust.get(round)![strategy] += 1
    }
  })

  const makeTrend = (source: Map<number, Record<SustainabilityCategory, number>>): CategoryTrendPoint[] => {
    return rounds.map((round) => {
      const categoryCounts = source.get(round) || createEmptyCategoryCounts()
      const ecoAvg = teamCountByStrategy.eco > 0 ? (categoryCounts.eco || 0) / teamCountByStrategy.eco : 0
      const sustEnvAvg = sustTeamCount > 0 ? (categoryCounts.env || 0) / sustTeamCount : 0
      const sustSocAvg = sustTeamCount > 0 ? (categoryCounts.soc || 0) / sustTeamCount : 0
      const balancedAvg = teamCountByStrategy.balanced > 0 ? (categoryCounts.balanced || 0) / teamCountByStrategy.balanced : 0
      return {
        round,
        eco: ecoAvg,
        env: sustEnvAvg,
        soc: sustSocAvg,
        balanced: balancedAvg,
      }
    })
  }

  return {
    investmentTrend: {
      eco: makeTrend(investmentBySelectedCategory.eco),
      sust: makeTrend(investmentBySelectedCategory.sust),
      balanced: makeTrend(investmentBySelectedCategory.balanced),
    },
    bidTrend: {
      eco: makeTrend(bidBySelectedCategory.eco),
      sust: makeTrend(bidBySelectedCategory.sust),
      balanced: makeTrend(bidBySelectedCategory.balanced),
    },
  }
}

export type DebriefTeamPerformanceRow = {
  team_name: string
  universe: string | null
  dominance: "eco" | "sust" | "balanced"
  investments_total: number
  orders_won_total: number
}

export type DebriefNumericalBriefing = {
  teams: DebriefTeamPerformanceRow[]
  bestByInvestments: DebriefTeamPerformanceRow
  worstByInvestments: DebriefTeamPerformanceRow
  bestByOrders: DebriefTeamPerformanceRow
  worstByOrders: DebriefTeamPerformanceRow
  lastRoundsLabel: string
  investmentsLastRounds: number
  ordersWonLastRounds: number
}

export const teamDominanceFromPoints = dominanceFromPoints
export const teamDominanceFromProfileOrPoints = dominanceFromProfileOrPoints

/** Per-team investment / order-win counts and last-three-round aggregates (debrief-scoped teams, not active-session guard). */
export async function getDebriefNumericalBriefing(
  gameMode: string,
  sessionName: string | null | undefined,
  totalRounds: number
): Promise<DebriefNumericalBriefing | null> {
  const scopedSession = sessionName?.trim()
  if (!scopedSession) return null

  const { data: teamRows, error: teamsError } = await selectWithStrategyProfileFallback<any[]>(
    "id, team_name, universe, strategy_profile, session_notes, eco_points, env_points, soc_points, created_at",
    (columns) =>
      supabase
        .from("teams")
        .select(columns)
        .eq("game_mode", gameMode)
        .eq("session_name", scopedSession)
        .order("created_at", { ascending: true })
  )
  if (teamsError || !teamRows?.length) return null

  const teams = teamRows as unknown as TeamData[]
  const teamIds = teams.map((t) => t.id)
  const tr = Math.max(1, totalRounds)
  const rStart = Math.max(1, tr - 2)
  const rEnd = tr

  const { data: bidsData } = await supabase
    .from("team_bids")
    .select("team_id, order_id, round, submitted_at")
    .in("team_id", teamIds)
    .order("submitted_at", { ascending: true })

  const roundStartTimes = await loadRoundStartTimes(sessionName, bidsData)
  const knownRounds = Array.from(roundStartTimes.keys()).sort((a, b) => a - b)

  const inferPurchaseRound = (purchasedAtRaw: unknown): number => {
    if (knownRounds.length === 0) return 1
    const purchasedAt = Date.parse(String(purchasedAtRaw || ""))
    if (!Number.isFinite(purchasedAt)) return 1
    let inferred = knownRounds[0]
    for (const round of knownRounds) {
      const start = roundStartTimes.get(round)
      if (start !== undefined && purchasedAt >= start) {
        inferred = round
      }
    }
    return Math.max(1, Math.min(tr, inferred))
  }

  const { data: investmentsRows } = await supabase
    .from("team_investments")
    .select("team_id, purchased_at")
    .in("team_id", teamIds)

  const { data: wonRows } = await supabase
    .from("team_won_orders")
    .select("team_id, round")
    .in("team_id", teamIds)

  const invCount = new Map<string, number>()
  let investmentsLastRounds = 0
  teamIds.forEach((id) => invCount.set(id, 0))
  ;(investmentsRows || []).forEach((row: any) => {
    const tid = String(row.team_id)
    if (!invCount.has(tid)) return
    invCount.set(tid, (invCount.get(tid) || 0) + 1)
    const pr = inferPurchaseRound(row.purchased_at)
    if (pr >= rStart && pr <= rEnd) {
      investmentsLastRounds += 1
    }
  })

  const winCount = new Map<string, number>()
  let ordersWonLastRounds = 0
  teamIds.forEach((id) => winCount.set(id, 0))
  ;(wonRows || []).forEach((row: any) => {
    const tid = String(row.team_id)
    if (!winCount.has(tid)) return
    winCount.set(tid, (winCount.get(tid) || 0) + 1)
    const wr = Number(row.round)
    if (Number.isFinite(wr) && wr >= rStart && wr <= rEnd) {
      ordersWonLastRounds += 1
    }
  })

  const rows: DebriefTeamPerformanceRow[] = teams.map((t) => ({
    team_name: t.team_name,
    universe: t.universe ?? null,
    dominance: teamDominanceFromProfileOrPoints(t),
    investments_total: invCount.get(t.id) || 0,
    orders_won_total: winCount.get(t.id) || 0,
  }))

  const byInv = [...rows].sort((a, b) => {
    if (b.investments_total !== a.investments_total) return b.investments_total - a.investments_total
    return a.team_name.localeCompare(b.team_name)
  })
  const byOrd = [...rows].sort((a, b) => {
    if (b.orders_won_total !== a.orders_won_total) return b.orders_won_total - a.orders_won_total
    return a.team_name.localeCompare(b.team_name)
  })
  const byInvAsc = [...byInv].reverse()

  return {
    teams: rows.sort((a, b) => a.team_name.localeCompare(b.team_name)),
    bestByInvestments: byInv[0],
    worstByInvestments: byInvAsc[0],
    bestByOrders: byOrd[0],
    worstByOrders: [...byOrd].reverse()[0],
    lastRoundsLabel: `Rounds ${rStart}–${rEnd}`,
    investmentsLastRounds,
    ordersWonLastRounds,
  }
}

// Get investment popularity (count of teams that purchased each investment)
export async function getInvestmentPopularity(
  gameMode: string,
  universe?: string,
  sessionName?: string | null
): Promise<Array<{ investment_id: string; investment_name: string; teams_count: number; investment_type: "eco" | "sust" | "balanced" }>> {
  // Session-aware lookup: getAllTeams() returns nothing once a session has ended,
  // which left this chart empty in the debrief.
  const allTeams = await getTeamsForSessionAwareAnalytics(gameMode, universe, sessionName)
  const teamIds = allTeams.map((team) => team.id)
  if (teamIds.length === 0) {
    return []
  }
  
  // Get all investments from all teams
  const investmentCounts: Record<string, number> = {}
  const investmentNames: Record<string, string> = {}
  
  // Load investment names from JSON
  const investmentsData = await import("@/data/investments.json")
  const investments = investmentsData.default as Array<{ id: string; name: string }>
  investments.forEach(inv => {
    investmentNames[inv.id] = inv.name
  })
  
  const { data: investmentsRows, error: investmentsError } = await supabase
    .from("team_investments")
    .select("team_id, investment_id")
    .in("team_id", teamIds)

  if (investmentsError || !investmentsRows) {
    return []
  }

  investmentsRows.forEach((row: any) => {
    const investmentId = String(row.investment_id || "")
    if (!investmentId) return
    investmentCounts[investmentId] = (investmentCounts[investmentId] || 0) + 1
  })
  
  // Convert to array and sort by count (highest first)
  const results = Object.entries(investmentCounts)
    .map(([investment_id, teams_count]) => ({
      investment_id,
      investment_name: investmentNames[investment_id] || investment_id,
      teams_count,
      investment_type: (() => {
        const investment = (investments as Array<any>).find((inv) => String(inv.id) === investment_id)
        const category = investment ? getInvestmentCategory(investment) : "balanced"
        const mapped: "eco" | "sust" | "balanced" =
          category === "eco" ? "eco" : category === "balanced" ? "balanced" : "sust"
        return mapped
      })(),
    }))
    .sort((a, b) => b.teams_count - a.teams_count)
  
  return results
}

// Get all sessions with metadata
export type SessionInfo = {
  session_name: string
  session_end_time: string | null
  game_mode: string | null
  session_started_at: string | null
}

export async function getAllSessions(): Promise<SessionInfo[]> {
  try {
    const { data: gameStateData, error: gameStateError } = await supabase
      .from("game_state")
      .select("session_name, session_end_time, session_started_at")
      .not("session_name", "is", null)
      .order("session_started_at", { ascending: false })

    if (gameStateError) {
      console.error("Error fetching sessions from game_state:", gameStateError)
    }

    const teamsData: Array<{ session_name: string | null; game_mode: string | null; created_at: string | null }> = []
    const pageSize = 1000
    let from = 0
    while (true) {
      const to = from + pageSize - 1
      const { data, error } = await supabase
        .from("teams")
        .select("session_name, game_mode, created_at")
        .not("session_name", "is", null)
        .order("created_at", { ascending: false })
        .range(from, to)

      if (error) {
        console.error("Error fetching sessions from teams:", error)
        break
      }
      if (!data || data.length === 0) break

      teamsData.push(...data)
      if (data.length < pageSize) break
      from += pageSize
    }

    const sessionMap = new Map<string, SessionInfo>()
    if (gameStateData) {
      gameStateData.forEach(state => {
        const sessionName = String(state.session_name || "").trim()
        if (!sessionName) return
        sessionMap.set(sessionName, {
          session_name: sessionName,
          session_end_time: state.session_end_time,
          game_mode: sessionMap.get(sessionName)?.game_mode ?? null,
          session_started_at: state.session_started_at,
        })
      })
    }

    const sessionCreatedAt = new Map<string, string>()
    teamsData.forEach((team) => {
      const sessionName = String(team.session_name || "").trim()
      if (!sessionName) return

      const existing = sessionMap.get(sessionName)
      if (!existing) {
        sessionMap.set(sessionName, {
          session_name: sessionName,
          session_end_time: null,
          game_mode: team.game_mode || null,
          session_started_at: null,
        })
      } else if (!existing.game_mode && team.game_mode) {
        existing.game_mode = team.game_mode
      }

      if (team.created_at) {
        const known = sessionCreatedAt.get(sessionName)
        if (!known || new Date(team.created_at) < new Date(known)) {
          sessionCreatedAt.set(sessionName, team.created_at)
        }
      }
    })

    sessionMap.forEach((sessionInfo, sessionName) => {
      if (!sessionInfo.session_started_at) {
        sessionInfo.session_started_at = sessionCreatedAt.get(sessionName) || null
      }
    })

    const sessionsArray = Array.from(sessionMap.values()).sort((a, b) => {
      if (a.session_started_at && b.session_started_at) {
        return new Date(b.session_started_at).getTime() - new Date(a.session_started_at).getTime()
      }
      if (a.session_started_at) return -1
      if (b.session_started_at) return 1
      return b.session_name.localeCompare(a.session_name)
    })

    return sessionsArray
  } catch (error) {
    console.error("Error in getAllSessions:", error)
    return []
  }
}

// Get aggregated team round stats across multiple sessions
export async function getAggregatedTeamRoundStats(
  teamNumbers: number[],
  sessionNames: string[],
  groupName: string
): Promise<TeamRoundData | null> {
  if (sessionNames.length === 0 || teamNumbers.length === 0) return null

  try {
    // Get all teams at the specified positions from all selected sessions
    const allTeamsAtPositions: Array<{ id: string }> = []
    
    for (const sessionName of sessionNames) {
      // Get teams from this session
      const { data: teams } = await supabase
        .from("teams")
        .select("id, team_name, universe, created_at, game_mode, session_name")
        .eq("session_name", sessionName)
        .order("created_at", { ascending: true })
      
      if (!teams || teams.length === 0) continue
      
      // Get teams at the specified positions (1-indexed)
      teamNumbers.forEach(num => {
        const team = teams[num - 1]
        if (team && team.id) {
          allTeamsAtPositions.push({ id: team.id })
        }
      })
    }
    
    if (allTeamsAtPositions.length === 0) return null
    
    const teamIds = allTeamsAtPositions.map(t => t.id)
    const allStats = await getTeamsRoundStats(teamIds)
    
    // Get all unique rounds
    const allRounds = new Set<number>()
    allStats.forEach(stat => {
      stat.stats.forEach(s => allRounds.add(s.round))
    })
    
    // Average stats for each round across all teams from all sessions
    const averagedStats: RoundStats[] = []
    allRounds.forEach(round => {
      const roundStats = allStats
        .flatMap(s => s.stats.filter(rs => rs.round === round))
        .filter(rs => rs !== undefined)
      
      if (roundStats.length > 0) {
        averagedStats.push({
          round,
          credits: roundStats.reduce((sum, rs) => sum + rs.credits, 0) / roundStats.length,
          eco_points: roundStats.reduce((sum, rs) => sum + rs.eco_points, 0) / roundStats.length,
          env_points: roundStats.reduce((sum, rs) => sum + rs.env_points, 0) / roundStats.length,
          soc_points: roundStats.reduce((sum, rs) => sum + rs.soc_points, 0) / roundStats.length,
          orders_won: roundStats.reduce((sum, rs) => sum + rs.orders_won, 0) / roundStats.length,
        })
      }
    })
    
    averagedStats.sort((a, b) => a.round - b.round)
    
    return {
      team_id: `aggregated-${groupName.replace(/\s/g, '-')}`,
      team_name: groupName,
      universe: null,
      stats: averagedStats
    }
  } catch (error) {
    console.error("Error in getAggregatedTeamRoundStats:", error)
    return null
  }
}

