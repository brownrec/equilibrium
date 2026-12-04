// Utility functions for game mode differences

export type GameMode = "executive" | "educative" | "champions-league" | "executive-series"

// Short games: executive, executive-series
// Long games: educative, champions-league
const SHORT_GAMES: GameMode[] = ["executive", "executive-series"]
const LONG_GAMES: GameMode[] = ["educative", "champions-league"]

// Small cohort games: executive, educative (single universe, 10 teams)
// Large cohort games: champions-league, executive-series (multiple universes, 10 teams each)
const SMALL_COHORT_GAMES: GameMode[] = ["executive", "educative"]
const LARGE_COHORT_GAMES: GameMode[] = ["champions-league", "executive-series"]

export function isLongGame(gameMode: string): boolean {
  return LONG_GAMES.includes(gameMode as GameMode)
}

export function isShortGame(gameMode: string): boolean {
  return SHORT_GAMES.includes(gameMode as GameMode)
}

export function getGameLength(gameMode: string): number {
  return isLongGame(gameMode) ? 11 : 8
}

export function isLargeCohortGame(gameMode: string): boolean {
  return LARGE_COHORT_GAMES.includes(gameMode as GameMode)
}

export function isSmallCohortGame(gameMode: string): boolean {
  return SMALL_COHORT_GAMES.includes(gameMode as GameMode)
}

// Convert universe number to letter (1 -> "A", 2 -> "B", etc.)
export function universeNumberToLetter(universeNumber: number): string {
  return String.fromCharCode(64 + universeNumber) // 65 is 'A', so 64 + 1 = 'A'
}

// Convert universe letter to number ("A" -> 1, "B" -> 2, etc.)
export function universeLetterToNumber(universeLetter: string): number {
  return universeLetter.charCodeAt(0) - 64 // 'A' is 65, so 65 - 64 = 1
}

// Get universe letter for display (handles both number and letter formats)
export function getUniverseDisplay(universe: number | string | null | undefined): string {
  if (!universe) return "Unassigned"
  if (typeof universe === "string") {
    return `Universe ${universe}`
  }
  return `Universe ${universeNumberToLetter(universe)}`
}

// Filter investments based on tier and round
export function shouldShowInvestment(
  investment: { tier: number },
  currentRound: number,
  gameMode: string
): boolean {
  const isLong = isLongGame(gameMode)
  
  // Tier 1: Always shown from round 1 to end
  if (investment.tier === 1) {
    return true
  }
  
  // Tier 2: Shown from round 4 to end (both short and long games)
  if (investment.tier === 2) {
    return currentRound >= 4
  }
  
  // Tier 3: Only in long games, from round 8 to end
  if (investment.tier === 3) {
    return isLong && currentRound >= 8
  }
  
  return false
}

// Filter premium orders based on round and game mode
export function shouldShowPremiumOrder(
  orderId: string,
  currentRound: number,
  gameMode: string
): boolean {
  const isLong = isLongGame(gameMode)
  
  // P1: Rounds 1-4 (both short and long)
  if (orderId === "P1") {
    return currentRound >= 1 && currentRound <= 4
  }
  
  // P2: Rounds 7-8 (both short and long)
  if (orderId === "P2") {
    return currentRound >= 7 && currentRound <= 8
  }
  
  // P3: Only in long games, rounds 9-11
  if (orderId === "P3") {
    return isLong && currentRound >= 9 && currentRound <= 11
  }
  
  return false
}

// Get scenario round based on game mode
export function getScenarioRound(
  scenario: any,
  gameMode: string
): number {
  const isLong = isLongGame(gameMode)
  
  // Scenarios 2a and 2b have different rounds in long games
  if (scenario.id === "2a" || scenario.id === "2b") {
    return isLong ? (scenario.roundLong || scenario.round) : scenario.round
  }
  
  // Scenario 3 has different round in long games
  if (scenario.id === "3") {
    return isLong ? (scenario.roundLong || scenario.round) : scenario.round
  }
  
  // Other scenarios use the same round
  return scenario.round
}

