// Round engine: everything the facilitator's screen does to team credits and points.
//
//   settleRound()        winners + payouts + group scenarios + end-game settlement + snapshot
//   advanceToRound()     Round-3 role draw + round income + round switch
//   prepare/applyGreenwashingAudit()   Round-6 audit
//
// Design rules (each one answers a failure seen in the May 2026 sessions):
//  * Every step can be repeated safely. A payout, bonus, fine or income is written
//    together with a marker on the team row in one atomic update, and is skipped
//    when the marker is already there. Reloading the facilitator screen, a second
//    facilitator tab or a retry can never pay twice.
//  * Credits and points are changed relative to the database row, never from a
//    value held in a browser.
//  * A round is always settled for every universe, whatever the facilitator is viewing.
//  * Data is loaded in bulk (a handful of requests per round, not several per team).

import { supabase } from "./supabase"
import ordersData from "@/data/orders.json"
import scenariosData from "@/data/scenarios.json"
import { Bid, Order, calculateOrderWinner } from "./game-utils"
import {
  getGameLength,
  getRewardRound,
  getScenarioAffectedRounds,
  getScenarioRound,
  isLargeCohortGame,
  shouldShowPremiumOrder,
} from "./game-mode-utils"
import {
  GameDifficulty,
  getLoanTermsForDifficulty,
  getOrderPayoutCredits,
  getRoundIncomeForDifficulty,
  scaleBadgeTargetScore,
  scaleOrderByDifficulty,
  scaleRewardCredits,
} from "./balance-config"
import {
  GameStateRow,
  LOAN_NOTE_KEY,
  LOAN_REPAID_NOTE_KEY,
  TeamData,
  TeamRow,
  applyPointPenalty,
  applyTeamDelta,
  getGameStateRow,
  getNoteMarker,
  getTeamStrategyProfile,
  mutateGameState,
  mutateTeam,
  parseGamePhaseMeta,
  selectWithStrategyProfileFallback,
  setNoteMarker,
} from "./team-operations"
import {
  ScenarioRole,
  ensureRound3RolesStored,
  hasStoredScenarioRoleMarker,
  resolveSessionRoleMap,
  seededShuffle,
  teamDominanceFromProfileOrPoints,
} from "./scenario-roles"
import { GroupScenarioParams, buildGroupScenarioParams, parseGroupScenarioParams } from "./scenario-config"

// ---------------------------------------------------------------------------
// Markers written on teams.session_notes
// ---------------------------------------------------------------------------
export const winMarkerKey = (roundKey: number) => `w${roundKey}`
export const SAFETY_FUND_NOTE_KEY = "safety_fund"
export const REWARD_POOL_NOTE_KEY = "reward_pool"
export const GREENWASHING_NOTE_KEY = "gw_penalty"
export const FINAL_SETTLEMENT_NOTE_KEY = "final"
export const BANKRUPT_NOTE_KEY = "bankrupt"

const ENGINE_NOTE_KEY_PATTERN = /^(w\d+|loan|loan_repaid|r3_role|r3_basis|safety_fund|reward_pool|gw_penalty|final|bankrupt)\s*=/i

/** Remove every engine marker (keeps the declared strategy and any free text). */
export function stripEngineMarkers(sessionNotes: unknown): string | null {
  const parts = String(sessionNotes || "")
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !ENGINE_NOTE_KEY_PATTERN.test(part))
  return parts.length > 0 ? parts.join(" | ") : null
}

// ---------------------------------------------------------------------------
// Bulk loading
// ---------------------------------------------------------------------------
const PAGE_SIZE = 1000
const TEAM_ID_CHUNK = 40

const ENGINE_TEAM_COLUMNS = [
  "id",
  "team_name",
  "strategy_profile",
  "session_notes",
  "credits",
  "eco_points",
  "env_points",
  "soc_points",
  "current_round",
  "is_bankrupt",
  "game_mode",
  "universe",
  "session_name",
  "created_at",
  "updated_at",
].join(", ")

const chunk = <T,>(items: T[], size: number): T[][] => {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size))
  return chunks
}

const runInBatches = async <T,>(tasks: Array<() => Promise<T>>, batchSize = 6): Promise<T[]> => {
  const results: T[] = []
  for (const batch of chunk(tasks, batchSize)) {
    results.push(...(await Promise.all(batch.map((task) => task()))))
  }
  return results
}

/** Fetch every row of a query, paging past the API's 1000-row limit. */
async function fetchAllRows<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildQuery(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(error.message || "Query failed")
    const page = (data || []) as T[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
  }
  return rows
}

/** The session's game mode as stored on its teams (the screen's own value can lag behind after a reload). */
export function resolveSessionGameMode(teams: Array<Pick<TeamData, "game_mode">>, fallback: string): string {
  const counts = new Map<string, number>()
  teams.forEach((team) => {
    const mode = String(team.game_mode || "").trim()
    if (mode) counts.set(mode, (counts.get(mode) || 0) + 1)
  })
  let best = fallback
  let bestCount = 0
  counts.forEach((count, mode) => {
    if (count > bestCount) {
      best = mode
      bestCount = count
    }
  })
  return best
}

export async function loadSessionTeamRows(sessionName: string): Promise<TeamRow[]> {
  const scopedSession = String(sessionName || "").trim()
  if (!scopedSession) return []
  const { data, error } = await selectWithStrategyProfileFallback<any[]>(ENGINE_TEAM_COLUMNS, (columns) =>
    supabase
      .from("teams")
      .select(columns)
      .eq("session_name", scopedSession)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
  )
  if (error || !data) throw new Error(error?.message || "Could not load session teams")
  return data as unknown as TeamRow[]
}

type BidRow = { team_id: string; order_id: string; round: number; bid_amount: number }
type WonRow = { team_id: string; order_id: string; round: number }
type InvestmentRow = { team_id: string; investment_id: string }
type BadgeRow = {
  team_id: string
  opted_in: boolean | null
  group_type: string | null
  greenwashing_penalized: boolean | null
}

