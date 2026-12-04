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

type GameStateData = {
  current_round: number
  game_phase: string
  round_ended: boolean
  round_start_time?: string | null
  round_duration_seconds?: number
  session_name?: string | null
  session_started_at?: string | null
  session_end_time?: string | null
}

type StrategyProfile = "eco" | "sust" | "balanced"

const TEAM_SELECT_COLUMNS = [
  "id",
  "team_name",
  "team_log_id",
  "strategy_profile",
  "session_notes",
  "credits",
  "eco_points",
  "env_points",
  "soc_points",
  "current_round",
  "consecutive_rounds_without_progress",
  "is_bankrupt",
  "game_mode",
  "universe",
  "session_name",
  "created_at",
].join(", ")

// Remembered per browser for a day so each page load does not repeat a request that
// is known to fail (the game reloads the player screen at every round start).
const STRATEGY_COLUMN_HINT_KEY = "equilibrium.noStrategyProfileColumn"
const STRATEGY_COLUMN_HINT_TTL_MS = 24 * 60 * 60 * 1000
const readStrategyColumnHint = (): boolean => {
  try {
    if (typeof window === "undefined") return false
    const storedAt = Number(window.localStorage.getItem(STRATEGY_COLUMN_HINT_KEY) || 0)
    return storedAt > 0 && Date.now() - storedAt < STRATEGY_COLUMN_HINT_TTL_MS
  } catch {
    return false
  }
}
const rememberStrategyColumnMissing = () => {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(STRATEGY_COLUMN_HINT_KEY, String(Date.now()))
  } catch {
    // Storage unavailable (private mode): the in-memory flag still applies.
  }
}
let strategyProfileColumnMissing = readStrategyColumnHint()

export function isMissingStrategyProfileColumnError(
  error: { code?: string; message?: string; details?: string } | null | undefined
): boolean {
  if (!error) return false
  const details = `${error.code || ""} ${error.message || ""} ${error.details || ""}`.toLowerCase()
  return (
    (error.code === "42703" || error.code === "PGRST204" || details.includes("42703")) &&
    details.includes("strategy_profile") &&
    (details.includes("column") ||
      details.includes("schema cache") ||
      details.includes("could not find") ||
      details.includes("does not exist"))
  )
}

export function stripStrategyProfileColumn(select: string): string {
  return select
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && part !== "strategy_profile")
    .join(", ")
}

/**
 * Run a flat `teams` select; if the database lacks `strategy_profile`
 * (lib/ensure-strategy-profile-schema.sql not applied), retry without that column
 * so strategy resolution falls back to session_notes markers instead of returning no teams.
 */
export async function selectWithStrategyProfileFallback<T>(
  select: string,
  run: (columns: string) => PromiseLike<{ data: T | null; error: any }>
): Promise<{ data: T | null; error: any }> {
  if (!strategyProfileColumnMissing) {
    const primary = await run(select)
    if (!primary.error || !isMissingStrategyProfileColumnError(primary.error)) return primary
    strategyProfileColumnMissing = true
    rememberStrategyColumnMissing()
    console.warn("teams.strategy_profile column missing; falling back to session_notes strategy markers")
  }
  return run(stripStrategyProfileColumn(select))
}

const GAME_STATE_SELECT_COLUMNS = [
  "id",
  "current_round",
  "game_phase",
  "round_ended",
  "round_start_time",
  "round_duration_seconds",
  "session_name",
  "session_started_at",
  "session_end_time",
  "updated_at",
].join(", ")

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
  // Atomic read-modify-write: the declared strategy is merged into session_notes
  // without disturbing any other marker stored there (payouts, loan, scenario role).
  const result = await mutateTeam(teamId, (team) => {
    const updates: Partial<TeamRow> = {
      session_notes: mergeStrategyIntoSessionNotes(team.session_notes, strategyProfile),
    }
    // Databases that have the dedicated column keep it in sync as well.
    if (Object.prototype.hasOwnProperty.call(team, "strategy_profile")) {
      updates.strategy_profile = strategyProfile
    }
    return updates
  })
  if (!result.ok) console.error("Error saving team strategy profile:", result.message || result.reason)
  return result.ok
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
  // Uses the strategy_profile fallback: production databases without that column
  // would otherwise fail every single-team load.
  const { data, error } = await selectWithStrategyProfileFallback<any>(TEAM_SELECT_COLUMNS, (columns) =>
    supabase
      .from("teams")
      .select(columns)
      .eq("id", teamId)
      .single()
  )

  if (error) {
    console.error("Error loading team:", error)
    return null
  }

  return data as unknown as TeamData
}

