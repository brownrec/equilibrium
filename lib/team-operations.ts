// Team operations for Supabase

import { supabase } from "./supabase"
import type { Order, Bid } from "./game-utils"
import { isLargeCohortGame } from "./game-mode-utils"
import {
  ECO_GIFT_MIN_CREDITS,
  GameDifficulty,
  getOrderPayoutCredits,
  getStartingCreditsForDifficulty,
  scaleBadgeTargetScore,
  scaleRewardCredits,
} from "./balance-config"

export type TeamData = {
  id: string
  team_name: string
  strategy_profile?: "eco" | "sust" | "balanced" | null
  session_notes?: string | null
  credits: number
  eco_points: number
  env_points: number
  soc_points: number
  current_round: number
  consecutive_rounds_without_progress?: number
  is_bankrupt?: boolean
  game_mode?: string
  universe?: string | null // Changed to string for letter-based universes (A, B, C, etc.)
  session_name?: string | null // Session name to filter teams by session
  created_at?: string
}

type StrategyProfile = "eco" | "sust" | "balanced"

const normalizeTeamStrategyInput = (raw: unknown): StrategyProfile | null => {
  const profile = String(raw || "").trim().toLowerCase()
  if (!profile) return null
  if (profile === "sust" || profile.includes("sust") || profile.includes("sustain")) return "sust"
  if (profile === "balanced" || profile.includes("balanc") || profile === "bal") return "balanced"
  if (profile === "eco" || profile.includes("eco") || profile.includes("econom") || profile.includes("environmentalist")) return "eco"
  return null
}

const extractStrategyFromSessionNotes = (sessionNotes: unknown): StrategyProfile | null => {
  const notes = String(sessionNotes || "").trim()
  if (!notes) return null

  if (notes.startsWith("{")) {
    try {
      const parsed = JSON.parse(notes)
      const fromJson = normalizeTeamStrategyInput(parsed?.strategy_profile || parsed?.strategy || parsed?.dominance)
      if (fromJson) return fromJson
    } catch {
      // continue to regex fallback
    }
  }

  const lowerNotes = notes.toLowerCase()
  const markerMatch = lowerNotes.match(/strategy(?:_profile)?\s*[:=]\s*(eco|sust|sustainable|balanced|bal)/)
  if (!markerMatch) return null
  return normalizeTeamStrategyInput(markerMatch[1])
}

const mergeStrategyIntoSessionNotes = (sessionNotes: unknown, strategyProfile: StrategyProfile): string => {
  const notes = String(sessionNotes || "").trim()
  const marker = `strategy_profile=${strategyProfile}`
  if (!notes) return marker
  if (/strategy(?:_profile)?\s*[:=]\s*/i.test(notes)) {
    return notes.replace(/strategy(?:_profile)?\s*[:=]\s*(eco|sust|sustainable|balanced|bal)/i, marker)
  }
  return `${notes} | ${marker}`
}

export function getTeamStrategyProfile(team: Pick<TeamData, "strategy_profile" | "session_notes">): StrategyProfile | null {
  const persisted = normalizeTeamStrategyInput(team.strategy_profile)
  if (persisted) return persisted
  return extractStrategyFromSessionNotes(team.session_notes)
}

export async function setTeamStrategyProfile(
  teamId: string,
  strategyProfile: StrategyProfile
): Promise<boolean> {
  // #region agent log
  fetch('http://127.0.0.1:7779/ingest/c7fbb12b-1d53-4f22-bc6b-e6e558b4ff8f',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'ff01fd'},body:JSON.stringify({sessionId:'ff01fd',runId:'initial-debug',hypothesisId:'H1',location:'lib/team-operations.ts:setTeamStrategyProfile:start',message:'Attempting strategy_profile save',data:{teamId,strategyProfile},timestamp:Date.now()})}).catch(()=>{});
  // #endregion
  const withTimestamp = await supabase
    .from("teams")
    .update({
      strategy_profile: strategyProfile,
      updated_at: new Date().toISOString(),
    })
    .eq("id", teamId)

  if (!withTimestamp.error) {
    return true
  }

  const details = `${withTimestamp.error?.code || ""} ${withTimestamp.error?.message || ""} ${withTimestamp.error?.details || ""}`.toLowerCase()
  const missingUpdatedAtColumn =
    withTimestamp.error?.code === "42703" ||
    details.includes("updated_at") && (details.includes("column") || details.includes("schema cache"))
  const missingStrategyProfileColumn =
    (withTimestamp.error?.code === "42703" || withTimestamp.error?.code === "PGRST204") &&
    details.includes("strategy_profile") &&
    (details.includes("column") || details.includes("schema cache") || details.includes("could not find"))

  if (missingStrategyProfileColumn) {
    const existing = await supabase
      .from("teams")
      .select("session_notes")
      .eq("id", teamId)
      .single()

    if (existing.error) {
      // #region agent log
      fetch('http://127.0.0.1:7779/ingest/c7fbb12b-1d53-4f22-bc6b-e6e558b4ff8f',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'ff01fd'},body:JSON.stringify({sessionId:'ff01fd',runId:'initial-debug',hypothesisId:'H1',location:'lib/team-operations.ts:setTeamStrategyProfile:session-notes-read-error',message:'Could not read session_notes for strategy fallback',data:{teamId,code:existing.error?.code||null,message:existing.error?.message||null,details:existing.error?.details||null},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      console.error("Error reading team session notes for strategy fallback:", existing.error)
      return false
    }

    const mergedSessionNotes = mergeStrategyIntoSessionNotes(existing.data?.session_notes, strategyProfile)
    const withUpdatedAt = await supabase
      .from("teams")
      .update({
        session_notes: mergedSessionNotes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", teamId)

    if (!withUpdatedAt.error) {
      // #region agent log
      fetch('http://127.0.0.1:7779/ingest/c7fbb12b-1d53-4f22-bc6b-e6e558b4ff8f',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'ff01fd'},body:JSON.stringify({sessionId:'ff01fd',runId:'initial-debug',hypothesisId:'H1',location:'lib/team-operations.ts:setTeamStrategyProfile:session-notes-success',message:'Stored strategy in session_notes fallback',data:{teamId,strategyProfile},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      return true
    }

    const retryWithoutUpdatedAt = await supabase
      .from("teams")
      .update({
        session_notes: mergedSessionNotes,
      })
      .eq("id", teamId)

    if (retryWithoutUpdatedAt.error) {
      // #region agent log
      fetch('http://127.0.0.1:7779/ingest/c7fbb12b-1d53-4f22-bc6b-e6e558b4ff8f',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'ff01fd'},body:JSON.stringify({sessionId:'ff01fd',runId:'initial-debug',hypothesisId:'H1',location:'lib/team-operations.ts:setTeamStrategyProfile:session-notes-write-error',message:'Failed writing strategy fallback to session_notes',data:{teamId,code:retryWithoutUpdatedAt.error?.code||null,message:retryWithoutUpdatedAt.error?.message||null,details:retryWithoutUpdatedAt.error?.details||null},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      console.error("Error writing team session notes for strategy fallback:", retryWithoutUpdatedAt.error)
      return false
    }

    // #region agent log
    fetch('http://127.0.0.1:7779/ingest/c7fbb12b-1d53-4f22-bc6b-e6e558b4ff8f',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'ff01fd'},body:JSON.stringify({sessionId:'ff01fd',runId:'initial-debug',hypothesisId:'H1',location:'lib/team-operations.ts:setTeamStrategyProfile:session-notes-success-no-updated-at',message:'Stored strategy in session_notes fallback without updated_at',data:{teamId,strategyProfile},timestamp:Date.now()})}).catch(()=>{});
    // #endregion
    return true
  }

  if (!missingUpdatedAtColumn) {
    // #region agent log
    fetch('http://127.0.0.1:7779/ingest/c7fbb12b-1d53-4f22-bc6b-e6e558b4ff8f',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'ff01fd'},body:JSON.stringify({sessionId:'ff01fd',runId:'initial-debug',hypothesisId:'H1',location:'lib/team-operations.ts:setTeamStrategyProfile:primary-error',message:'Primary strategy_profile update failed with non-updated_at error',data:{teamId,code:withTimestamp.error?.code||null,message:withTimestamp.error?.message||null,details:withTimestamp.error?.details||null},timestamp:Date.now()})}).catch(()=>{});
    // #endregion
    console.error("Error updating team strategy profile:", withTimestamp.error)
    return false
  }

  const fallback = await supabase
    .from("teams")
    .update({
      strategy_profile: strategyProfile,
    })
    .eq("id", teamId)

  if (fallback.error) {
    // #region agent log
    fetch('http://127.0.0.1:7779/ingest/c7fbb12b-1d53-4f22-bc6b-e6e558b4ff8f',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'ff01fd'},body:JSON.stringify({sessionId:'ff01fd',runId:'initial-debug',hypothesisId:'H1',location:'lib/team-operations.ts:setTeamStrategyProfile:fallback-error',message:'Fallback strategy_profile update also failed',data:{teamId,code:fallback.error?.code||null,message:fallback.error?.message||null,details:fallback.error?.details||null},timestamp:Date.now()})}).catch(()=>{});
    // #endregion
    console.error("Error updating team strategy profile:", fallback.error)
    return false
  }

  // #region agent log
  fetch('http://127.0.0.1:7779/ingest/c7fbb12b-1d53-4f22-bc6b-e6e558b4ff8f',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'ff01fd'},body:JSON.stringify({sessionId:'ff01fd',runId:'initial-debug',hypothesisId:'H1',location:'lib/team-operations.ts:setTeamStrategyProfile:fallback-success',message:'Fallback strategy_profile update succeeded',data:{teamId,strategyProfile},timestamp:Date.now()})}).catch(()=>{});
  // #endregion
  return true
}