async function loadByTeamIds<T>(table: string, columns: string, teamIds: string[], round?: number): Promise<T[]> {
  const rows: T[] = []
  for (const ids of chunk(teamIds, TEAM_ID_CHUNK)) {
    const page = await fetchAllRows<T>((from, to) => {
      let query = supabase.from(table).select(columns).in("team_id", ids)
      if (typeof round === "number") query = query.eq("round", round)
      return query.order("team_id", { ascending: true }).range(from, to)
    })
    rows.push(...page)
  }
  return rows
}

const loadRoundBids = (teamIds: string[], round: number) =>
  loadByTeamIds<BidRow>("team_bids", "team_id, order_id, round, bid_amount", teamIds, round)
const loadWonOrders = (teamIds: string[]) => loadByTeamIds<WonRow>("team_won_orders", "team_id, order_id, round", teamIds)
const loadInvestments = (teamIds: string[]) =>
  loadByTeamIds<InvestmentRow>("team_investments", "team_id, investment_id", teamIds)
const loadBadgeRows = (teamIds: string[]) =>
  loadByTeamIds<BadgeRow>("team_badge_path", "team_id, opted_in, group_type, greenwashing_penalized", teamIds)

const groupInvestments = (rows: InvestmentRow[]): Map<string, Set<string>> => {
  const byTeam = new Map<string, Set<string>>()
  rows.forEach((row) => {
    const owned = byTeam.get(row.team_id) || new Set<string>()
    owned.add(String(row.investment_id))
    byTeam.set(row.team_id, owned)
  })
  return byTeam
}

// ---------------------------------------------------------------------------
// Engine metadata in game_state.game_phase
// ---------------------------------------------------------------------------
type EngineMeta = {
  settled?: string[]
  settling?: { key: string; by: string; at: string } | null
  r3?: GroupScenarioParams | null
  gw?: "applied" | null
}

const SETTLE_LOCK_STALE_MS = 90_000

const readEngineMeta = (meta: Record<string, any>): EngineMeta => {
  const raw = meta?.engine
  if (!raw || typeof raw !== "object") return {}
  return {
    settled: Array.isArray(raw.settled) ? raw.settled.map((value: unknown) => String(value)) : [],
    settling: raw.settling && typeof raw.settling === "object" ? raw.settling : null,
    r3: parseGroupScenarioParams(raw.r3),
    gw: raw.gw === "applied" ? "applied" : null,
  }
}

export function getEngineMetaFromPhase(rawPhase: string | null | undefined): EngineMeta {
  return readEngineMeta(parseGamePhaseMeta(rawPhase).meta)
}

/** Group-scenario numbers (invited teams, target, paid ranks) fixed at the Round-3 draw. */
export function getGroupScenarioParamsFromPhase(rawPhase: string | null | undefined): GroupScenarioParams | null {
  return getEngineMetaFromPhase(rawPhase).r3 || null
}

const makeOwnerId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
const ENGINE_OWNER_ID = makeOwnerId()

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** A practice round is Round 1 ended before the official session start. */
const isPracticeState = (row: Pick<GameStateRow, "current_round" | "round_start_time">): boolean =>
  Number(row.current_round) === 1 && !row.round_start_time

const settleKeyFor = (round: number, practice: boolean): string => (practice ? "practice" : String(round))

// ---------------------------------------------------------------------------
// Winner selection (same rules as before, for one universe)
// ---------------------------------------------------------------------------
export type RoundWinnerRow = {
  orderId: string
  orderName: string
  winnerTeam: string
  winnerTeamId: string | null
  bidAmount: number
  universe?: string | null
}

type TeamGroup = { universe: string | null; teams: TeamRow[] }

const buildTeamGroups = (teams: TeamRow[], gameMode: string): TeamGroup[] => {
  if (!isLargeCohortGame(gameMode)) return [{ universe: null, teams }]
  const byUniverse = new Map<string, TeamRow[]>()
  teams.forEach((team) => {
    const universe = String(team.universe || "").trim()
    if (!universe) return // not allocated to a universe: cannot take part in an auction
    const group = byUniverse.get(universe) || []
    group.push(team)
    byUniverse.set(universe, group)
  })
  return Array.from(byUniverse.keys())
    .sort()
    .map((universe) => ({ universe, teams: byUniverse.get(universe) || [] }))
}

const getRoundOrders = (round: number, gameMode: string, difficulty: GameDifficulty, wonBeforeRound: Set<string>): Order[] =>
  (ordersData as Order[])
    .map((order) => scaleOrderByDifficulty(order, difficulty))
    .filter((order) => {
      if (!order.id.startsWith("P")) return order.round === round
      // Premium orders stay on offer for several rounds until some team wins them.
      return shouldShowPremiumOrder(order.id, round, gameMode) && !wonBeforeRound.has(order.id)
    })
    .sort((a, b) => Number(a.id.startsWith("P")) - Number(b.id.startsWith("P")))

type GroupSelection = {
  /** teamId -> winning order + bid */
  winners: Map<string, { order: Order; bidAmount: number }>
  rows: RoundWinnerRow[]
}