// ---------------------------------------------------------------------------
// Session-notes markers
// ---------------------------------------------------------------------------
// `teams.session_notes` holds " | "-separated `key=value` markers. They persist
// facts that have no dedicated column (declared strategy, Round-3 scenario role,
// emergency loan, reward-pool payout, end-game settlement, bankruptcy), so the
// analysis and the debrief read what actually happened instead of re-deriving it.

export function getNoteMarker(sessionNotes: unknown, key: string): string | null {
  const notes = String(sessionNotes || "")
  if (!notes) return null
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const match = notes.match(new RegExp(`(?:^|\\|)\\s*${escapedKey}\\s*=\\s*([^|]*)`, "i"))
  if (!match) return null
  const value = match[1].trim()
  return value.length > 0 ? value : null
}

export function setNoteMarker(sessionNotes: unknown, key: string, value: string): string {
  const cleanValue = String(value).replace(/\|/g, "/").trim()
  const marker = `${key}=${cleanValue}`
  const parts = String(sessionNotes || "")
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const keyPattern = new RegExp(`^${escapedKey}\\s*=`, "i")
  const existingIndex = parts.findIndex((part) => keyPattern.test(part))
  if (existingIndex >= 0) {
    parts[existingIndex] = marker
  } else {
    parts.push(marker)
  }
  return parts.join(" | ")
}

// ---------------------------------------------------------------------------
// Atomic team updates
// ---------------------------------------------------------------------------
// Every change to credits / points must go through mutateTeam(). It reads the
// current row, computes the change from THAT row (never from browser state) and
// writes it only if the row is still the version that was read (compare-and-swap
// on updated_at). If another writer got in first, it re-reads and retries.
// This removes lost updates (round income or payouts overwritten by a stale tab).

export type TeamRow = TeamData & { updated_at?: string | null; team_log_id?: string | null }

export type TeamMutationResult =
  | { ok: true; team: TeamRow }
  | { ok: false; reason: "not_found" | "aborted" | "conflict" | "error"; team?: TeamRow; message?: string }

const TEAM_MUTATION_COLUMNS = `${TEAM_SELECT_COLUMNS}, updated_at`

const roundCredits = (value: unknown): number => Math.round(Number(value || 0) * 100) / 100

const sleepMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Unique row version: wall clock in ms plus random microsecond digits.
const makeRowVersion = (): string => {
  const iso = new Date().toISOString()
  const micros = String(Math.floor(Math.random() * 1000)).padStart(3, "0")
  return iso.replace("Z", `${micros}Z`)
}

export async function loadTeamRow(teamId: string): Promise<TeamRow | null> {
  const { data, error } = await selectWithStrategyProfileFallback<any>(TEAM_MUTATION_COLUMNS, (columns) =>
    supabase.from("teams").select(columns).eq("id", teamId).maybeSingle()
  )
  if (error || !data) {
    if (error) console.error("Error loading team row:", error)
    return null
  }
  return data as unknown as TeamRow
}