export type SurveyPreferences = {
  optedIn: boolean
  email: string
}

export type EcoGiftStatus = {
  teamId: string
  isEcoWinner: boolean
  isGiftEligible: boolean
}

export function sortTeamsByEco(teams: TeamData[]): TeamData[] {
  return [...teams].sort((a, b) => {
    if (b.eco_points !== a.eco_points) return b.eco_points - a.eco_points
    if (b.env_points !== a.env_points) return b.env_points - a.env_points
    if (b.soc_points !== a.soc_points) return b.soc_points - a.soc_points
    return b.credits - a.credits
  })
}

export function getEcoGiftStatuses(
  teams: TeamData[],
  gameMode: string,
  minCredits: number = ECO_GIFT_MIN_CREDITS
): EcoGiftStatus[] {
  const universeScoped = isLargeCohortGame(gameMode)
  const maxEcoByScope = new Map<string, number>()

  teams.forEach((team) => {
    const scopeKey = universeScoped ? (team.universe || "Unassigned") : "global"
    const currentMax = maxEcoByScope.get(scopeKey)
    if (currentMax === undefined || team.eco_points > currentMax) {
      maxEcoByScope.set(scopeKey, team.eco_points)
    }
  })

  return teams.map((team) => {
    const scopeKey = universeScoped ? (team.universe || "Unassigned") : "global"
    const maxEco = maxEcoByScope.get(scopeKey)
    const isEcoWinner = maxEco !== undefined && team.eco_points === maxEco
    return {
      teamId: team.id,
      isEcoWinner,
      isGiftEligible: isEcoWinner && team.credits >= minCredits,
    }
  })
}

const parsePhaseWithSurveyMeta = (rawPhase: string | null | undefined): {
  phase: string
  survey: SurveyPreferences
} => {
  const defaultValue = {
    phase: rawPhase || "lobby",
    survey: {
      optedIn: false,
      email: "",
    },
  }

  if (!rawPhase) return defaultValue
  if (!rawPhase.trim().startsWith("{")) return defaultValue

  try {
    const parsed = JSON.parse(rawPhase)
    const phase = typeof parsed?.phase === "string" && parsed.phase.trim().length > 0 ? parsed.phase : "lobby"
    const optedIn = parsed?.surveyOptIn === true
    const email = typeof parsed?.surveyEmail === "string" ? parsed.surveyEmail.trim() : ""
    return {
      phase,
      survey: {
        optedIn,
        email,
      },
    }
  } catch {
    return defaultValue
  }
}

const encodePhaseWithSurveyMeta = (phase: string, survey: SurveyPreferences): string => {
  if (!survey.optedIn && !survey.email) {
    return phase || "lobby"
  }
  return JSON.stringify({
    phase: phase || "lobby",
    surveyOptIn: survey.optedIn,
    surveyEmail: survey.email || "",
  })
}

// Load team data
export async function loadTeamData(teamId: string): Promise<TeamData | null> {
  const { data, error } = await supabase
    .from("teams")
    .select("*")
    .eq("id", teamId)
    .single()

  if (error) {
    console.error("Error loading team:", error)
    return null
  }

  return data
}

// Update team stats
export async function updateTeamStats(
  teamId: string,
  updates: Partial<TeamData>
): Promise<boolean> {
  const withTimestamp = await supabase
    .from("teams")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("id", teamId)

  if (!withTimestamp.error) {
    return true
  }

  const details = `${withTimestamp.error?.code || ""} ${withTimestamp.error?.message || ""} ${withTimestamp.error?.details || ""}`.toLowerCase()
  const missingUpdatedAtColumn =
    withTimestamp.error?.code === "42703" ||
    (details.includes("updated_at") && (details.includes("column") || details.includes("schema cache")))

  if (!missingUpdatedAtColumn) {
    console.error("Error updating team:", withTimestamp.error)
    return false
  }

  const fallback = await supabase
    .from("teams")
    .update({
      ...updates,
    })
    .eq("id", teamId)

  if (fallback.error) {
    console.error("Error updating team:", fallback.error)
    return false
  }

  return true
}

// Purchase investment (or remove if already purchased - toggle)
export async function purchaseInvestment(
  teamId: string,
  investmentId: string
): Promise<boolean> {
  const { error } = await supabase
    .from("team_investments")
    .insert({
      team_id: teamId,
      investment_id: investmentId,
    })

  if (error) {
    console.error("Error purchasing investment:", error)
    return false
  }

  return true
}