function selectGroupWinners(params: {
  group: TeamGroup
  orders: Order[]
  bids: BidRow[]
  round: number
  gameMode: string
  roleMap: Map<string, ScenarioRole>
  investmentsByTeam: Map<string, Set<string>>
  penalizedTeamIds: Set<string>
  /** teamId -> orderId already paid for this round (resume after an interrupted settlement) */
  decidedByTeam: Map<string, string>
  /** Round already settled: only report the paid winners, decide nothing new. */
  decidedOnly: boolean
}): GroupSelection {
  const { group, orders, bids, round, gameMode, roleMap, investmentsByTeam, penalizedTeamIds, decidedByTeam, decidedOnly } =
    params
  const scenarios = scenariosData as any[]
  const teamById = new Map(group.teams.map((team) => [team.id, team]))
  const groupBids = bids.filter((bid) => teamById.has(bid.team_id))
  const noRow = (order: Order, label: string): RoundWinnerRow => ({
    orderId: order.id,
    orderName: `${order.id}. ${order.name}`,
    winnerTeam: label,
    winnerTeamId: null,
    bidAmount: 0,
    universe: group.universe,
  })

  // Scenario 1a (coercive): coercive teams without the required investment cannot win C/D orders.
  const scenario1a = scenarios.find(
    (scenario) => scenario.id === "1a" && getScenarioAffectedRounds(scenario, gameMode)?.includes(round)
  )
  const scenario1aOrderTypes = new Set<string>(scenario1a?.effects?.orderTypes || [])
  const scenario1aRequired = String(scenario1a?.effects?.requiredInvestment || "C1")
  const blockedBy1a = new Set<string>()
  if (scenario1a) {
    group.teams.forEach((team) => {
      if (roleMap.get(team.id) !== "coercive") return
      if (!(investmentsByTeam.get(team.id) || new Set()).has(scenario1aRequired)) blockedBy1a.add(team.id)
    })
  }

  // Scenario 1b (mimetic): environmental score breaks ties on C/D orders.
  const scenario1b = scenarios.find(
    (scenario) => scenario.id === "1b" && getScenarioAffectedRounds(scenario, gameMode)?.includes(round)
  )
  const scenario1bOrderTypes = new Set<string>(scenario1b?.effects?.orderTypes || [])

  // Scenario 3 (greenwashing audit): penalised teams cannot win the blocked order types that round.
  const scenario3 = scenarios.find((scenario) => scenario.id === "3")
  const scenario3Active = !!scenario3 && (getScenarioAffectedRounds(scenario3, gameMode) || []).includes(round)
  const scenario3BlockedTypes = new Set<string>(scenario3Active ? scenario3?.effects?.blockedOrderTypes || [] : [])

  const candidatesByOrder = new Map<string, Bid[]>()
  const prioritizationByOrder = new Map<string, "env_points" | undefined>()
  const ordersWithBids = new Set<string>()

  orders.forEach((order) => {
    const orderType = order.id.slice(-1)
    const orderBids = groupBids.filter((bid) => bid.order_id === order.id)
    if (orderBids.length > 0) ordersWithBids.add(order.id)
    const eligible = orderBids.filter((bid) => {
      if (scenario1a && scenario1aOrderTypes.has(orderType) && blockedBy1a.has(bid.team_id)) return false
      if (scenario3BlockedTypes.has(orderType) && penalizedTeamIds.has(bid.team_id)) return false
      return true
    })
    candidatesByOrder.set(
      order.id,
      eligible.map((bid) => {
        const team = teamById.get(bid.team_id)
        return {
          orderId: bid.order_id,
          bidAmount: Number(bid.bid_amount),
          teamId: bid.team_id,
          teamCredits: Number(team?.credits || 0),
          teamStats: {
            eco: Number(team?.eco_points || 0),
            env: Number(team?.env_points || 0),
            soc: Number(team?.soc_points || 0),
          },
        }
      })
    )
    prioritizationByOrder.set(
      order.id,
      scenario1b && scenario1bOrderTypes.has(orderType) ? (scenario1b.effects.prioritizationType as "env_points") : undefined
    )
  })

  const winners = new Map<string, { order: Order; bidAmount: number }>()
  const takenOrders = new Set<string>()

  // Winners already paid in an interrupted settlement are final.
  decidedByTeam.forEach((orderId, teamId) => {
    if (!teamById.has(teamId)) return
    const order = orders.find((candidate) => candidate.id === orderId)
    if (!order) return
    const bid = groupBids.find((candidate) => candidate.team_id === teamId && candidate.order_id === orderId)
    winners.set(teamId, { order, bidAmount: Number(bid?.bid_amount || 0) })
    takenOrders.add(orderId)
  })

  const openCandidates = (orderId: string): Bid[] =>
    (candidatesByOrder.get(orderId) || []).filter((candidate) => candidate.teamId && !winners.has(candidate.teamId))

  // Step 1: provisional winner per order.
  const provisional: Array<{ order: Order; teamId: string; bidAmount: number }> = []
  const openOrders = decidedOnly ? [] : orders
  openOrders.forEach((order) => {
    if (takenOrders.has(order.id)) return
    const winner = calculateOrderWinner(order, openCandidates(order.id), prioritizationByOrder.get(order.id))
    if (winner?.teamId) provisional.push({ order, teamId: winner.teamId, bidAmount: winner.bidAmount })
  })

  // Step 2: a team may bid on two orders but wins only one: its highest winning bid.
  ;[...provisional]
    .sort((a, b) => b.bidAmount - a.bidAmount)
    .forEach((candidate) => {
      if (winners.has(candidate.teamId) || takenOrders.has(candidate.order.id)) return
      winners.set(candidate.teamId, { order: candidate.order, bidAmount: candidate.bidAmount })
      takenOrders.add(candidate.order.id)
    })

  // Step 3: orders left without a winner go to the next eligible bidder.
  openOrders.forEach((order) => {
    if (takenOrders.has(order.id)) return
    const fallback = calculateOrderWinner(order, openCandidates(order.id), prioritizationByOrder.get(order.id))
    if (fallback?.teamId) {
      winners.set(fallback.teamId, { order, bidAmount: fallback.bidAmount })
      takenOrders.add(order.id)
    }
  })

  const winnerByOrder = new Map<string, { teamId: string; bidAmount: number }>()
  winners.forEach((selection, teamId) => winnerByOrder.set(selection.order.id, { teamId, bidAmount: selection.bidAmount }))

  const rows: RoundWinnerRow[] = orders.map((order) => {
    const winner = winnerByOrder.get(order.id)
    if (winner) {
      return {
        orderId: order.id,
        orderName: `${order.id}. ${order.name}`,
        winnerTeam: teamById.get(winner.teamId)?.team_name || "Unknown",
        winnerTeamId: winner.teamId,
        bidAmount: winner.bidAmount,
        universe: group.universe,
      }
    }
    return noRow(order, ordersWithBids.has(order.id) ? "No eligible winner" : "No bids")
  })

  return { winners, rows }
}

