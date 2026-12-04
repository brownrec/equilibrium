// Round-3 scenario roles (control / coercive / mimetic / public goods / reward pooling).
//
// Roles are drawn ONCE per universe when the game advances to the first scenario
// round, and stored on each team (session_notes marker `r3_role=`). The game, the
// admin screen, the debrief charts and the data export all read that stored role.
// Sessions played before roles were stored fall back to the same seeded draw the
// game used at the time (per universe).

import {
  TeamData,
  getNoteMarker,
  getTeamStrategyProfile,
  mutateTeam,
  setNoteMarker,
} from "./team-operations"
import { isLargeCohortGame } from "./game-mode-utils"

export type ScenarioRole = "control" | "coercive" | "mimetic" | "publicGoods" | "rewardPooling"
export type StrategyProfile = "eco" | "sust" | "balanced"

export type ScenarioRoleAssignments = {
  control: number[]
  coercive: number[]
  mimetic: number[]
  publicGoods: number[]
  rewardPooling: number[]
}

export const SCENARIO_ROLE_KEYS: ScenarioRole[] = [
  "control",
  "coercive",
  "mimetic",
  "publicGoods",
  "rewardPooling",
]

export const R3_ROLE_NOTE_KEY = "r3_role"
export const R3_BASIS_NOTE_KEY = "r3_basis"
/** Stored for teams that are not part of the Round-3 draw. */
export const R3_ROLE_NOT_ELIGIBLE = "none" // sustainability-strategy teams
export const R3_ROLE_INACTIVE = "inactive" // no activity before the draw

export function teamDominanceFromPoints(team: Pick<TeamData, "eco_points" | "env_points" | "soc_points">): StrategyProfile {
  const eco = Number(team.eco_points || 0)
  const env = Number(team.env_points || 0)
  const soc = Number(team.soc_points || 0)
  if (eco >= env && eco >= soc) return "eco"
  if (env + soc > eco) return "sust"
  return "balanced"
}

export function teamDominanceFromProfileOrPoints(team: TeamData): StrategyProfile {
  const profile = getTeamStrategyProfile(team)
  if (profile) return profile
  return teamDominanceFromPoints(team)
}