// Remove investment purchase
export async function removeInvestment(
  teamId: string,
  investmentId: string
): Promise<boolean> {
  const { error } = await supabase
    .from("team_investments")
    .delete()
    .eq("team_id", teamId)
    .eq("investment_id", investmentId)

  if (error) {
    console.error("Error removing investment:", error)
    return false
  }

  return true
}

// Get purchased investments for a team
export async function getPurchasedInvestments(
  teamId: string
): Promise<string[]> {
  const { data, error } = await supabase
    .from("team_investments")
    .select("investment_id")
    .eq("team_id", teamId)

  if (error) {
    console.error("Error loading investments:", error)
    return []
  }

  return data.map((item) => item.investment_id)
}

// Submit bid
export async function submitBid(
  teamId: string,
  orderId: string,
  round: number,
  bidAmount: number
): Promise<boolean> {
  const { error } = await supabase
    .from("team_bids")
    .upsert({
      team_id: teamId,
      order_id: orderId,
      round: round,
      bid_amount: bidAmount,
    }, {
      onConflict: "team_id,order_id,round"
    })

  if (error) {
    console.error("Error submitting bid:", error)
    return false
  }

  return true
}

// Get team's bid for current round
export async function getTeamBid(
  teamId: string,
  round: number
): Promise<{ order_id: string; bid_amount: number } | null> {
  const bids = await getTeamBids(teamId, round)
  return bids.length > 0 ? bids[0] : null
}

// Get all team bids for current round
export async function getTeamBids(
  teamId: string,
  round: number
): Promise<Array<{ order_id: string; bid_amount: number }>> {
  const { data, error } = await supabase
    .from("team_bids")
    .select("order_id, bid_amount")
    .eq("team_id", teamId)
    .eq("round", round)
    .order("order_id", { ascending: true })

  if (error || !data) {
    return []
  }

  return data
}

// Get all bids for a round (for winner calculation)
// Optionally filtered by universe (via team_ids)
export async function getAllBidsForRound(
  round: number,
  teamIds?: string[]
): Promise<Array<{ team_id: string; order_id: string; bid_amount: number }>> {
  let query = supabase
    .from("team_bids")
    .select("team_id, order_id, bid_amount")
    .eq("round", round)
  
  if (teamIds && teamIds.length > 0) {
    query = query.in("team_id", teamIds)
  }

  const { data, error } = await query

  if (error || !data) {
    return []
  }

  return data
}

// Record won order
export async function recordWonOrder(
  teamId: string,
  orderId: string,
  round: number,
  revenue: number
): Promise<boolean> {
  const { error } = await supabase
    .from("team_won_orders")
    .upsert({
      team_id: teamId,
      order_id: orderId,
      round: round,
      revenue: revenue,
    }, {
      onConflict: "team_id,order_id,round"
    })

  if (error) {
    console.error("Error recording won order:", error)
    return false
  }

  return true
}

// Get game state
export async function getGameState(sessionName?: string | null): Promise<{
  current_round: number
  game_phase: string
  round_ended: boolean
  round_start_time?: string | null
  round_duration_seconds?: number
  session_name?: string | null
  session_started_at?: string | null
  session_end_time?: string | null
} | null> {
  try {
    const scopedSessionName = sessionName?.trim()
    let query = supabase
      .from("game_state")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)

    if (scopedSessionName) {
      query = query.eq("session_name", scopedSessionName)
    }

    const { data, error } = await query.maybeSingle()

    if (error) {
      console.error("Error fetching game state:", error)
      // If error is about multiple rows, try to get the first one
      if (error.code === "PGRST116") {
        const { data: allData } = await supabase
          .from("game_state")
          .select("*")
          .order("updated_at", { ascending: false })
          .limit(1)
        
        if (allData && allData.length > 0) {
          return allData[0]
        }
      }
      // Return default state if error (but log it for debugging)
      return { 
        current_round: 1, 
        game_phase: "lobby", 
        round_ended: false, 
        round_duration_seconds: 240,
        session_name: null,
        session_started_at: null,
        session_end_time: null
      }
    }

    if (!data) {
      // No game state exists yet - return default
      return { 
        current_round: 1, 
        game_phase: "lobby", 
        round_ended: false, 
        round_duration_seconds: 240,
        session_name: null,
        session_started_at: null,
        session_end_time: null
      }
    }

    return data
  } catch (err) {
    console.error("Unexpected error in getGameState:", err)
    return { 
      current_round: 1, 
      game_phase: "lobby", 
      round_ended: false, 
      round_duration_seconds: 240,
      session_name: null,
      session_started_at: null,
      session_end_time: null
    }
  }
}

// Update game state
export async function updateGameState(updates: {
  current_round?: number
  game_phase?: string
  round_ended?: boolean
  round_start_time?: string | null
  round_duration_seconds?: number
  session_name?: string | null
  session_started_at?: string | null
  session_end_time?: string | null
}, sessionName?: string | null): Promise<boolean> {
  try {
    const scopedSessionName = sessionName?.trim()
    const targetSessionName =
      scopedSessionName ||
      (updates.session_name !== undefined && updates.session_name !== null ? updates.session_name.trim() : null)

    let currentStateQuery = supabase
      .from("game_state")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)

    if (targetSessionName) {
      currentStateQuery = currentStateQuery.eq("session_name", targetSessionName)
    }

    const { data: currentState } = await currentStateQuery.maybeSingle()

    // Prepare the update object, merging with existing values
    // Only include fields that exist in the schema to avoid errors
    const updateData: any = {
      current_round: updates.current_round !== undefined ? updates.current_round : (currentState?.current_round || 1),
      game_phase: updates.game_phase !== undefined ? updates.game_phase : (currentState?.game_phase || "lobby"),
      round_ended: updates.round_ended !== undefined ? updates.round_ended : (currentState?.round_ended || false),
      updated_at: new Date().toISOString(),
    }

    // Only include timer fields if they're being updated (they might not exist in schema)
    if (updates.round_start_time !== undefined || currentState?.round_start_time !== undefined) {
      updateData.round_start_time = updates.round_start_time !== undefined ? updates.round_start_time : (currentState?.round_start_time || null)
    }
    if (updates.round_duration_seconds !== undefined || currentState?.round_duration_seconds !== undefined) {
      updateData.round_duration_seconds = updates.round_duration_seconds !== undefined ? updates.round_duration_seconds : (currentState?.round_duration_seconds || 240)
    }
    
    // Include session fields if they're being updated or exist
    if (updates.session_name !== undefined || currentState?.session_name !== undefined || targetSessionName) {
      updateData.session_name =
        updates.session_name !== undefined
          ? updates.session_name
          : (currentState?.session_name ?? targetSessionName ?? null)
    }
    if (updates.session_started_at !== undefined || currentState?.session_started_at !== undefined) {
      updateData.session_started_at = updates.session_started_at !== undefined ? updates.session_started_at : (currentState?.session_started_at || null)
    }
    if (updates.session_end_time !== undefined || currentState?.session_end_time !== undefined) {
      updateData.session_end_time = updates.session_end_time !== undefined ? updates.session_end_time : (currentState?.session_end_time || null)
    }

    if (currentState && currentState.id) {
      // Update existing row
      const { error, data } = await supabase
        .from("game_state")
        .update(updateData)
        .eq("id", currentState.id)
        .select()

      if (error) {
        console.error("Error updating game state:", error)
        console.error("Error details:", JSON.stringify(error, null, 2))
        return false
      }
      
      if (!data || data.length === 0) {
        console.error("Update succeeded but no rows were updated. This might be a RLS issue.")
        return false
      }
    } else {
      // No row exists, create one
      const { error, data } = await supabase
        .from("game_state")
        .insert(updateData)
        .select()

      if (error) {
        console.error("Error creating game state:", error)
        console.error("Error details:", JSON.stringify(error, null, 2))
        return false
      }
      
      if (!data || data.length === 0) {
        console.error("Insert succeeded but no rows were created. This might be a RLS issue.")
        return false
      }
    }

    return true
  } catch (err) {
    console.error("Unexpected error in updateGameState:", err)
    return false
  }
}