// ---------------------------------------------------------------------------
// settleRound
// ---------------------------------------------------------------------------
export type SettleRoundResult = {
  status: "settled" | "already_settled" | "busy" | "not_ended" | "error"
  practice: boolean
  winners: RoundWinnerRow[]
  /** Bids of the round (for bidder counts on the facilitator screen). */
  bids: Array<{ team_id: string; order_id: string }>
  teams: TeamRow[]
  /** Problems the facilitator should know about. Empty when everything was applied. */
  issues: string[]
}

type SettleLock = "acquired" | "done" | "busy" | "missing"

async function acquireSettleLock(sessionName: string, key: string): Promise<SettleLock> {
  let outcome: SettleLock = "busy"
  const result = await mutateGameState(sessionName, (_row, meta) => {
    const engine = readEngineMeta(meta)
    if ((engine.settled || []).includes(key)) {
      outcome = "done"
      return null
    }
    const current = engine.settling
    const isFresh = current && Date.now() - new Date(current.at).getTime() < SETTLE_LOCK_STALE_MS
    if (current && current.key === key && current.by !== ENGINE_OWNER_ID && isFresh) {
      outcome = "busy"
      return null
    }
    outcome = "acquired"
    return {
      meta: {
        ...meta,
        engine: { ...(meta.engine || {}), settling: { key, by: ENGINE_OWNER_ID, at: new Date().toISOString() } },
      },
    }
  })
  if (result.reason === "not_found") return "missing"
  if (!result.ok && result.reason !== "aborted") return "busy"
  return outcome
}

async function releaseSettleLock(sessionName: string, key: string, markDone: boolean): Promise<boolean> {
  const result = await mutateGameState(sessionName, (_row, meta) => {
    const engine = readEngineMeta(meta)
    const settled = new Set(engine.settled || [])
    if (markDone) settled.add(key)
    const nextEngine: Record<string, any> = { ...(meta.engine || {}), settled: Array.from(settled) }
    if (engine.settling && engine.settling.key === key) nextEngine.settling = null
    return { meta: { ...meta, engine: nextEngine } }
  })
  return result.ok
}

const describeFailure = (teamName: string, action: string, reason?: string): string =>
  `${teamName}: ${action} could not be saved${reason ? ` (${reason})` : ""}.`

export async function settleRound(params: {
  sessionName: string
  gameMode: string
  difficulty: GameDifficulty
  round: number
}): Promise<SettleRoundResult> {
  const { sessionName, difficulty, round } = params
  const empty = (status: SettleRoundResult["status"], issues: string[] = [], practice = false): SettleRoundResult => ({
    status,
    practice,
    winners: [],
    bids: [],
    teams: [],
    issues,
  })

  const stateRow = await getGameStateRow(sessionName)
  if (!stateRow) return empty("error", ["No game state found for this session."])
  if (!stateRow.round_ended || Number(stateRow.current_round) !== Number(round)) return empty("not_ended")

  const practice = isPracticeState(stateRow)
  const roundKey = practice ? 0 : round
  const settleKey = settleKeyFor(round, practice)

  let lock = await acquireSettleLock(sessionName, settleKey)
  // Another facilitator screen is settling this round: wait for it instead of doing it twice.
  for (let waited = 0; lock === "busy" && waited < 60; waited += 1) {
    await sleep(1500)
    lock = await acquireSettleLock(sessionName, settleKey)
  }
  if (lock === "missing") return empty("error", ["No game state found for this session."], practice)
  if (lock === "busy") return empty("busy", ["Another screen is still calculating this round."], practice)

  const issues: string[] = []
  try {
    const teams = await loadSessionTeamRows(sessionName)
    const teamIds = teams.map((team) => team.id)
    const gameMode = resolveSessionGameMode(teams, params.gameMode)
    if (teamIds.length === 0) {
      if (lock === "acquired") await releaseSettleLock(sessionName, settleKey, true)
      return { ...empty(lock === "done" ? "already_settled" : "settled", [], practice) }
    }

    const [bids, wonOrders, investmentRows, badgeRows] = await Promise.all([
      loadRoundBids(teamIds, round),
      loadWonOrders(teamIds),
      loadInvestments(teamIds),
      loadBadgeRows(teamIds),
    ])
    const investmentsByTeam = groupInvestments(investmentRows)
    const roleMap = resolveSessionRoleMap(teams, gameMode, sessionName)
    const penalizedTeamIds = new Set(badgeRows.filter((row) => row.greenwashing_penalized).map((row) => row.team_id))
    const wonBeforeRound = new Set(wonOrders.filter((won) => Number(won.round) < round).map((won) => won.order_id))
    const orders = getRoundOrders(round, gameMode, difficulty, wonBeforeRound)
    const groups = buildTeamGroups(teams, gameMode)
    const winMarker = winMarkerKey(roundKey)

    // Winners that were already paid for this round (from the team markers).
    const decidedByTeam = new Map<string, string>()
    teams.forEach((team) => {
      const marker = getNoteMarker(team.session_notes, winMarker)
      if (marker) decidedByTeam.set(team.id, marker.split(":")[0])
    })

    const winnerRows: RoundWinnerRow[] = []
    const payoutTasks: Array<() => Promise<void>> = []
    const teamById = new Map(teams.map((team) => [team.id, team]))

    groups.forEach((group) => {
      const selection = selectGroupWinners({
        group,
        orders,
        bids,
        round,
        gameMode,
        roleMap,
        investmentsByTeam,
        penalizedTeamIds,
        decidedByTeam,
        decidedOnly: lock === "done",
      })
      winnerRows.push(...selection.rows)
      if (lock !== "acquired") return

      selection.winners.forEach((winnerSelection, teamId) => {
        const teamName = teamById.get(teamId)?.team_name || "Team"
        const payout = getOrderPayoutCredits(winnerSelection.order, winnerSelection.bidAmount, difficulty)
        payoutTasks.push(async () => {
          // Credits and the "paid" marker are one atomic write: a repeat is skipped.
          const paid = await applyTeamDelta(
            teamId,
            { credits: payout },
            {
              guard: (team) => getNoteMarker(team.session_notes, winMarker) === null,
              set: (team) => ({
                session_notes: setNoteMarker(team.session_notes, winMarker, `${winnerSelection.order.id}:${payout}`),
              }),
            }
          )
          if (!paid.ok && paid.reason !== "aborted") {
            issues.push(describeFailure(teamName, `payout of ${payout} credits for order ${winnerSelection.order.id}`, paid.message))
            return
          }
          const { error } = await supabase.from("team_won_orders").upsert(
            {
              team_id: teamId,
              order_id: winnerSelection.order.id,
              round,
              revenue: winnerSelection.order.revenue,
            },
            { onConflict: "team_id,order_id,round" }
          )
          if (error) issues.push(describeFailure(teamName, `won-order record for ${winnerSelection.order.id}`, error.message))
        })
      })
    })

    if (lock === "done") {
      return { status: "already_settled", practice, winners: winnerRows, bids, teams, issues }
    }

    await runInBatches(payoutTasks)

    if (!practice) {
      issues.push(...(await settleGroupScenarios({ sessionName, gameMode, difficulty, round, teams, roleMap, investmentsByTeam })))
      if (round === getGameLength(gameMode)) {
        issues.push(...(await settleEndOfGame({ gameMode, difficulty, round, teams, badgeRows })))
      }
    }

    // End-of-round snapshot for every team (one request), taken after all settlements.
    const settledTeams = await loadSessionTeamRows(sessionName)
    if (!practice) {
      const wonThisRound = new Map<string, number>()
      winnerRows.forEach((row) => {
        if (row.winnerTeamId) wonThisRound.set(row.winnerTeamId, (wonThisRound.get(row.winnerTeamId) || 0) + 1)
      })
      const { error: statsError } = await supabase.from("team_round_stats").upsert(
        settledTeams.map((team) => ({
          team_id: team.id,
          round,
          credits: Number(team.credits || 0),
          eco_points: Number(team.eco_points || 0),
          env_points: Number(team.env_points || 0),
          soc_points: Number(team.soc_points || 0),
          orders_won: wonThisRound.get(team.id) || 0,
        })),
        { onConflict: "team_id,round" }
      )
      if (statsError) issues.push(`Round snapshot could not be saved (${statsError.message}).`)
    }

    // Only mark the round as settled when everything was applied, so a retry can finish the rest.
    const released = await releaseSettleLock(sessionName, settleKey, issues.length === 0)
    if (!released) issues.push("The round could not be marked as settled.")

    return { status: "settled", practice, winners: winnerRows, bids, teams: settledTeams, issues }
  } catch (error) {
    await releaseSettleLock(sessionName, settleKey, false)
    const message = error instanceof Error ? error.message : String(error)
    return empty("error", [`Round settlement failed: ${message}`], practice)
  }
}

