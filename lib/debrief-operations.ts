// Debrief operations for fetching historical data

import { supabase } from "./supabase"
import { getAllTeams, getTeamWonOrders, getBadgePathStatus, getAllBadgePathTeams, detectGreenwashingTeams, TeamData } from "./team-operations"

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
  stats: RoundStats[]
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
    .select("*")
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

  const { data, error } = await supabase
    .from("team_round_stats")
    .select("*, teams(id, team_name, universe)")
    .in("team_id", teamIds)
    .order("round", { ascending: true })

  if (error || !data) return []

  // Group by team
  const teamsMap = new Map<string, TeamRoundData>()
  
  for (const row of data) {
    const teamId = row.team_id
    if (!teamsMap.has(teamId)) {
      teamsMap.set(teamId, {
        team_id: teamId,
        team_name: (row.teams as any)?.team_name || "Unknown",
        universe: (row.teams as any)?.universe || null,
        stats: [],
      })
    }
    
    teamsMap.get(teamId)!.stats.push({
      round: row.round,
      credits: row.credits,
      eco_points: row.eco_points,
      env_points: row.env_points,
      soc_points: row.soc_points,
      orders_won: row.orders_won || 0,
    })
  }

  return Array.from(teamsMap.values())
}

// Get teams by team numbers (for scenario analysis)
export async function getTeamsByNumbers(
  gameMode: string,
  teamNumbers: number[],
  universe?: string,
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  const allTeams = await getAllTeams(gameMode, universe, sessionName)
  const sortedTeams = allTeams.sort((a, b) => 
    new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
  )
  
  const selectedTeams = teamNumbers
    .map(num => sortedTeams[num - 1])
    .filter(t => t !== undefined)
  
  if (selectedTeams.length === 0) return []
  
  const teamIds = selectedTeams.map(t => t.id)
  const roundStats = await getTeamsRoundStats(teamIds)
  
  // Ensure team_name is included from the original team data
  return roundStats.map((stat, idx) => {
    const originalTeam = selectedTeams[idx]
    return {
      ...stat,
      team_name: stat.team_name || originalTeam?.team_name || `Team ${teamNumbers[idx]}`
    }
  })
}