export async function getSurveyPreferences(sessionName?: string | null): Promise<SurveyPreferences> {
  const gameState = await getGameState(sessionName)
  const parsed = parsePhaseWithSurveyMeta(gameState?.game_phase)
  return parsed.survey
}

export async function setSurveyPreferences(preferences: SurveyPreferences): Promise<boolean> {
  const gameState = await getGameState()
  const parsed = parsePhaseWithSurveyMeta(gameState?.game_phase)
  const nextPhase = encodePhaseWithSurveyMeta(parsed.phase, {
    optedIn: preferences.optedIn,
    email: preferences.email.trim(),
  })
  return updateGameState({ game_phase: nextPhase })
}

export async function upsertSurveySessionRegistration(
  sessionName: string,
  preferences: SurveyPreferences
): Promise<boolean> {
  if (!sessionName || sessionName.trim().length === 0) return false
  const { error } = await supabase
    .from("survey_session_regs")
    .upsert(
      {
        session_name: sessionName.trim(),
        survey_opt_in: preferences.optedIn,
        survey_email: preferences.email.trim() || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "session_name" }
    )
  if (error) {
    console.error("Error upserting survey session registration:", error)
    return false
  }
  return true
}

export async function markSurveySessionEnded(
  sessionName: string,
  preferences: SurveyPreferences
): Promise<boolean> {
  if (!sessionName || sessionName.trim().length === 0) return false
  const { error } = await supabase
    .from("survey_session_regs")
    .upsert(
      {
        session_name: sessionName.trim(),
        survey_opt_in: preferences.optedIn,
        survey_email: preferences.email.trim() || null,
        ended_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "session_name" }
    )
  if (error) {
    console.error("Error marking survey session ended:", error)
    return false
  }
  return true
}

export async function getSurveySessionRegistration(sessionName: string): Promise<SurveyPreferences> {
  const normalizedSession = (sessionName || "").trim()
  if (!normalizedSession) return { optedIn: false, email: "" }
  try {
    const { data, error } = await supabase
      .from("survey_session_regs")
      .select("survey_opt_in, survey_email")
      .eq("session_name", normalizedSession)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error || !data) {
      return { optedIn: false, email: "" }
    }

    return {
      optedIn: data.survey_opt_in === true,
      email: String(data.survey_email || "").trim(),
    }
  } catch {
    return { optedIn: false, email: "" }
  }
}

export async function createContactRegistration(input: {
  fullName: string
  email: string
  message: string
  source?: string
}): Promise<boolean> {
  const { fullName, email, message, source } = input
  if (!fullName.trim() || !email.trim() || !message.trim()) return false
  const { error } = await supabase.from("contact_regs").insert({
    full_name: fullName.trim(),
    email: email.trim(),
    message: message.trim(),
    source: (source || "unknown").trim(),
    created_at: new Date().toISOString(),
  })
  if (error) {
    console.error("Error creating contact registration:", error)
    return false
  }
  return true
}

// Get all teams (optionally filtered by game mode, universe, and session)
export async function getAllTeams(
  gameMode?: string, 
  universe?: string | number | "all",
  sessionName?: string | null
): Promise<TeamData[]> {
  // If sessionName is provided, verify it's an active session
  if (sessionName) {
    try {
      const gameState = await getGameState(sessionName)
      const sessionNameMatches = gameState?.session_name && String(gameState.session_name).trim() === String(sessionName).trim()
      
      // Session is ended only if session_end_time exists AND has a value
      const hasEndTime = gameState?.session_end_time !== null && 
                        gameState?.session_end_time !== undefined && 
                        String(gameState.session_end_time).trim().length > 0
      const isSessionEnded = hasEndTime
      
      const isSessionActive = sessionNameMatches && !isSessionEnded
      
      if (!isSessionActive) {
        // Session doesn't exist, doesn't match, or has ended - return empty array
        console.log(`Session "${sessionName}" is not active - matches: ${sessionNameMatches}, ended: ${isSessionEnded} - returning empty team list`)
        return []
      }
    } catch (error) {
      console.error("Error verifying session in getAllTeams:", error)
      // If we can't verify the session, return empty array to be safe
      return []
    }
  } else {
    // No session name provided - don't show any teams (only show teams from active sessions)
    return []
  }
  
  let query = supabase
    .from("teams")
    .select("*")
  
  if (gameMode) {
    query = query.eq("game_mode", gameMode)
  }
  
  if (universe !== undefined && universe !== "all") {
    // Convert number to letter if needed
    const universeValue = typeof universe === "number" ? String.fromCharCode(64 + universe) : universe
    query = query.eq("universe", universeValue)
  }
  
  // Filter by active session name
  if (sessionName) {
    query = query.eq("session_name", sessionName)
  }
  
  query = query.order("created_at", { ascending: true })

  const { data, error } = await query

  if (error || !data) {
    return []
  }

  return data
}

// Get all universes for a game mode (returns letters: A, B, C, etc.)
export async function getUniversesForGameMode(gameMode: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("teams")
    .select("universe")
    .eq("game_mode", gameMode)
    .not("universe", "is", null)
    .order("universe", { ascending: true })

  if (error || !data) {
    return []
  }

  // Get unique universe letters
  const universeSet = new Set((data || []).map(t => t.universe).filter((u): u is string => !!u))
  const uniqueUniverses = Array.from(universeSet)
  return uniqueUniverses.sort()
}