function hashSeed(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function createSeededRng(seedText: string): () => number {
  let state = hashSeed(seedText) || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function shuffleWithRng<T>(items: T[], random: () => number): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  return copy
}

/** Deterministic shuffle: the same seed text always gives the same order. */
export function seededShuffle<T>(items: T[], seedText: string): T[] {
  return shuffleWithRng(items, createSeededRng(seedText))
}

const sortByCreatedAt = <T extends Pick<TeamData, "created_at" | "id">>(teams: T[]): T[] =>
  [...teams].sort((a, b) => {
    const delta = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    if (delta !== 0) return delta
    return String(a.id).localeCompare(String(b.id))
  })

const normalizeRole = (raw: string | null): ScenarioRole | null => {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  const match = SCENARIO_ROLE_KEYS.find((role) => role.toLowerCase() === value)
  return match || null
}

/** Role stored on the team, or null when none is stored / team is outside the draw. */
export function getStoredScenarioRole(team: Pick<TeamData, "session_notes">): ScenarioRole | null {
  return normalizeRole(getNoteMarker(team.session_notes, R3_ROLE_NOTE_KEY))
}

export function hasStoredScenarioRoleMarker(team: Pick<TeamData, "session_notes">): boolean {
  return getNoteMarker(team.session_notes, R3_ROLE_NOTE_KEY) !== null
}

/** Universe key used for grouping: universes only exist in large-cohort games. */
export function getRoleScopeKey(team: Pick<TeamData, "universe">, gameMode: string): string | null {
  if (!isLargeCohortGame(gameMode)) return "all"
  const universe = String(team.universe || "").trim()
  return universe || null
}

/**
 * Seeded draw for one universe (the algorithm in production since 8 May 2026):
 * ECO and BALANCED teams are pooled, shuffled and dealt round-robin into the five
 * buckets. Sustainability teams are not part of the draw.
 * `activeTeamIds` (optional) excludes teams that never acted, so empty
 * registrations do not take up places in the treatment groups.
 */
export function drawUniverseRoles(
  gameMode: string,
  sessionName: string | null | undefined,
  universeKey: string,
  universeTeams: TeamData[],
  activeTeamIds?: Set<string>
): Map<string, ScenarioRole> {
  const sortedTeams = sortByCreatedAt(universeTeams)
  const seed = `${gameMode}|${sessionName || "no-session"}|${universeKey || "all"}|${sortedTeams.map((t) => t.id).join(",")}`
  const random = createSeededRng(seed)

  const eligibleByStrategy: Record<"eco" | "balanced", number[]> = { eco: [], balanced: [] }
  sortedTeams.forEach((team, index) => {
    if (activeTeamIds && !activeTeamIds.has(team.id)) return
    const strategy = teamDominanceFromProfileOrPoints(team)
    if (strategy === "eco" || strategy === "balanced") {
      eligibleByStrategy[strategy].push(index + 1)
    }
  })

  const eligibleTeams = shuffleWithRng([...eligibleByStrategy.eco, ...eligibleByStrategy.balanced], random)
  const roleOrder = shuffleWithRng(SCENARIO_ROLE_KEYS, random)

  const roles = new Map<string, ScenarioRole>()
  eligibleTeams.forEach((teamNumber, index) => {
    const team = sortedTeams[teamNumber - 1]
    if (team) roles.set(team.id, roleOrder[index % roleOrder.length])
  })
  return roles
}

/**
 * Role of every team in a session. Uses stored roles when a universe has them,
 * otherwise the seeded draw for that universe (sessions played before roles were stored).
 */
export function resolveSessionRoleMap(
  sessionTeams: TeamData[],
  gameMode: string,
  sessionName: string | null | undefined
): Map<string, ScenarioRole> {
  const roles = new Map<string, ScenarioRole>()
  const teamsByScope = new Map<string, TeamData[]>()
  sessionTeams.forEach((team) => {
    const scope = getRoleScopeKey(team, gameMode)
    if (!scope) return
    const group = teamsByScope.get(scope) || []
    group.push(team)
    teamsByScope.set(scope, group)
  })

  teamsByScope.forEach((scopeTeams, scope) => {
    const hasStoredRoles = scopeTeams.some((team) => hasStoredScenarioRoleMarker(team))
    if (hasStoredRoles) {
      scopeTeams.forEach((team) => {
        const role = getStoredScenarioRole(team)
        if (role) roles.set(team.id, role)
      })
      return
    }
    drawUniverseRoles(gameMode, sessionName, scope, scopeTeams).forEach((role, teamId) => roles.set(teamId, role))
  })
  return roles
}

/**
 * Team numbers (1-based position by registration time within `scopedTeams`) per role.
 * `scopedTeams` is either one universe or the whole session.
 */
export function roleMapToAssignments(
  scopedTeams: TeamData[],
  roleMap: Map<string, ScenarioRole>
): ScenarioRoleAssignments {
  const assignments: ScenarioRoleAssignments = {
    control: [],
    coercive: [],
    mimetic: [],
    publicGoods: [],
    rewardPooling: [],
  }
  sortByCreatedAt(scopedTeams).forEach((team, index) => {
    const role = roleMap.get(team.id)
    if (role) assignments[role].push(index + 1)
  })
  return assignments
}

export type Round3RoleDrawResult = {
  drawn: number
  alreadyStored: number
  failed: number
  byRole: Record<ScenarioRole, number>
}

/**
 * Draw and store Round-3 roles for every universe that has none stored yet.
 * Safe to call repeatedly: a team that already has a stored role keeps it.
 */
export async function ensureRound3RolesStored(
  sessionTeams: TeamData[],
  gameMode: string,
  sessionName: string,
  activeTeamIds: Set<string>
): Promise<Round3RoleDrawResult> {
  const result: Round3RoleDrawResult = {
    drawn: 0,
    alreadyStored: 0,
    failed: 0,
    byRole: { control: 0, coercive: 0, mimetic: 0, publicGoods: 0, rewardPooling: 0 },
  }

  const teamsByScope = new Map<string, TeamData[]>()
  sessionTeams.forEach((team) => {
    const scope = getRoleScopeKey(team, gameMode)
    if (!scope) return
    const group = teamsByScope.get(scope) || []
    group.push(team)
    teamsByScope.set(scope, group)
  })

  const writes: Array<() => Promise<void>> = []
  teamsByScope.forEach((scopeTeams, scope) => {
    const drawnRoles = drawUniverseRoles(gameMode, sessionName, scope, scopeTeams, activeTeamIds)
    scopeTeams.forEach((team) => {
      if (hasStoredScenarioRoleMarker(team)) {
        result.alreadyStored += 1
        return
      }
      const declared = getTeamStrategyProfile(team)
      const strategy = declared || teamDominanceFromPoints(team)
      const role = drawnRoles.get(team.id) || null
      const storedValue = role
        ? role
        : !activeTeamIds.has(team.id)
          ? R3_ROLE_INACTIVE
          : R3_ROLE_NOT_ELIGIBLE
      const basis = `${strategy}:${declared ? "declared" : "points"}`

      writes.push(async () => {
        const write = await mutateTeam(team.id, (current) => {
          if (hasStoredScenarioRoleMarker(current)) return null
          const withRole = setNoteMarker(current.session_notes, R3_ROLE_NOTE_KEY, storedValue)
          return { session_notes: setNoteMarker(withRole, R3_BASIS_NOTE_KEY, basis) }
        })
        if (write.ok) {
          result.drawn += 1
          if (role) result.byRole[role] += 1
        } else if (write.reason === "aborted") {
          result.alreadyStored += 1
        } else {
          result.failed += 1
        }
      })
    })
  })

  const batchSize = 6
  for (let index = 0; index < writes.length; index += batchSize) {
    await Promise.all(writes.slice(index, index + batchSize).map((run) => run()))
  }
  return result
}