// ---------------------------------------------------------------------------
// Group scenarios 2a / 2b (played across the whole session)
// ---------------------------------------------------------------------------
const rankForRewardPool = (teams: TeamRow[], scoreColumn: "eco_points" | "env_points" | "soc_points"): TeamRow[] =>
  [...teams].sort((a, b) => {
    const scoreDelta = Number(b[scoreColumn] || 0) - Number(a[scoreColumn] || 0)
    if (scoreDelta !== 0) return scoreDelta
    const totalA = Number(a.eco_points || 0) + Number(a.env_points || 0) + Number(a.soc_points || 0)
    const totalB = Number(b.eco_points || 0) + Number(b.env_points || 0) + Number(b.soc_points || 0)
    if (totalB !== totalA) return totalB - totalA
    return String(a.id).localeCompare(String(b.id))
  })

async function settleGroupScenarios(params: {
  sessionName: string
  gameMode: string
  difficulty: GameDifficulty
  round: number
  teams: TeamRow[]
  roleMap: Map<string, ScenarioRole>
  investmentsByTeam: Map<string, Set<string>>
}): Promise<string[]> {
  const { sessionName, gameMode, difficulty, round, teams, roleMap, investmentsByTeam } = params
  const issues: string[] = []
  const scenarios = scenariosData as any[]
  const stateRow = await getGameStateRow(sessionName)
  const publicGoodsTeams = teams.filter((team) => roleMap.get(team.id) === "publicGoods")
  const rewardPoolTeams = teams.filter((team) => roleMap.get(team.id) === "rewardPooling")
  const groupParams =
    getGroupScenarioParamsFromPhase(stateRow?.game_phase) ||
    buildGroupScenarioParams(publicGoodsTeams.length, rewardPoolTeams.length, scenarios)
  const tasks: Array<() => Promise<void>> = []

  // 2a Workplace Safety Fund: if enough invited teams hold the investment, every invited team gets the bonus.
  scenarios
    .filter((scenario) => scenario.effects?.type === "workplaceSafetyFund" && Number(scenario.effects?.checkRound || 4) === round)
    .forEach((scenario) => {
      const requiredInvestment = String(scenario.effects?.targetInvestment || "A1")
      const bonusPoints = Number(scenario.effects?.bonusPoints || 6)
      const investors = publicGoodsTeams.filter((team) => (investmentsByTeam.get(team.id) || new Set()).has(requiredInvestment))
      const target = groupParams.publicGoods.target
      const met = publicGoodsTeams.length > 0 && investors.length >= target
      publicGoodsTeams.forEach((team) => {
        const investedFlag = investors.some((investor) => investor.id === team.id) ? "invested" : "not_invested"
        const value = `R${round}:${met ? "met" : "missed"}:${investors.length}of${target}:${investedFlag}:${met ? `+${bonusPoints}` : "0"}`
        tasks.push(async () => {
          const result = await applyTeamDelta(
            team.id,
            met ? { soc_points: bonusPoints } : {},
            {
              guard: (current) => getNoteMarker(current.session_notes, SAFETY_FUND_NOTE_KEY) === null,
              set: (current) => ({ session_notes: setNoteMarker(current.session_notes, SAFETY_FUND_NOTE_KEY, value) }),
            }
          )
          if (!result.ok && result.reason !== "aborted") {
            issues.push(describeFailure(team.team_name, "Workplace Safety Fund outcome", result.message))
          }
        })
      })
    })

  // 2b Carbon Bonus Pool: the invited teams are ranked against each other; the top ranks are paid.
  scenarios
    .filter((scenario) => scenario.effects?.type === "rewardPool" && getRewardRound(scenario, gameMode) === round)
    .forEach((scenario) => {
      const scoreColumn = (scenario.effects?.scoreType || "env_points") as "eco_points" | "env_points" | "soc_points"
      const rewards: Array<{ rank: number; credits: number }> = (Array.isArray(scenario.effects?.rewards) ? scenario.effects.rewards : [])
        .slice(0, groupParams.rewardPooling.paidRanks)
        .map((reward: { rank: number; credits: number }) => ({
          rank: reward.rank,
          credits: scaleRewardCredits(reward.credits, difficulty),
        }))
      rankForRewardPool(rewardPoolTeams, scoreColumn).forEach((team, index) => {
        const rank = index + 1
        const credits = rewards.find((reward) => reward.rank === rank)?.credits || 0
        const value = `R${round}:rank${rank}of${rewardPoolTeams.length}:${credits > 0 ? `+${credits}` : "0"}`
        tasks.push(async () => {
          const result = await applyTeamDelta(
            team.id,
            credits > 0 ? { credits } : {},
            {
              guard: (current) => getNoteMarker(current.session_notes, REWARD_POOL_NOTE_KEY) === null,
              set: (current) => ({ session_notes: setNoteMarker(current.session_notes, REWARD_POOL_NOTE_KEY, value) }),
            }
          )
          if (!result.ok && result.reason !== "aborted") {
            issues.push(describeFailure(team.team_name, "Carbon Bonus Pool outcome", result.message))
          }
        })
      })
    })

  await runInBatches(tasks)
  return issues
}