// Allocate teams to universes randomly with constraints
// Target: 10 teams per universe, min 7-8, max 10-11
export async function allocateTeamsToUniverses(gameMode: string, sessionName?: string | null): Promise<boolean> {
  try {
    // Get current session name if not provided
    let currentSessionName = sessionName
    if (!currentSessionName) {
      const gameState = await getGameState()
      currentSessionName = (gameState?.session_name && !gameState?.session_end_time) 
        ? gameState.session_name 
        : null
    }
    
    // Get all teams for this game mode from the current active session
    const allTeams = await getAllTeams(gameMode, "all", currentSessionName)
    
    if (allTeams.length === 0) {
      return false
    }

    // Calculate number of universes needed
    // Target: 10 teams per universe
    const targetTeamsPerUniverse = 10
    const minTeamsPerUniverse = 7
    const maxTeamsPerUniverse = 11
    
    let numUniverses = Math.ceil(allTeams.length / targetTeamsPerUniverse)
    
    // Ensure we don't have too few teams per universe
    if (allTeams.length / numUniverses < minTeamsPerUniverse) {
      numUniverses = Math.floor(allTeams.length / minTeamsPerUniverse)
    }
    
    // Ensure we don't have too many teams per universe
    if (allTeams.length / numUniverses > maxTeamsPerUniverse) {
      numUniverses = Math.ceil(allTeams.length / maxTeamsPerUniverse)
    }
    
    // Shuffle teams randomly
    const shuffledTeams = [...allTeams].sort(() => Math.random() - 0.5)
    
    // Allocate teams to universes
    const universeLetters = Array.from({ length: numUniverses }, (_, i) => String.fromCharCode(65 + i)) // A, B, C, etc.
    const teamsPerUniverse = Math.floor(shuffledTeams.length / numUniverses)
    const remainder = shuffledTeams.length % numUniverses
    
    let teamIndex = 0
    const updates: Array<{ id: string; universe: string }> = []
    
    for (let i = 0; i < numUniverses; i++) {
      const universeLetter = universeLetters[i]
      // Distribute remainder teams to first few universes
      const teamsInThisUniverse = teamsPerUniverse + (i < remainder ? 1 : 0)
      
      for (let j = 0; j < teamsInThisUniverse; j++) {
        if (teamIndex < shuffledTeams.length) {
          updates.push({
            id: shuffledTeams[teamIndex].id,
            universe: universeLetter
          })
          teamIndex++
        }
      }
    }
    
    // Update all teams in batch
    for (const update of updates) {
      const { error } = await supabase
        .from("teams")
        .update({ universe: update.universe })
        .eq("id", update.id)
      
      if (error) {
        console.error(`Error updating team ${update.id}:`, error)
        return false
      }
    }
    
    return true
  } catch (error) {
    console.error("Error allocating teams to universes:", error)
    return false
  }
}

// Get all won orders for a team
export async function getTeamWonOrders(
  teamId: string
): Promise<Array<{ order_id: string; round: number; revenue: number }>> {
  const { data, error } = await supabase
    .from("team_won_orders")
    .select("order_id, round, revenue")
    .eq("team_id", teamId)
    .order("round", { ascending: true })

  if (error || !data) {
    return []
  }

  return data
}

// Get all won orders across teams.
// When sessionName is provided, results are scoped to that session only.
export async function getAllWonOrders(
  sessionName?: string | null
): Promise<Array<{ order_id: string; round: number }>> {
  if (sessionName && sessionName.trim().length > 0) {
    const { data: sessionTeams, error: teamsError } = await supabase
      .from("teams")
      .select("id")
      .eq("session_name", sessionName.trim())

    if (teamsError || !sessionTeams || sessionTeams.length === 0) {
      return []
    }

    const teamIds = sessionTeams.map((team) => team.id).filter(Boolean)
    if (teamIds.length === 0) {
      return []
    }

    const { data, error } = await supabase
      .from("team_won_orders")
      .select("order_id, round")
      .in("team_id", teamIds)
      .order("round", { ascending: true })

    if (error || !data) {
      return []
    }

    return data
  }

  const { data, error } = await supabase
    .from("team_won_orders")
    .select("order_id, round")
    .order("round", { ascending: true })

  if (error || !data) {
    return []
  }

  return data
}

// Admin function: Calculate winners for a round and update all teams
// Optionally filtered by game mode and universe
export async function calculateRoundWinners(
  round: number, 
  orders: Array<{ id: string; revenue: number; min_bid?: number }>,
  gameMode?: string,
  universe?: number,
  difficulty: GameDifficulty = "educative"
): Promise<boolean> {
  try {
    // Import game utils
    const { calculateOrderWinner } = await import("./game-utils")
    
    // Get teams filtered by game mode and universe
    const allTeams = await getAllTeams(gameMode, universe)
    const teamIds = allTeams.map(t => t.id)
    
    // Get all bids for this round (filtered by universe if specified)
    const allBids = await getAllBidsForRound(round, teamIds.length > 0 ? teamIds : undefined)
    
    // Process each order
    for (const order of orders) {
      const orderBids = allBids.filter(b => b.order_id === order.id)
      if (orderBids.length === 0) continue
      
      // Get team stats for each bidder
      const bidsWithStats: Bid[] = orderBids.map(bid => {
        const team = allTeams.find(t => t.id === bid.team_id)
        return {
          orderId: bid.order_id,
          bidAmount: bid.bid_amount,
          teamId: bid.team_id,
          teamCredits: team?.credits || 0,
          teamStats: {
            eco: team?.eco_points || 0,
            env: team?.env_points || 0,
            soc: team?.soc_points || 0,
          },
        }
      })
      
      // Get full order details for winner calculation
      const fullOrder = orders.find(o => o.id === order.id) as Order
      if (!fullOrder) continue
      
      // Calculate winner
      const winner = calculateOrderWinner(fullOrder, bidsWithStats)
      
      if (winner && winner.teamId) {
        // Record win
        await recordWonOrder(winner.teamId, order.id, round, order.revenue)
        
        // Update winning team's credits
        const winningTeam = allTeams.find(t => t.id === winner.teamId)
        if (winningTeam) {
          const payoutCredits = getOrderPayoutCredits(
            { revenue: order.revenue, min_bid: order.min_bid ?? winner.bidAmount },
            winner.bidAmount,
            difficulty
          )
          const newCredits = winningTeam.credits + payoutCredits
          await updateTeamStats(winner.teamId, { credits: newCredits })
        }
      }
    }
    
    // Update progress tracking for all teams
    for (const team of allTeams) {
      const wonOrders = await getTeamWonOrders(team.id)
      const wonThisRound = wonOrders.some(w => w.round === round)
      
      const madeProgress = wonThisRound
      const currentConsecutive = team.consecutive_rounds_without_progress || 0
      const newConsecutive = madeProgress ? 0 : currentConsecutive + 1
      
      await updateTeamStats(team.id, {
        consecutive_rounds_without_progress: newConsecutive,
      })
    }
    
    return true
  } catch (error) {
    console.error("Error calculating round winners:", error)
    return false
  }
}

// Submit contribution for collective action scenario
export async function submitContribution(
  teamId: string,
  scenarioId: string,
  round: number,
  amount: number
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from("scenario_contributions")
      .upsert({
        team_id: teamId,
        scenario_id: scenarioId,
        round: round,
        contribution_amount: amount,
      }, {
        onConflict: "team_id,scenario_id,round"
      })

    if (error) {
      console.error("Error submitting contribution:", error)
      return false
    }

    return true
  } catch (error) {
    console.error("Error submitting contribution:", error)
    return false
  }
}