export async function mutateTeam(
  teamId: string,
  compute: (team: TeamRow) => Partial<TeamRow> | null,
  options?: { attempts?: number }
): Promise<TeamMutationResult> {
  const maxAttempts = Math.max(1, options?.attempts ?? 12)
  let lastTeam: TeamRow | undefined
  let lastMessage: string | undefined

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const current = await loadTeamRow(teamId)
    if (!current) {
      // Distinguish "row missing" from a transient read failure by retrying a few times.
      if (attempt >= 2) return { ok: false, reason: "not_found", message: "Team could not be loaded." }
      await sleepMs(150 + attempt * 200)
      continue
    }
    lastTeam = current

    const updates = compute(current)
    if (updates === null) {
      return { ok: false, reason: "aborted", team: current }
    }

    const payload: Record<string, unknown> = { ...updates }
    delete payload.id
    delete payload.created_at
    if (payload.credits !== undefined) payload.credits = roundCredits(payload.credits)
    payload.updated_at = makeRowVersion()

    const { data, error } = await selectWithStrategyProfileFallback<any[]>(TEAM_MUTATION_COLUMNS, (columns) => {
      let query = supabase.from("teams").update(payload).eq("id", teamId)
      query = current.updated_at ? query.eq("updated_at", current.updated_at) : query.is("updated_at", null)
      return query.select(columns)
    })

    if (error) {
      lastMessage = error.message || String(error.code || "update failed")
      console.error("Error in mutateTeam:", error)
      await sleepMs(200 + attempt * 250)
      continue
    }

    if (Array.isArray(data) && data.length === 1) {
      return { ok: true, team: data[0] as unknown as TeamRow }
    }

    // Version changed underneath us: another writer updated the team. Re-read and retry.
    await sleepMs(30 + Math.floor(Math.random() * 120) + attempt * 40)
  }

  return {
    ok: false,
    reason: lastMessage ? "error" : "conflict",
    team: lastTeam,
    message: lastMessage || "Team was updated concurrently too many times.",
  }
}

export type TeamDelta = {
  credits?: number
  eco_points?: number
  env_points?: number
  soc_points?: number
}

/**
 * Score after a penalty (negative change): never drops below zero, and a score
 * that is already at or below zero is left as it is (a penalty must never raise it).
 */
export const applyPointPenalty = (currentValue: number | null | undefined, change: number): number => {
  const current = Number(currentValue || 0)
  if (change >= 0) return current + change
  if (current <= 0) return current
  return Math.max(0, current + change)
}

/** Add (or subtract) credits/points relative to the current database values. */
export async function applyTeamDelta(
  teamId: string,
  delta: TeamDelta,
  options?: {
    /** Return false to skip the change (e.g. already applied). */
    guard?: (team: TeamRow) => boolean
    /** Extra columns to set in the same atomic write. */
    set?: (team: TeamRow) => Partial<TeamRow>
    /**
     * Penalty mode: a deduction stops at zero and never changes a score that is
     * already at or below zero. Without it the change is applied exactly, so the
     * points always equal the sum of the investments a team owns.
     */
    floorPenaltyAtZero?: boolean
  }
): Promise<TeamMutationResult> {
  return mutateTeam(teamId, (team) => {
    if (options?.guard && !options.guard(team)) return null
    const nextPoints = (currentValue: number | null | undefined, change: number) =>
      options?.floorPenaltyAtZero ? applyPointPenalty(currentValue, change) : Number(currentValue || 0) + change
    const updates: Partial<TeamRow> = { ...(options?.set ? options.set(team) : {}) }
    if (delta.credits) updates.credits = roundCredits(Number(team.credits || 0) + delta.credits)
    if (delta.eco_points) updates.eco_points = nextPoints(team.eco_points, delta.eco_points)
    if (delta.env_points) updates.env_points = nextPoints(team.env_points, delta.env_points)
    if (delta.soc_points) updates.soc_points = nextPoints(team.soc_points, delta.soc_points)
    return updates
  })
}

export type InvestmentPurchaseResult =
  | { ok: true; team: TeamRow }
  | { ok: false; reason: "insufficient_credits" | "already_owned" | "not_owned" | "error"; team?: TeamRow }

/**
 * Buy an investment: charge credits and add points in one atomic write based on
 * the database row, then record the investment. A duplicate purchase (double
 * click, two devices) is refunded automatically.
 */