// ---------------------------------------------------------------------------
// End of game: threat / incentive settlement, loan repayment, bankruptcy
// ---------------------------------------------------------------------------
async function settleEndOfGame(params: {
  gameMode: string
  difficulty: GameDifficulty
  round: number
  teams: TeamRow[]
  badgeRows: BadgeRow[]
}): Promise<string[]> {
  const { difficulty, round, teams, badgeRows } = params
  const issues: string[] = []
  const scenario3 = (scenariosData as any[]).find((scenario) => scenario.id === "3")
  const effects = scenario3?.effects || {}
  const threatTarget = scaleBadgeTargetScore(Number(effects.threatTargetScore ?? 55), difficulty)
  const threatFine = scaleRewardCredits(Math.abs(Number(effects.threatFineCredits ?? 15)), difficulty)
  const incentiveTarget = scaleBadgeTargetScore(Number(effects.incentiveTargetSocScore ?? 65), difficulty)
  const incentiveBonus = scaleRewardCredits(Number(effects.incentiveBonusCredits ?? 30), difficulty)
  const loanTerms = getLoanTermsForDifficulty(difficulty)
  const groupByTeam = new Map(badgeRows.map((row) => [row.team_id, row.group_type]))

  const tasks = teams.map((team) => async () => {
    const result = await mutateTeam(team.id, (current) => {
      if (getNoteMarker(current.session_notes, FINAL_SETTLEMENT_NOTE_KEY) !== null) return null

      let credits = Number(current.credits || 0)
      const parts: string[] = []
      const updates: Partial<TeamRow> = {}
      let notes = String(current.session_notes || "")

      const groupType = groupByTeam.get(current.id)
      if (groupType === "threatening") {
        const reached = Number(current.env_points || 0) >= threatTarget || Number(current.soc_points || 0) >= threatTarget
        if (!reached) credits -= threatFine
        parts.push(reached ? "threat_met:0" : `threat_fine:-${threatFine}`)
      } else if (groupType === "incentivizing") {
        const reached = Number(current.soc_points || 0) >= incentiveTarget
        if (reached) credits += incentiveBonus
        parts.push(reached ? `incentive_bonus:+${incentiveBonus}` : "incentive_missed:0")
      }

      const loanTaken = getNoteMarker(notes, LOAN_NOTE_KEY) !== null
      const loanRepaid = getNoteMarker(notes, LOAN_REPAID_NOTE_KEY) !== null
      if (loanTaken && !loanRepaid) {
        credits -= loanTerms.repayment
        notes = setNoteMarker(notes, LOAN_REPAID_NOTE_KEY, `R${round}:${loanTerms.repayment}`)
        parts.push(`loan_repaid:-${loanTerms.repayment}`)
        if (credits < 0) {
          // Announced loan term: a penalty applies when the repayment cannot be covered.
          // The marker records the points actually deducted (a score cannot drop below zero).
          if (loanTerms.penaltyType === "env_points") {
            const before = Number(current.env_points || 0)
            updates.env_points = applyPointPenalty(before, -loanTerms.penaltyPoints)
            parts.push(`loan_penalty:-${before - Number(updates.env_points)}env`)
          } else {
            const before = Number(current.eco_points || 0)
            updates.eco_points = applyPointPenalty(before, -loanTerms.penaltyPoints)
            parts.push(`loan_penalty:-${before - Number(updates.eco_points)}eco`)
          }
        }
      }
      const bankrupt = credits < 0
      if (bankrupt) {
        notes = setNoteMarker(notes, BANKRUPT_NOTE_KEY, `R${round}:${Math.round(credits * 100) / 100}`)
        parts.push("bankrupt")
      }
      notes = setNoteMarker(notes, FINAL_SETTLEMENT_NOTE_KEY, `R${round}:${parts.length > 0 ? parts.join(";") : "none"}`)

      return { ...updates, credits, is_bankrupt: bankrupt, session_notes: notes }
    })
    if (!result.ok && result.reason !== "aborted") {
      issues.push(describeFailure(team.team_name, "end-of-game settlement", result.message))
    }
  })

  await runInBatches(tasks)
  return issues
}

// ---------------------------------------------------------------------------
// advanceToRound
// ---------------------------------------------------------------------------
export type AdvanceRoundResult = {
  ok: boolean
  issues: string[]
  rolesDrawn?: { drawn: number; failed: number }
}