// Get contribution for a team
export async function getTeamContribution(
  teamId: string,
  scenarioId: string,
  round: number
): Promise<number | null> {
  try {
    const { data, error } = await supabase
      .from("scenario_contributions")
      .select("contribution_amount")
      .eq("team_id", teamId)
      .eq("scenario_id", scenarioId)
      .eq("round", round)
      .single()

    if (error || !data) {
      return null
    }

    return data.contribution_amount
  } catch (error) {
    console.error("Error getting contribution:", error)
    return null
  }
}

// Get all contributions for a scenario and round
export async function getAllContributions(
  scenarioId: string,
  round: number
): Promise<Array<{ team_id: string; contribution_amount: number }>> {
  try {
    const { data, error } = await supabase
      .from("scenario_contributions")
      .select("team_id, contribution_amount")
      .eq("scenario_id", scenarioId)
      .eq("round", round)

    if (error || !data) {
      return []
    }

    return data
  } catch (error) {
    console.error("Error getting all contributions:", error)
    return []
  }
}

// Process collective action scenario at round end
export async function processCollectiveAction(
  scenarioId: string,
  round: number,
  targetCredits: number,
  bonusPoints: number,
  bonusType: "eco_points" | "env_points" | "soc_points",
  teamIds?: string[]
): Promise<boolean> {
  try {
    // Get all contributions
    const contributions = await getAllContributions(scenarioId, round)
    const totalContributions = contributions.reduce((sum, c) => sum + c.contribution_amount, 0)

    if (totalContributions >= targetCredits) {
      // Success: Add bonus points to all teams
      const allTeams = teamIds && teamIds.length > 0
        ? (await Promise.all(teamIds.map((teamId) => loadTeamData(teamId)))).filter((team): team is TeamData => !!team)
        : await getAllTeams()
      for (const team of allTeams) {
        const updates: any = {}
        if (bonusType === "eco_points") {
          updates.eco_points = (team.eco_points || 0) + bonusPoints
        } else if (bonusType === "env_points") {
          updates.env_points = (team.env_points || 0) + bonusPoints
        } else if (bonusType === "soc_points") {
          updates.soc_points = (team.soc_points || 0) + bonusPoints
        }
        await updateTeamStats(team.id, updates)
      }
      return true
    } else {
      // Failure: Deduct contributed credits from teams (already deducted when contributed)
      // No additional action needed - credits were already deducted when contribution was made
      return false
    }
  } catch (error) {
    console.error("Error processing collective action:", error)
    return false
  }
}

// Process reward pooling scenario
export async function processRewardPool(
  scenarioId: string,
  round: number,
  scoreType: "eco_points" | "env_points" | "soc_points",
  rewards: Array<{ rank: number; credits: number }>,
  teamIds?: string[]
): Promise<Array<{ team_id: string; team_name: string; rank: number; credits: number; score: number }>> {
  try {
    // Get all teams
    const allTeams = teamIds && teamIds.length > 0
      ? (await Promise.all(teamIds.map((teamId) => loadTeamData(teamId)))).filter((team): team is TeamData => !!team)
      : await getAllTeams()
    
    // Sort teams by the specified score type (descending)
    const sortedTeams = [...allTeams].sort((a, b) => {
      const aScore = scoreType === "eco_points" ? (a.eco_points || 0) 
                   : scoreType === "env_points" ? (a.env_points || 0)
                   : (a.soc_points || 0)
      const bScore = scoreType === "eco_points" ? (b.eco_points || 0)
                   : scoreType === "env_points" ? (b.env_points || 0)
                   : (b.soc_points || 0)
      return bScore - aScore // Descending order
    })
    
    // Distribute rewards to top teams
    const rewardResults: Array<{ team_id: string; team_name: string; rank: number; credits: number; score: number }> = []
    
    for (const reward of rewards) {
      if (sortedTeams.length >= reward.rank) {
        const team = sortedTeams[reward.rank - 1] // rank is 1-based, array is 0-based
        const teamScore = scoreType === "eco_points" ? (team.eco_points || 0)
                        : scoreType === "env_points" ? (team.env_points || 0)
                        : (team.soc_points || 0)
        
        // Update team credits
        const newCredits = (team.credits || 0) + reward.credits
        await updateTeamStats(team.id, { credits: newCredits })
        
        rewardResults.push({
          team_id: team.id,
          team_name: team.team_name,
          rank: reward.rank,
          credits: reward.credits,
          score: teamScore
        })
      }
    }
    
    // Store reward results in a table for later retrieval
    // We'll use team_won_orders table with a special marker, or create a new table
    // For now, we'll return the results and the admin/player pages can display them
    
    return rewardResults
  } catch (error) {
    console.error("Error processing reward pool:", error)
    return []
  }
}

// Get reward pool results for a team
export async function getTeamRewardPoolResult(
  teamId: string,
  scenarioId: string,
  round: number
): Promise<{ rank: number; credits: number; score: number } | null> {
  // This will be called by the player dashboard to check if they received a reward
  // For now, we'll need to recalculate or store results
  // Let's create a simple storage mechanism using a new table or existing structure
  // For simplicity, we'll return null and handle it in the UI by checking all teams
  return null
}

// Opt into badge path (Scenario 3 - Round 1)
export async function optIntoBadgePath(teamId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from("team_badge_path")
      .upsert({
        team_id: teamId,
        opted_in: true,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: "team_id"
      })

    if (error) {
      // If table doesn't exist, log warning but don't crash
      console.warn("Error opting into badge path (table may not exist yet):", error.message)
      return false
    }

    return true
  } catch (error) {
    console.error("Error opting into badge path:", error)
    return false
  }
}

// Get badge path status for a team
export async function getBadgePathStatus(teamId: string): Promise<{
  opted_in: boolean;
  group_type: "threatening" | "incentivizing" | null;
  greenwashing_penalized: boolean;
} | null> {
  try {
    const { data, error } = await supabase
      .from("team_badge_path")
      .select("opted_in, group_type, greenwashing_penalized")
      .eq("team_id", teamId)
      .single()

    // If table doesn't exist or no data found, return default
    if (error) {
      // PGRST116 means no rows found, which is fine
      if (error.code === 'PGRST116') {
        return { opted_in: false, group_type: null, greenwashing_penalized: false }
      }
      // Other errors might mean table doesn't exist - return default safely
      console.warn("Error getting badge path status (table may not exist yet):", error.message)
      return { opted_in: false, group_type: null, greenwashing_penalized: false }
    }

    if (!data) {
      return { opted_in: false, group_type: null, greenwashing_penalized: false }
    }

    return {
      opted_in: data.opted_in || false,
      group_type: data.group_type as "threatening" | "incentivizing" | null,
      greenwashing_penalized: data.greenwashing_penalized || false,
    }
  } catch (error) {
    // Catch any unexpected errors and return safe default
    console.error("Error getting badge path status:", error)
    return { opted_in: false, group_type: null, greenwashing_penalized: false }
  }
}

// Get all teams that opted into badge path
export async function getAllBadgePathTeams(): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from("team_badge_path")
      .select("team_id")
      .eq("opted_in", true)

    if (error || !data) {
      return []
    }

    return data.map(row => row.team_id)
  } catch (error) {
    console.error("Error getting badge path teams:", error)
    return []
  }
}