// Get averaged teams across all universes for universe-based games
// Groups teams by their position (team number) and averages their stats
export async function getAveragedTeamsByNumbers(
  gameMode: string,
  teamNumbers: number[],
  sessionName?: string | null
): Promise<TeamRoundData[]> {
  // Get all teams from all universes
  const allTeams = await getAllTeams(gameMode, "all", sessionName)
  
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

// Get averaged team group across all universes (averages multiple team positions together)
// For example, [1, 2] will average all teams at positions 1 and 2 from all universes
export async function getAveragedTeamGroup(
  gameMode: string,
  teamNumbers: number[],
  groupName: string,
  sessionName?: string | null
): Promise<TeamRoundData | null> {
  // Get all teams from all universes
  const allTeams = await getAllTeams(gameMode, "all", sessionName)
  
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
  
  if (allTeamsAtPositions.length === 0) return null
  
  const teamIds = allTeamsAtPositions.map(t => t.id)
  const allStats = await getTeamsRoundStats(teamIds)
  
  // Get all unique rounds
  const allRounds = new Set<number>()
  allStats.forEach(stat => {
    stat.stats.forEach(s => allRounds.add(s.round))
  })
  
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
export async function getBadgePathTeams(gameMode: string, universe?: string): Promise<TeamRoundData[]> {
  const badgePathTeamIds = await getAllBadgePathTeams()
  const allTeams = await getAllTeams(gameMode, universe)
  const badgePathTeams = allTeams.filter(t => badgePathTeamIds.includes(t.id))
  
  if (badgePathTeams.length === 0) return []
  
  const teamIds = badgePathTeams.map(t => t.id)
  return await getTeamsRoundStats(teamIds)
}

// Get teams that were penalized for greenwashing
export async function getGreenwashingTeams(gameMode: string, universe?: string): Promise<TeamRoundData[]> {
  const penalized = await detectGreenwashingTeams("A4", "N1")
  const allTeams = await getAllTeams(gameMode, universe)
  
  const penalizedTeamIds = new Set(penalized.map(t => t.team_id))
  const penalizedTeams = allTeams.filter(t => penalizedTeamIds.has(t.id))
  
  if (penalizedTeams.length === 0) return []
  
  const teamIds = penalizedTeams.map(t => t.id)
  return await getTeamsRoundStats(teamIds)
}

// Get teams that did NOT opt into badge path
export async function getNonBadgePathTeams(gameMode: string, universe?: string): Promise<TeamRoundData[]> {
  const badgePathTeamIds = await getAllBadgePathTeams()
  const allTeams = await getAllTeams(gameMode, universe)
  const nonBadgePathTeams = allTeams.filter(t => !badgePathTeamIds.includes(t.id))
  
  if (nonBadgePathTeams.length === 0) return []
  
  const teamIds = nonBadgePathTeams.map(t => t.id)
  return await getTeamsRoundStats(teamIds)
}

// Get badge path teams by group type
export async function getBadgePathTeamsByGroup(
  gameMode: string,
  groupType: "threatening" | "incentivizing",
  universe?: string
): Promise<TeamRoundData[]> {
  const badgePathTeamIds = await getAllBadgePathTeams()
  const allTeams = await getAllTeams(gameMode, universe)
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
export async function getBadgePathPenalizedTeams(gameMode: string, universe?: string): Promise<TeamRoundData[]> {
  const badgePathTeamIds = await getAllBadgePathTeams()
  const allTeams = await getAllTeams(gameMode, universe)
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

// Get total orders won per team
export async function getOrderWinnersCount(gameMode: string, universe?: string): Promise<Array<{ team_name: string; orders_won: number }>> {
  const allTeams = await getAllTeams(gameMode, universe)
  const results: Array<{ team_name: string; orders_won: number }> = []
  
  for (const team of allTeams) {
    const wonOrders = await getTeamWonOrders(team.id)
    results.push({
      team_name: team.team_name,
      orders_won: wonOrders.length,
    })
  }
  
  return results.sort((a, b) => b.orders_won - a.orders_won)
}

// Get investment popularity (count of teams that purchased each investment)
export async function getInvestmentPopularity(gameMode: string, universe?: string): Promise<Array<{ investment_id: string; investment_name: string; teams_count: number }>> {
  const { supabase } = await import("./supabase")
  const allTeams = await getAllTeams(gameMode, universe)
  
  // Get all investments from all teams
  const investmentCounts: Record<string, number> = {}
  const investmentNames: Record<string, string> = {}
  
  // Load investment names from JSON
  const investmentsData = await import("@/data/investments.json")
  const investments = investmentsData.default as Array<{ id: string; name: string }>
  investments.forEach(inv => {
    investmentNames[inv.id] = inv.name
  })
  
  // Count investments for each team
  for (const team of allTeams) {
    const { data, error } = await supabase
      .from("team_investments")
      .select("investment_id")
      .eq("team_id", team.id)
    
    if (!error && data) {
      data.forEach(item => {
        investmentCounts[item.investment_id] = (investmentCounts[item.investment_id] || 0) + 1
      })
    }
  }
  
  // Convert to array and sort by count (highest first)
  const results = Object.entries(investmentCounts)
    .map(([investment_id, teams_count]) => ({
      investment_id,
      investment_name: investmentNames[investment_id] || investment_id,
      teams_count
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
    const { data, error } = await supabase
      .from("game_state")
      .select("session_name, session_end_time, session_started_at")
      .not("session_name", "is", null)
      .order("session_started_at", { ascending: false })

    if (error || !data) {
      console.error("Error fetching sessions:", error)
      return []
    }

    // Get game_mode from teams for each session
    const sessionsWithMode: SessionInfo[] = []
    for (const session of data) {
      if (!session.session_name) continue
      
      // Get teams for this session to determine game_mode
      const { data: teams } = await supabase
        .from("teams")
        .select("game_mode")
        .eq("session_name", session.session_name)
        .limit(1)
      
      const game_mode = teams && teams.length > 0 ? teams[0].game_mode : null
      
      sessionsWithMode.push({
        session_name: session.session_name,
        session_end_time: session.session_end_time,
        game_mode: game_mode,
        session_started_at: session.session_started_at
      })
    }

    // Remove duplicates (same session_name)
    const uniqueSessions = new Map<string, SessionInfo>()
    sessionsWithMode.forEach(session => {
      if (!uniqueSessions.has(session.session_name)) {
        uniqueSessions.set(session.session_name, session)
      }
    })

    return Array.from(uniqueSessions.values())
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