const firstRoleScenarioRound = (gameMode: string): number => {
  const rounds = (scenariosData as any[])
    .filter((scenario) => ["1a", "1b", "2a", "2b"].includes(String(scenario.id)))
    .map((scenario) => getScenarioRound(scenario, gameMode))
    .filter((value) => Number.isFinite(value))
  return rounds.length > 0 ? Math.min(...rounds) : 3
}

/** Teams that have done anything so far (a bid or an investment). */
async function loadActiveTeamIds(teamIds: string[]): Promise<Set<string>> {
  const active = new Set<string>()
  const [bidRows, investmentRows] = await Promise.all([
    loadByTeamIds<{ team_id: string }>("team_bids", "team_id", teamIds),
    loadByTeamIds<{ team_id: string }>("team_investments", "team_id", teamIds),
  ])
  bidRows.forEach((row) => active.add(row.team_id))
  investmentRows.forEach((row) => active.add(row.team_id))
  return active
}

export async function advanceToRound(params: {
  sessionName: string
  gameMode: string
  difficulty: GameDifficulty
  nextRound: number
}): Promise<AdvanceRoundResult> {
  const { sessionName, difficulty, nextRound } = params
  const issues: string[] = []
  let rolesDrawn: AdvanceRoundResult["rolesDrawn"]

  try {
    let teams = await loadSessionTeamRows(sessionName)
    if (teams.length === 0) return { ok: false, issues: ["No teams found in this session."] }
    const gameMode = resolveSessionGameMode(teams, params.gameMode)

    // 1) Draw and store the Round-3 scenario roles before the round opens.
    if (nextRound === firstRoleScenarioRound(gameMode)) {
      const needsDraw = teams.some((team) => !hasStoredScenarioRoleMarker(team))
      if (needsDraw) {
        const activeTeamIds = await loadActiveTeamIds(teams.map((team) => team.id))
        let failed = 0
        let drawn = 0
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const draw = await ensureRound3RolesStored(teams, gameMode, sessionName, activeTeamIds)
          drawn += draw.drawn
          failed = draw.failed
          teams = await loadSessionTeamRows(sessionName)
          if (failed === 0) break
        }
        rolesDrawn = { drawn, failed }
        if (failed > 0) issues.push(`Scenario roles could not be stored for ${failed} team(s).`)
      }
      const roleMap = resolveSessionRoleMap(teams, gameMode, sessionName)
      const count = (role: ScenarioRole) => teams.filter((team) => roleMap.get(team.id) === role).length
      const groupParams = buildGroupScenarioParams(count("publicGoods"), count("rewardPooling"), scenariosData as any[])
      const stored = await mutateGameState(sessionName, (_row, meta) => ({
        meta: { ...meta, engine: { ...(meta.engine || {}), r3: groupParams } },
      }))
      if (!stored.ok) issues.push("Scenario group sizes could not be stored.")
    }

    // 2) Round income. Guarded by the team's own round counter, so it is paid exactly once.
    const income = getRoundIncomeForDifficulty(nextRound, difficulty)
    const incomeTasks = teams.map((team) => async () => {
      const result = await applyTeamDelta(
        team.id,
        { credits: income },
        {
          guard: (current) => Number(current.current_round || 1) < nextRound,
          set: () => ({ current_round: nextRound }),
        }
      )
      if (!result.ok && result.reason !== "aborted") {
        issues.push(describeFailure(team.team_name, `round income of ${income} credits`, result.message))
      }
    })
    await runInBatches(incomeTasks, 8)

    // 3) Open the round for everyone.
    const flipped = await mutateGameState(sessionName, (_row, meta) => {
      const { lastMinuteEndsAt: _endsAt, lastMinuteRemainingSeconds: _remaining, ...restMeta } = meta
      const startedAt = new Date().toISOString()
      // Round start times are kept so the debrief can tell in which round each
      // investment was bought.
      const engine = { ...(restMeta.engine || {}) }
      engine.roundStarts = { ...(engine.roundStarts || {}), [String(nextRound)]: startedAt }
      return {
        updates: {
          current_round: nextRound,
          round_ended: false,
          round_start_time: startedAt,
        },
        meta: { ...restMeta, engine },
      }
    })
    if (!flipped.ok) {
      issues.push("The round could not be opened. Please try again.")
      return { ok: false, issues, rolesDrawn }
    }
    return { ok: true, issues, rolesDrawn }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, issues: [...issues, `Advancing the round failed: ${message}`], rolesDrawn }
  }
}

// ---------------------------------------------------------------------------
// Official Round 1 start: wipe engine markers left by the practice round
// ---------------------------------------------------------------------------
export async function clearEngineStateForOfficialStart(sessionName: string): Promise<void> {
  const teams = await loadSessionTeamRows(sessionName)
  const tasks = teams
    .filter((team) => stripEngineMarkers(team.session_notes) !== (String(team.session_notes || "").trim() || null))
    .map((team) => async () => {
      await mutateTeam(team.id, (current) => ({ session_notes: stripEngineMarkers(current.session_notes) }))
    })
  await runInBatches(tasks)
  await mutateGameState(sessionName, (row, meta) => {
    const { engine: _engine, ...restMeta } = meta
    const startedAt = row.round_start_time || new Date().toISOString()
    return { meta: { ...restMeta, engine: { roundStarts: { "1": startedAt } } } }
  })
}

// ---------------------------------------------------------------------------
// Round-6 greenwashing audit
// ---------------------------------------------------------------------------
type TeamListItem = { team_id: string; team_name: string }

export type GreenwashingAudit = {
  greenwashingTeams: TeamListItem[]
  penalizedTeams: TeamListItem[]
  threateningTeams: TeamListItem[]
  incentivizingTeams: TeamListItem[]
  /** True when the audit was already applied; the stored groups are returned. */
  alreadyApplied: boolean
}

const toListItem = (team: TeamData): TeamListItem => ({ team_id: team.id, team_name: team.team_name })