const resolveTeamStrategy = (team: TeamData): "eco" | "sust" | "balanced" => {
  const profile = getTeamStrategyProfile(team)
  if (profile) return profile
  const eco = Number(team.eco_points || 0)
  const env = Number(team.env_points || 0)
  const soc = Number(team.soc_points || 0)
  if (eco >= env && eco >= soc) return "eco"
  if (env + soc > eco) return "sust"
  return "balanced"
}

type TeamScenarioListItem = { team_id: string; team_name: string }

export type GreenwashingScenarioAssignments = {
  greenwashingTeams: TeamScenarioListItem[]
  penalizedTeams: TeamScenarioListItem[]
  threateningTeams: TeamScenarioListItem[]
  incentivizingTeams: TeamScenarioListItem[]
}

const shuffleTeamIds = (teamIds: string[]): string[] => {
  const list = [...teamIds]
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = list[i]
    list[i] = list[j]
    list[j] = tmp
  }
  return list
}

export async function getGreenwashingScenarioAssignments(
  investment1Id: string,
  investment2Id: string,
  gameMode?: string,
  sessionName?: string | null
): Promise<GreenwashingScenarioAssignments> {
  const emptyAssignments: GreenwashingScenarioAssignments = {
    greenwashingTeams: [],
    penalizedTeams: [],
    threateningTeams: [],
    incentivizingTeams: [],
  }

  try {
    const allTeams = await getAllTeams(gameMode, "all", sessionName)
    if (allTeams.length === 0) return emptyAssignments

    const eligibleTeams = allTeams.filter((team) => {
      const strategy = resolveTeamStrategy(team)
      return strategy === "sust" || strategy === "balanced"
    })

    const greenwashingTeams: TeamScenarioListItem[] = []
    for (const team of eligibleTeams) {
      const investments = await getPurchasedInvestments(team.id)
      const hasInvestment1 = investments.includes(investment1Id)
      const hasInvestment2 = investments.includes(investment2Id)
      if (hasInvestment1 || hasInvestment2) {
        greenwashingTeams.push({
          team_id: team.id,
          team_name: team.team_name,
        })
      }
    }

    const greenwashingTeamById = new Map(greenwashingTeams.map((team) => [team.team_id, team]))
    const shuffledGreenwashingIds = shuffleTeamIds(greenwashingTeams.map((team) => team.team_id))
    const penalizedCount = Math.ceil(shuffledGreenwashingIds.length / 2)
    const penalizedTeamIds = new Set(shuffledGreenwashingIds.slice(0, penalizedCount))
    const penalizedTeams = Array.from(penalizedTeamIds)
      .map((teamId) => greenwashingTeamById.get(teamId))
      .filter((team): team is TeamScenarioListItem => Boolean(team))

    const rankedByEnv = [...eligibleTeams].sort((a, b) => {
      const envDelta = Number(a.env_points || 0) - Number(b.env_points || 0)
      if (envDelta !== 0) return envDelta
      return a.team_name.localeCompare(b.team_name)
    })
    const threateningCount = Math.ceil(rankedByEnv.length / 2)
    const threateningTeams = rankedByEnv.slice(0, threateningCount).map((team) => ({
      team_id: team.id,
      team_name: team.team_name,
    }))
    const incentivizingTeams = rankedByEnv.slice(threateningCount).map((team) => ({
      team_id: team.id,
      team_name: team.team_name,
    }))

    return {
      greenwashingTeams,
      penalizedTeams,
      threateningTeams,
      incentivizingTeams,
    }
  } catch (error) {
    console.error("Error preparing greenwashing scenario assignments:", error)
    return emptyAssignments
  }
}

// Detect teams with greenwashing (SUST/BALANCED teams with either contradictory investment)
export async function detectGreenwashingTeams(
  investment1Id: string,
  investment2Id: string,
  gameMode?: string,
  sessionName?: string | null
): Promise<Array<{ team_id: string; team_name: string }>> {
  try {
    const assignments = await getGreenwashingScenarioAssignments(investment1Id, investment2Id, gameMode, sessionName)
    return assignments.greenwashingTeams
  } catch (error) {
    console.error("Error detecting greenwashing teams:", error)
    return []
  }
}

// Apply greenwashing penalty and assign badge path groups
export async function applyGreenwashingPenalty(
  penalizedTeamIds: string[],
  threateningTeamIds: string[],
  incentivizingTeamIds: string[],
  penaltyPoints: number,
  gameMode?: string,
  sessionName?: string | null
): Promise<boolean> {
  try {
    const penalizedSet = new Set(penalizedTeamIds)
    const threateningSet = new Set(threateningTeamIds)
    const incentivizingSet = new Set(incentivizingTeamIds)

    // Apply penalty to all penalized teams
    for (const teamId of penalizedSet) {
      const team = await loadTeamData(teamId)
      if (team) {
        const newSocPoints = Math.max(0, (team.soc_points || 0) + penaltyPoints)
        await updateTeamStats(teamId, { soc_points: newSocPoints })

        // Mark as penalized in badge path table
        const existingBadgeStatus = await getBadgePathStatus(teamId)
        await supabase
          .from("team_badge_path")
          .upsert({
            team_id: teamId,
            opted_in: existingBadgeStatus?.opted_in ?? false,
            greenwashing_penalized: true,
            updated_at: new Date().toISOString(),
          }, {
            onConflict: "team_id"
          })
      }
    }

    // Assign threat/incentive groups to SUST/BALANCED cohorts across all universes.
    const allTeams = await getAllTeams(gameMode, "all", sessionName)
    const eligibleTeams = allTeams.filter((team) => {
      const strategy = resolveTeamStrategy(team)
      return strategy === "sust" || strategy === "balanced"
    })

    for (const team of eligibleTeams) {
      const teamId = team.id
      const groupType: "threatening" | "incentivizing" | null =
        threateningSet.has(teamId)
          ? "threatening"
          : incentivizingSet.has(teamId)
            ? "incentivizing"
            : null
      const existingBadgeStatus = await getBadgePathStatus(teamId)
      await supabase
        .from("team_badge_path")
        .upsert({
          team_id: teamId,
          opted_in: existingBadgeStatus?.opted_in ?? false,
          group_type: groupType,
          greenwashing_penalized: penalizedSet.has(teamId),
          updated_at: new Date().toISOString(),
        }, {
          onConflict: "team_id"
        })
    }

    return true
  } catch (error) {
    console.error("Error applying greenwashing penalty:", error)
    return false
  }
}