export async function purchaseInvestmentAtomic(
  teamId: string,
  investment: { id: string; cost: number; eco_points: number; env_points: number; soc_points: number }
): Promise<InvestmentPurchaseResult> {
  const owned = await getPurchasedInvestments(teamId)
  if (owned.includes(investment.id)) {
    return { ok: false, reason: "already_owned", team: (await loadTeamRow(teamId)) || undefined }
  }

  const charge = await applyTeamDelta(
    teamId,
    {
      credits: -investment.cost,
      eco_points: investment.eco_points,
      env_points: investment.env_points,
      soc_points: investment.soc_points,
    },
    {
      guard: (team) => Number(team.credits || 0) >= investment.cost,
      set: () => ({ consecutive_rounds_without_progress: 0 }),
    }
  )
  if (!charge.ok) {
    return {
      ok: false,
      reason: charge.reason === "aborted" ? "insufficient_credits" : "error",
      team: charge.team,
    }
  }

  const { error } = await supabase
    .from("team_investments")
    .insert({ team_id: teamId, investment_id: investment.id })

  if (!error) return { ok: true, team: charge.team }

  // Could not record the investment (already recorded by another device, or a
  // write failure): give the credits and points back.
  const refund = await applyTeamDelta(teamId, {
    credits: investment.cost,
    eco_points: -investment.eco_points,
    env_points: -investment.env_points,
    soc_points: -investment.soc_points,
  })
  const isDuplicate = error.code === "23505"
  if (!isDuplicate) console.error("Error recording investment purchase:", error)
  return {
    ok: false,
    reason: isDuplicate ? "already_owned" : "error",
    team: refund.ok ? refund.team : charge.team,
  }
}

/** Cancel an investment bought earlier in the same round and refund it atomically. */
export async function cancelInvestmentAtomic(
  teamId: string,
  investment: { id: string; cost: number; eco_points: number; env_points: number; soc_points: number }
): Promise<InvestmentPurchaseResult> {
  const { data, error } = await supabase
    .from("team_investments")
    .delete()
    .eq("team_id", teamId)
    .eq("investment_id", investment.id)
    .select("investment_id")

  if (error) {
    console.error("Error removing investment:", error)
    return { ok: false, reason: "error" }
  }
  // Only refund when a row was really removed, so a repeated cancel cannot refund twice.
  if (!data || data.length === 0) {
    return { ok: false, reason: "not_owned", team: (await loadTeamRow(teamId)) || undefined }
  }

  const refund = await applyTeamDelta(teamId, {
    credits: investment.cost,
    eco_points: -investment.eco_points,
    env_points: -investment.env_points,
    soc_points: -investment.soc_points,
  })
  if (!refund.ok) return { ok: false, reason: "error", team: refund.team }
  return { ok: true, team: refund.team }
}

export const LOAN_NOTE_KEY = "loan"
export const LOAN_REPAID_NOTE_KEY = "loan_repaid"

export function teamHasLoan(team: Pick<TeamData, "session_notes">): boolean {
  return getNoteMarker(team.session_notes, LOAN_NOTE_KEY) !== null
}

/**
 * Grant the one-off emergency loan. The loan is recorded on the team row in the
 * same atomic write as the credits, so it can be taken only once per team
 * (regardless of device, reload or cleared browser storage) and is repaid at game end.
 */
