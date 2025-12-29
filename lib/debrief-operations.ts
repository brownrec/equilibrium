// Debrief operations for fetching historical data

import { supabase } from "./supabase"
import { getAllTeams, getTeamWonOrders, getBadgePathStatus, getAllBadgePathTeams, detectGreenwashingTeams } from "./team-operations"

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
  universe?: string
): Promise<TeamRoundData[]> {
  const allTeams = await getAllTeams(gameMode, universe)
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