// Check badge path results at end of game (round 8)
export async function checkBadgePathResults(
  difficulty: GameDifficulty = "educative",
  gameMode?: string,
  sessionName?: string | null
): Promise<void> {
  try {
    const scenariosData = await import("@/data/scenarios.json")
    const scenario3 = (scenariosData.default as any[]).find((scenario: any) => scenario.id === "3")
    const scenario3Effects = scenario3?.effects || {}
    const threateningTarget = scaleBadgeTargetScore(Number(scenario3Effects.threatTargetScore ?? 55), difficulty)
    const threateningFineCredits = -scaleRewardCredits(Math.abs(Number(scenario3Effects.threatFineCredits ?? 15)), difficulty)
    const incentivizingTarget = scaleBadgeTargetScore(Number(scenario3Effects.incentiveTargetSocScore ?? 65), difficulty)
    const incentivizingBonusCredits = scaleRewardCredits(Number(scenario3Effects.incentiveBonusCredits ?? 30), difficulty)

    const allTeams = await getAllTeams(gameMode, "all", sessionName)
    for (const team of allTeams) {
      const teamId = team.id
      const badgeStatus = await getBadgePathStatus(teamId)
      if (!badgeStatus) continue

      const currentEnvPoints = Number(team.env_points || 0)
      const currentSocPoints = team.soc_points || 0
      const reachedThreatTarget = currentEnvPoints >= threateningTarget || currentSocPoints >= threateningTarget

      if (badgeStatus.group_type === "threatening") {
        // Threatening group: credit fine if env/soc target is not reached.
        if (!reachedThreatTarget) {
          const newCredits = (team.credits || 0) + threateningFineCredits
          await updateTeamStats(teamId, { credits: newCredits })
        }
      } else if (badgeStatus.group_type === "incentivizing") {
        // Incentivizing group: credit reward for strong social-score outcome.
        if (currentSocPoints >= incentivizingTarget) {
          const newCredits = (team.credits || 0) + incentivizingBonusCredits
          await updateTeamStats(teamId, { credits: newCredits })
        }
      }
    }
  } catch (error) {
    console.error("Error checking badge path results:", error)
  }
}

// Mark team as ready for round end
export async function markTeamReady(teamId: string, round: number): Promise<boolean> {
  try {
    const { error } = await supabase
      .from("team_ready_status")
      .upsert({
        team_id: teamId,
        round: round,
        is_ready: true,
        ready_at: new Date().toISOString(),
      }, {
        onConflict: "team_id,round"
      })

    if (error) {
      console.error("Error marking team as ready:", error)
      return false
    }

    return true
  } catch (error) {
    console.error("Error marking team as ready:", error)
    return false
  }
}

// Get ready status for all teams in a round
export async function getAllTeamsReadyStatus(
  round: number,
  gameMode?: string,
  sessionName?: string | null
): Promise<Array<{ team_id: string; is_ready: boolean }>> {
  try {
    let query = supabase
      .from("team_ready_status")
      .select("team_id, is_ready")
      .eq("round", round)
      // Remove the is_ready filter to get ALL teams' status, not just ready ones

    const { data, error } = await query

    if (error || !data) {
      return []
    }

    // Filter ready statuses down to teams in the requested game mode/session.
    const scopedTeams = gameMode
      ? await getAllTeams(gameMode, "all", sessionName)
      : await getAllTeams(undefined, undefined, sessionName)
    const scopedTeamIds = new Set(scopedTeams.map((team) => team.id))

    return data.filter(item => scopedTeamIds.has(item.team_id))
  } catch (error) {
    console.error("Error getting teams ready status:", error)
    return []
  }
}

// Check if all teams are ready for a round
export async function areAllTeamsReady(
  round: number,
  gameMode?: string,
  sessionName?: string | null
): Promise<boolean> {
  try {
    const allTeams = gameMode
      ? await getAllTeams(gameMode, "all", sessionName)
      : await getAllTeams(undefined, undefined, sessionName)
    
    if (allTeams.length === 0) return false

    const readyTeams = await getAllTeamsReadyStatus(round, gameMode, sessionName)
    const readyTeamIds = new Set(readyTeams.map(t => t.team_id))

    return allTeams.every(team => readyTeamIds.has(team.id))
  } catch (error) {
    console.error("Error checking if all teams are ready:", error)
    return false
  }
}

// Get team's ready status
export async function getTeamReadyStatus(teamId: string, round: number): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("team_ready_status")
      .select("is_ready")
      .eq("team_id", teamId)
      .eq("round", round)
      .single()

    if (error || !data) {
      return false
    }

    return data.is_ready || false
  } catch (error) {
    console.error("Error getting team ready status:", error)
    return false
  }
}

// Reset gameplay data for a session's teams when Round 1 is started.
// This allows free pre-round exploration, then guarantees a clean official start.
export async function resetSessionTeamsForRoundStart(
  gameMode: string,
  sessionName: string,
  difficulty: "educative" | "challenging" = "educative"
): Promise<boolean> {
  const isMissingTableError = (error: any): boolean => {
    const code = String(error?.code || "").toUpperCase()
    const text = `${error?.message || ""} ${error?.details || ""}`.toLowerCase()
    return code === "42P01" || code === "PGRST205" || text.includes("does not exist")
  }

  const resetOptionalTable = async (
    tableName: string,
    teamIds: string[]
  ): Promise<boolean> => {
    const { error } = await supabase
      .from(tableName)
      .delete()
      .in("team_id", teamIds)

    if (!error) return true
    if (isMissingTableError(error)) {
      console.warn(`Optional table "${tableName}" not available during Round 1 reset. Continuing without clearing it.`)
      return true
    }

    console.error(`Error resetting ${tableName} for round start:`, error)
    return false
  }

  try {
    const teams = await getAllTeams(gameMode, "all", sessionName)
    if (!teams.length) {
      return true
    }

    const teamIds = teams.map((team) => team.id)
    const now = new Date().toISOString()

    const startingCredits = getStartingCreditsForDifficulty(difficulty)

    const { error: teamResetError } = await supabase
      .from("teams")
      .update({
        credits: startingCredits,
        eco_points: 0,
        env_points: 0,
        soc_points: 0,
        current_round: 1,
        consecutive_rounds_without_progress: 0,
        is_bankrupt: false,
        updated_at: now,
      })
      .in("id", teamIds)

    if (teamResetError) {
      console.error("Error resetting team base stats for round start:", teamResetError)
      return false
    }

    const { error: investmentsResetError } = await supabase
      .from("team_investments")
      .delete()
      .in("team_id", teamIds)
    if (investmentsResetError) {
      console.error("Error resetting team investments for round start:", investmentsResetError)
      return false
    }

    const { error: bidsResetError } = await supabase
      .from("team_bids")
      .delete()
      .in("team_id", teamIds)
    if (bidsResetError) {
      console.error("Error resetting team bids for round start:", bidsResetError)
      return false
    }

    const { error: wonOrdersResetError } = await supabase
      .from("team_won_orders")
      .delete()
      .in("team_id", teamIds)
    if (wonOrdersResetError) {
      console.error("Error resetting won orders for round start:", wonOrdersResetError)
      return false
    }

    const contributionsResetSuccess = await resetOptionalTable("scenario_contributions", teamIds)
    if (!contributionsResetSuccess) {
      return false
    }

    const badgePathResetSuccess = await resetOptionalTable("team_badge_path", teamIds)
    if (!badgePathResetSuccess) {
      return false
    }

    const readyResetSuccess = await resetOptionalTable("team_ready_status", teamIds)
    if (!readyResetSuccess) {
      return false
    }

    return true
  } catch (error) {
    console.error("Error resetting session teams for round start:", error)
    return false
  }
}