export async function prepareGreenwashingAudit(params: {
  sessionName: string
  contradictoryInvestments: string[]
}): Promise<GreenwashingAudit> {
  const teams = await loadSessionTeamRows(params.sessionName)
  const teamIds = teams.map((team) => team.id)
  const eligibleTeams = teams.filter((team) => {
    const strategy = teamDominanceFromProfileOrPoints(team)
    return strategy === "sust" || strategy === "balanced"
  })
  if (teamIds.length === 0) {
    return { greenwashingTeams: [], penalizedTeams: [], threateningTeams: [], incentivizingTeams: [], alreadyApplied: false }
  }

  const [investmentRows, badgeRows] = await Promise.all([loadInvestments(teamIds), loadBadgeRows(teamIds)])
  const investmentsByTeam = groupInvestments(investmentRows)
  const isGreenwasher = (team: TeamData) =>
    params.contradictoryInvestments.some((investmentId) => (investmentsByTeam.get(team.id) || new Set()).has(investmentId))
  const greenwashingTeams = eligibleTeams.filter(isGreenwasher)

  // Already applied (facilitator reopened the dialog or reloaded): show the stored groups, never redraw.
  const applied = badgeRows.filter((row) => row.greenwashing_penalized || row.group_type)
  if (applied.length > 0) {
    const teamById = new Map(teams.map((team) => [team.id, team]))
    const pick = (predicate: (row: BadgeRow) => boolean) =>
      applied
        .filter(predicate)
        .map((row) => teamById.get(row.team_id))
        .filter((team): team is TeamRow => !!team)
        .map(toListItem)
    return {
      greenwashingTeams: greenwashingTeams.map(toListItem),
      penalizedTeams: pick((row) => !!row.greenwashing_penalized),
      threateningTeams: pick((row) => row.group_type === "threatening"),
      incentivizingTeams: pick((row) => row.group_type === "incentivizing"),
      alreadyApplied: true,
    }
  }

  // Half of the greenwashing teams (rounded up) are penalised at random. The draw is
  // seeded by the session and its greenwashing teams, so reopening the audit before
  // it is applied shows the same teams instead of drawing again.
  const orderedGreenwashers = [...greenwashingTeams].sort((a, b) => String(a.id).localeCompare(String(b.id)))
  const shuffled = seededShuffle(
    orderedGreenwashers,
    `greenwashing|${params.sessionName}|${orderedGreenwashers.map((team) => team.id).join(",")}`
  )
  const penalizedTeams = shuffled.slice(0, Math.ceil(shuffled.length / 2))
  const penalizedIds = new Set(penalizedTeams.map((team) => team.id))

  // The other sustainability / balanced teams are split by environmental score:
  // lower half is threatened, upper half is offered the incentive.
  const rankedByEnv = eligibleTeams
    .filter((team) => !penalizedIds.has(team.id))
    .sort((a, b) => {
      const envDelta = Number(a.env_points || 0) - Number(b.env_points || 0)
      if (envDelta !== 0) return envDelta
      return a.team_name.localeCompare(b.team_name)
    })
  const threateningCount = Math.ceil(rankedByEnv.length / 2)

  return {
    greenwashingTeams: greenwashingTeams.map(toListItem),
    penalizedTeams: penalizedTeams.map(toListItem),
    threateningTeams: rankedByEnv.slice(0, threateningCount).map(toListItem),
    incentivizingTeams: rankedByEnv.slice(threateningCount).map(toListItem),
    alreadyApplied: false,
  }
}

export async function applyGreenwashingAudit(params: {
  sessionName: string
  audit: GreenwashingAudit
  penaltyPoints: number
  round: number
}): Promise<string[]> {
  const { sessionName, audit, penaltyPoints, round } = params
  const issues: string[] = []
  if (audit.alreadyApplied) return issues

  const teams = await loadSessionTeamRows(sessionName)
  const teamIds = teams.map((team) => team.id)
  const existingBadgeRows = await loadBadgeRows(teamIds)
  const optedInByTeam = new Map(existingBadgeRows.map((row) => [row.team_id, !!row.opted_in]))
  const penalizedIds = new Set(audit.penalizedTeams.map((team) => team.team_id))
  const threateningIds = new Set(audit.threateningTeams.map((team) => team.team_id))
  const incentivizingIds = new Set(audit.incentivizingTeams.map((team) => team.team_id))

  // Groups first (one request), so a retry sees the audit as applied and never redraws.
  const now = new Date().toISOString()
  const badgeRows = Array.from(new Set([...penalizedIds, ...threateningIds, ...incentivizingIds])).map((teamId) => ({
    team_id: teamId,
    opted_in: optedInByTeam.get(teamId) ?? false,
    group_type: penalizedIds.has(teamId) ? null : threateningIds.has(teamId) ? "threatening" : "incentivizing",
    greenwashing_penalized: penalizedIds.has(teamId),
    updated_at: now,
  }))
  if (badgeRows.length > 0) {
    const { error } = await supabase.from("team_badge_path").upsert(badgeRows, { onConflict: "team_id" })
    if (error) {
      issues.push(`Audit groups could not be saved (${error.message}).`)
      return issues
    }
  }

  const tasks = audit.penalizedTeams.map((team) => async () => {
    const result = await applyTeamDelta(
      team.team_id,
      { soc_points: penaltyPoints },
      {
        floorPenaltyAtZero: true,
        guard: (current) => getNoteMarker(current.session_notes, GREENWASHING_NOTE_KEY) === null,
        // The marker records the points actually deducted (a score cannot drop below zero).
        set: (current) => ({
          session_notes: setNoteMarker(
            current.session_notes,
            GREENWASHING_NOTE_KEY,
            `R${round}:${applyPointPenalty(current.soc_points, penaltyPoints) - Number(current.soc_points || 0)}`
          ),
        }),
      }
    )
    if (!result.ok && result.reason !== "aborted") {
      issues.push(describeFailure(team.team_name, "greenwashing penalty", result.message))
    }
  })
  await runInBatches(tasks)

  await mutateGameState(sessionName, (_row, meta) => ({
    meta: { ...meta, engine: { ...(meta.engine || {}), gw: "applied" } },
  }))
  return issues
}

/** Strategy shown next to a team name on the facilitator screen. */
export const getTeamDeclaredStrategy = (team: TeamData) => getTeamStrategyProfile(team)