// Get affected rounds for a scenario based on game mode
export function getScenarioAffectedRounds(
  scenario: any,
  gameMode: string
): number[] {
  const isLong = isLongGame(gameMode)
  
  // Scenarios 2a and 2b have different affected rounds in long games
  if (scenario.id === "2a" || scenario.id === "2b") {
    return isLong ? (scenario.affectedRoundsLong || scenario.affectedRounds) : scenario.affectedRounds
  }
  
  // Scenario 3 has different affected rounds in long games
  if (scenario.id === "3") {
    return isLong ? (scenario.affectedRoundsLong || scenario.affectedRounds) : scenario.affectedRounds
  }
  
  // Other scenarios use the same affected rounds
  return scenario.affectedRounds || []
}

// Get team distribution for a scenario based on game mode
export function getScenarioTeamDistribution(
  scenario: any,
  gameMode: string
): number[] | "all" {
  const isLong = isLongGame(gameMode)
  const distribution = scenario.teamDistribution || {}
  
  if (distribution === "all" || distribution.short === "all" || distribution.long === "all") {
    return "all"
  }
  
  return isLong ? (distribution.long || distribution.short || []) : (distribution.short || [])
}

// Get reward round for scenario 2b based on game mode
export function getRewardRound(scenario: any, gameMode: string): number {
  if (scenario.id === "2b") {
    const isLong = isLongGame(gameMode)
    if (isLong) return scenario.rewardRoundLong || scenario.effects.rewardRound
    // Short games: the briefing promises payment "at the end of Round 4"
    // (effects.rewardRound). Previously this returned the scenario's start round,
    // so the pool was paid one round early, at the end of Round 3.
    const configuredRewardRound = Number(scenario.effects?.rewardRound)
    return Number.isFinite(configuredRewardRound) && configuredRewardRound > 0
      ? configuredRewardRound
      : getScenarioRound(scenario, gameMode)
  }
  return scenario.effects?.rewardRound || 5
}

export function getOrderScaleForTeamCount(teamCount: number): {
  allowedOrderTypes: Array<"A" | "B" | "C" | "D">
  includePremiumOrders: boolean
} {
  if (teamCount <= 4) {
    return {
      allowedOrderTypes: ["A", "B"],
      includePremiumOrders: false,
    }
  }

  if (teamCount <= 6) {
    return {
      allowedOrderTypes: ["A", "B", "C"],
      includePremiumOrders: false,
    }
  }

  return {
    allowedOrderTypes: ["A", "B", "C", "D"],
    includePremiumOrders: true,
  }
}

export function getCollectiveActionTargetCredits(teamCount: number): number {
  const normalizedTeamCount = Math.max(1, Math.floor(teamCount))
  return Math.round(normalizedTeamCount * 4.5)
}

export function getScenarioCollectiveActionTargetCredits(
  scenarioTargetCredits: number | undefined,
  teamCount: number
): number {
  const normalizedTeamCount = Math.max(1, Math.floor(teamCount))
  if (typeof scenarioTargetCredits === "number" && Number.isFinite(scenarioTargetCredits) && scenarioTargetCredits > 0) {
    // Scenario copy is authored for a 10-team baseline; scale proportionally for other cohort sizes.
    return Math.round((scenarioTargetCredits * normalizedTeamCount) / 10)
  }
  return getCollectiveActionTargetCredits(normalizedTeamCount)
}

export function getRewardPoolConfigForTeamCount(teamCount: number): {
  poolCredits: number
  rewards: Array<{ rank: number; credits: number }>
} {
  if (teamCount <= 4) {
    return {
      poolCredits: 25,
      rewards: [{ rank: 1, credits: 25 }],
    }
  }

  if (teamCount <= 6) {
    return {
      poolCredits: 40,
      rewards: [
        { rank: 1, credits: 25 },
        { rank: 2, credits: 15 },
      ],
    }
  }

  return {
    poolCredits: 60,
    rewards: [
      { rank: 1, credits: 25 },
      { rank: 2, credits: 20 },
      { rank: 3, credits: 15 },
    ],
  }
}