export async function takeEmergencyLoan(
  teamId: string,
  round: number,
  creditTopUp: number,
  maxCreditsForLoan: number
): Promise<{ granted: boolean; team?: TeamRow }> {
  const result = await mutateTeam(teamId, (team) => {
    if (teamHasLoan(team)) return null
    // Re-check against the database: a stale screen must not trigger a loan.
    if (Number(team.credits || 0) >= maxCreditsForLoan) return null
    return {
      credits: roundCredits(Number(team.credits || 0) + creditTopUp),
      session_notes: setNoteMarker(team.session_notes, LOAN_NOTE_KEY, `R${round}:${creditTopUp}`),
    }
  })
  if (result.ok) return { granted: true, team: result.team }
  return { granted: false, team: result.team }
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

  return data as unknown as Array<{ order_id: string; bid_amount: number }>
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

  return data as unknown as Array<{ team_id: string; order_id: string; bid_amount: number }>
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

/**
 * Record a won order exactly once. Returns "inserted" only for the caller that
 * created the row; a repeated settlement gets "exists" and must not pay again.
 */
export async function recordWonOrderOnce(
  teamId: string,
  orderId: string,
  round: number,
  revenue: number
): Promise<"inserted" | "exists" | "error"> {
  const { error } = await supabase
    .from("team_won_orders")
    .insert({
      team_id: teamId,
      order_id: orderId,
      round: round,
      revenue: revenue,
    })

  if (!error) return "inserted"
  if (error.code === "23505") return "exists"
  console.error("Error recording won order:", error)
  return "error"
}

export async function deleteWonOrder(teamId: string, orderId: string, round: number): Promise<boolean> {
  const { error } = await supabase
    .from("team_won_orders")
    .delete()
    .eq("team_id", teamId)
    .eq("order_id", orderId)
    .eq("round", round)
  if (error) {
    console.error("Error deleting won order:", error)
    return false
  }
  return true
}

// Get game state
// By default a failed read returns a neutral "Round 1 / lobby" state. Callers that
// act on the result (the player screen) must pass `strict: true` and treat null as
// "unknown, keep what you have": otherwise one dropped request on a weak connection
// would throw the player back to Round 1.
export async function getGameState(
  sessionName?: string | null,
  options?: { strict?: boolean }
): Promise<GameStateData | null> {
  const strict = options?.strict === true
  try {
    const scopedSessionName = sessionName?.trim()
    let query = supabase
      .from("game_state")
      .select(GAME_STATE_SELECT_COLUMNS)
      .order("updated_at", { ascending: false })
      .limit(1)

    if (scopedSessionName) {
      query = query.eq("session_name", scopedSessionName)
    }

    const { data, error } = await query.maybeSingle()

    if (error) {
      console.error("Error fetching game state:", error)
      if (strict) return null
      // If error is about multiple rows, try to get the first one
      if (error.code === "PGRST116") {
        const { data: allData } = await supabase
          .from("game_state")
          .select(GAME_STATE_SELECT_COLUMNS)
          .order("updated_at", { ascending: false })
          .limit(1)
        
        if (allData && allData.length > 0) {
          return allData[0] as unknown as GameStateData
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
      if (strict) return null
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

    return data as unknown as GameStateData
  } catch (err) {
    console.error("Unexpected error in getGameState:", err)
    if (strict) return null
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
      .select(GAME_STATE_SELECT_COLUMNS)
      .order("updated_at", { ascending: false })
      .limit(1)

    if (targetSessionName) {
      currentStateQuery = currentStateQuery.eq("session_name", targetSessionName)
    }

    const { data: currentStateRaw, error: currentStateError } = await currentStateQuery.maybeSingle()
    if (currentStateError) {
      console.error("Error reading game state before update:", currentStateError)
      return false
    }
    const currentState = currentStateRaw as unknown as (GameStateData & { id?: string }) | null

    // Only the columns named in `updates` are written. Writing back the other columns
    // from this (possibly stale) read could undo a change made by another screen in
    // the meantime, e.g. move the game back to the previous round.
    const changedColumns: Record<string, unknown> = {}
    ;(
      [
        "current_round",
        "game_phase",
        "round_ended",
        "round_start_time",
        "round_duration_seconds",
        "session_name",
        "session_started_at",
        "session_end_time",
      ] as const
    ).forEach((column) => {
      if (updates[column] !== undefined) changedColumns[column] = updates[column]
    })

    const updateData: any = currentState?.id
      ? { ...changedColumns, updated_at: new Date().toISOString() }
      : {
          current_round: 1,
          game_phase: "lobby",
          round_ended: false,
          ...(targetSessionName ? { session_name: targetSessionName } : {}),
          ...changedColumns,
          updated_at: new Date().toISOString(),
        }

    if (currentState && currentState.id) {
      // Update existing row
      const { error, data } = await supabase
        .from("game_state")
        .update(updateData)
        .eq("id", currentState.id)
        .select(GAME_STATE_SELECT_COLUMNS)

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
        .select(GAME_STATE_SELECT_COLUMNS)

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

// ---------------------------------------------------------------------------
// Game-state row + engine metadata
// ---------------------------------------------------------------------------
// `game_state.game_phase` is either a plain phase string or a JSON object
// ({ phase, surveyOptIn, lastMinuteEndsAt, engine: {...} }). The `engine` key
// records which rounds have been settled / advanced so those steps run once.

export type GameStateRow = GameStateData & { id?: string; updated_at?: string | null }

export function parseGamePhaseMeta(rawPhase: string | null | undefined): { phase: string; meta: Record<string, any> } {
  const fallbackPhase = rawPhase && rawPhase.trim().length > 0 ? rawPhase : "lobby"
  if (!rawPhase || !rawPhase.trim().startsWith("{")) {
    return { phase: fallbackPhase, meta: {} }
  }
  try {
    const parsed = JSON.parse(rawPhase)
    if (!parsed || typeof parsed !== "object") return { phase: "lobby", meta: {} }
    const phase = typeof parsed.phase === "string" && parsed.phase.trim().length > 0 ? parsed.phase : "lobby"
    const { phase: _ignored, ...meta } = parsed
    return { phase, meta }
  } catch {
    return { phase: "lobby", meta: {} }
  }
}

export function encodeGamePhaseMeta(phase: string, meta: Record<string, any>): string {
  const cleaned: Record<string, any> = {}
  Object.entries(meta || {}).forEach(([key, value]) => {
    if (value !== undefined) cleaned[key] = value
  })
  if (Object.keys(cleaned).length === 0) return phase || "lobby"
  return JSON.stringify({ phase: phase || "lobby", ...cleaned })
}

/** The real game_state row for a session (null when there is none). */
export async function getGameStateRow(sessionName: string): Promise<GameStateRow | null> {
  const scopedSessionName = String(sessionName || "").trim()
  if (!scopedSessionName) return null
  const { data, error } = await supabase
    .from("game_state")
    .select(GAME_STATE_SELECT_COLUMNS)
    .eq("session_name", scopedSessionName)
    .order("updated_at", { ascending: false })
    .limit(1)
  if (error || !data || data.length === 0) {
    if (error) console.error("Error fetching game state row:", error)
    return null
  }
  return data[0] as unknown as GameStateRow
}

export type GameStateMutation = {
  updates?: Partial<Omit<GameStateRow, "id" | "updated_at" | "game_phase">>
  meta?: Record<string, any>
}

/**
 * Atomic read-modify-write of the session's game_state row (compare-and-swap on
 * updated_at). `compute` receives the current row and parsed metadata and returns
 * the changes, or null to leave the row untouched.
 */
export async function mutateGameState(
  sessionName: string,
  compute: (row: GameStateRow, meta: Record<string, any>) => GameStateMutation | null,
  options?: { attempts?: number }
): Promise<{ ok: boolean; reason?: "not_found" | "aborted" | "conflict" | "error"; row?: GameStateRow }> {
  const maxAttempts = Math.max(1, options?.attempts ?? 10)
  let lastRow: GameStateRow | undefined
  let sawError = false

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const row = await getGameStateRow(sessionName)
    if (!row || !row.id) {
      if (attempt >= 2) return { ok: false, reason: "not_found" }
      await sleepMs(150 + attempt * 200)
      continue
    }
    lastRow = row
    const parsed = parseGamePhaseMeta(row.game_phase)
    const change = compute(row, parsed.meta)
    if (change === null) return { ok: false, reason: "aborted", row }

    const payload: Record<string, unknown> = { ...(change.updates || {}) }
    if (change.meta !== undefined) {
      payload.game_phase = encodeGamePhaseMeta(parsed.phase, change.meta)
    }
    payload.updated_at = makeRowVersion()

    let query = supabase.from("game_state").update(payload).eq("id", row.id)
    query = row.updated_at ? query.eq("updated_at", row.updated_at) : query.is("updated_at", null)
    const { data, error } = await query.select(GAME_STATE_SELECT_COLUMNS)

    if (error) {
      sawError = true
      console.error("Error in mutateGameState:", error)
      await sleepMs(200 + attempt * 250)
      continue
    }
    if (Array.isArray(data) && data.length === 1) {
      return { ok: true, row: data[0] as unknown as GameStateRow }
    }
    await sleepMs(30 + Math.floor(Math.random() * 120) + attempt * 40)
  }
  return { ok: false, reason: sawError ? "error" : "conflict", row: lastRow }
}

export async function getSurveyPreferences(sessionName?: string | null): Promise<SurveyPreferences> {
  const gameState = await getGameState(sessionName)
  const parsed = parsePhaseWithSurveyMeta(gameState?.game_phase)
  return parsed.survey
}

/** game_phase value for a brand-new session (survey choice included, no leftovers). */
export function buildInitialGamePhase(preferences?: SurveyPreferences | null): string {
  const email = String(preferences?.email || "").trim()
  if (!preferences || (!preferences.optedIn && !email)) return "lobby"
  return encodeGamePhaseMeta("lobby", { surveyOptIn: preferences.optedIn, surveyEmail: email })
}

/**
 * Store the survey choice on one session's game_state row. A session name is
 * required: the choice must never be written to whichever session happens to be
 * the most recent one.
 */
export async function setSurveyPreferences(
  preferences: SurveyPreferences,
  sessionName?: string | null
): Promise<boolean> {
  const scopedSessionName = String(sessionName || "").trim()
  if (!scopedSessionName) return false
  const email = preferences.email.trim()
  return patchGameState(scopedSessionName, {}, {
    surveyOptIn: preferences.optedIn || email ? preferences.optedIn : undefined,
    surveyEmail: preferences.optedIn || email ? email : undefined,
  })
}

/**
 * Atomic partial update of a session's game_state row: only the given columns
 * change, and `metaPatch` keys are merged into the game_phase metadata
 * (undefined removes a key). Everything else on the row is left as it is.
 */
export async function patchGameState(
  sessionName: string | null | undefined,
  updates: GameStateMutation["updates"],
  metaPatch?: Record<string, any>
): Promise<boolean> {
  const scopedSessionName = String(sessionName || "").trim()
  if (!scopedSessionName) return false
  const result = await mutateGameState(scopedSessionName, (_row, meta) => {
    if (!metaPatch) return { updates: updates || {} }
    const nextMeta: Record<string, any> = { ...meta }
    Object.entries(metaPatch).forEach(([key, value]) => {
      if (value === undefined) delete nextMeta[key]
      else nextMeta[key] = value
    })
    return { updates: updates || {}, meta: nextMeta }
  })
  return result.ok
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

const SESSION_TEAMS_LITE_COLUMNS = [
  "id",
  "team_name",
  "strategy_profile",
  "session_notes",
  "game_mode",
  "universe",
  "session_name",
  "created_at",
].join(", ")

/**
 * Lightweight session team fetch for frequent sync paths (ready status, lobby).
 * Skips the extra getGameState() verification used by getAllTeams().
 */
export async function getSessionTeamsLite(sessionName?: string | null): Promise<TeamData[]> {
  const scopedSession = String(sessionName || "").trim()
  if (!scopedSession) return []

  const { data, error } = await selectWithStrategyProfileFallback<any[]>(SESSION_TEAMS_LITE_COLUMNS, (columns) =>
    supabase
      .from("teams")
      .select(columns)
      .eq("session_name", scopedSession)
      .order("created_at", { ascending: true })
  )

  if (error || !data) {
    if (error) console.error("Error fetching lite session teams:", error)
    return []
  }

  return data as unknown as TeamData[]
}

/**
 * Number of teams in a session (optionally one universe). Count-only request:
 * no rows are downloaded. Returns null when the count could not be read.
 */
export async function getScopedTeamCount(
  sessionName: string | null | undefined,
  gameMode?: string | null,
  universe?: string | null
): Promise<number | null> {
  const scopedSession = String(sessionName || "").trim()
  if (!scopedSession) return null
  let query = supabase.from("teams").select("id", { count: "exact", head: true }).eq("session_name", scopedSession)
  if (gameMode) query = query.eq("game_mode", gameMode)
  if (universe) query = query.eq("universe", universe)
  const { count, error } = await query
  if (error || typeof count !== "number") {
    if (error) console.error("Error counting session teams:", error)
    return null
  }
  return count
}

/**
 * Premium orders (P1, P2, P3) already won in a session. Premium orders are the
 * only ones whose availability depends on other teams, so players only need this
 * short list, not every won order of the session.
 */
export async function getSessionWonPremiumOrderIds(sessionName: string | null | undefined): Promise<string[] | null> {
  const scopedSession = String(sessionName || "").trim()
  if (!scopedSession) return null
  const joined = await supabase
    .from("team_won_orders")
    .select("order_id, teams!inner(session_name)")
    .like("order_id", "P%")
    .eq("teams.session_name", scopedSession)
  if (!joined.error && joined.data) {
    return Array.from(new Set(joined.data.map((row: any) => String(row.order_id))))
  }

  // Fallback when the relationship is not exposed: two small requests.
  const { data: sessionTeams, error: teamsError } = await supabase
    .from("teams")
    .select("id")
    .eq("session_name", scopedSession)
  if (teamsError || !sessionTeams) return null
  const teamIds = sessionTeams.map((team) => team.id).filter(Boolean)
  if (teamIds.length === 0) return []
  const { data, error } = await supabase
    .from("team_won_orders")
    .select("order_id")
    .like("order_id", "P%")
    .in("team_id", teamIds)
  if (error || !data) return null
  return Array.from(new Set(data.map((row) => String(row.order_id))))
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
  
  const { data, error } = await selectWithStrategyProfileFallback<any[]>(TEAM_SELECT_COLUMNS, (columns) => {
    let query = supabase.from("teams").select(columns)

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

    return query.order("created_at", { ascending: true })
  })

  if (error || !data) {
    if (error) console.error("Error fetching teams:", error)
    return []
  }

  return data as unknown as TeamData[]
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

    const eligibleForThreatIncentive = eligibleTeams.filter((team) => !penalizedTeamIds.has(team.id))
    const rankedByEnv = [...eligibleForThreatIncentive].sort((a, b) => {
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
        penalizedSet.has(teamId)
          ? null
          : threateningSet.has(teamId)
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
  sessionName?: string | null,
  preloadedScopedTeams?: TeamData[]
): Promise<Array<{ team_id: string; is_ready: boolean }>> {
  try {
    const scopedTeams = preloadedScopedTeams || (
      gameMode
        ? await getAllTeams(gameMode, "all", sessionName)
        : await getAllTeams(undefined, undefined, sessionName)
    )
    const scopedTeamIds = scopedTeams.map((team) => team.id)
    if (scopedTeamIds.length === 0) {
      return []
    }

    const { data, error } = await supabase
      .from("team_ready_status")
      .select("team_id, is_ready")
      .eq("round", round)
      .in("team_id", scopedTeamIds)

    if (error || !data) {
      return []
    }

    return data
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

    const readyTeams = await getAllTeamsReadyStatus(round, gameMode, sessionName, allTeams)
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

    const roundStatsResetSuccess = await resetOptionalTable("team_round_stats", teamIds)
    if (!roundStatsResetSuccess) {
      return false
    }

    return true
  } catch (error) {
    console.error("Error resetting session teams for round start:", error)
    return false
  }
}

