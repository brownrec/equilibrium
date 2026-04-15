import type { Investment, Order } from "./game-utils"

export type GameDifficulty = "educative" | "challenging"

export const ECO_GIFT_MIN_CREDITS = 40

type BalanceProfile = {
  startingCredits: number
  roundIncomeByStage: { stage1: number; stage2: number; stage3: number }
  loanCredits: number
  loanRepayment: number
  loanPenaltyType: "eco_points" | "env_points"
  loanPenaltyPoints: number
  investmentCostMultiplier: number
  investmentPointsMultiplier: number
  orderMinBidMultiplier: number
  orderRevenueMultiplier: number
  orderRequirementMultiplier: number
  orderPayoutBidMultiplier: number
  collectiveTargetMultiplier: number
  collectiveBonusMultiplier: number
  rewardCreditsMultiplier: number
  greenwashingPenaltyMultiplier: number
  badgeTargetMultiplier: number
}

const BALANCE_BY_DIFFICULTY: Record<GameDifficulty, BalanceProfile> = {
  educative: {
    startingCredits: 50,
    roundIncomeByStage: { stage1: 24, stage2: 20, stage3: 16 },
    loanCredits: 40,
    loanRepayment: 50,
    loanPenaltyType: "eco_points",
    loanPenaltyPoints: 4,
    investmentCostMultiplier: 1.08,
    investmentPointsMultiplier: 1.0,
    orderMinBidMultiplier: 0.96,
    orderRevenueMultiplier: 0.95,
    orderRequirementMultiplier: 0.95,
    orderPayoutBidMultiplier: 0.55,
    collectiveTargetMultiplier: 1.0,
    collectiveBonusMultiplier: 1.0,
    rewardCreditsMultiplier: 1.0,
    greenwashingPenaltyMultiplier: 1.0,
    badgeTargetMultiplier: 1.0,
  },
  challenging: {
    startingCredits: 38,
    roundIncomeByStage: { stage1: 16, stage2: 14, stage3: 10 },
    loanCredits: 30,
    loanRepayment: 45,
    loanPenaltyType: "env_points",
    loanPenaltyPoints: 10,
    investmentCostMultiplier: 1.02,
    investmentPointsMultiplier: 0.9,
    orderMinBidMultiplier: 1.08,
    orderRevenueMultiplier: 0.9,
    orderRequirementMultiplier: 1.08,
    orderPayoutBidMultiplier: 0.44,
    collectiveTargetMultiplier: 1.15,
    collectiveBonusMultiplier: 0.85,
    rewardCreditsMultiplier: 0.85,
    greenwashingPenaltyMultiplier: 1.2,
    badgeTargetMultiplier: 1.08,
  },
}

const roundToInt = (value: number, min = 0): number => Math.max(min, Math.round(value))

const scaleRequirementValue = (value: string | number | undefined, multiplier: number): string | number | undefined => {
  if (value === undefined) return undefined
  if (typeof value === "number") return roundToInt(value * multiplier)
  const trimmed = value.trim()
  if (!trimmed) return value
  if (trimmed.toUpperCase() === "MAX") return value
  const parsed = Number(trimmed)
  if (Number.isNaN(parsed)) return value
  return String(roundToInt(parsed * multiplier))
}

export const getBalanceProfile = (difficulty: GameDifficulty): BalanceProfile => BALANCE_BY_DIFFICULTY[difficulty]

export const getStageForRound = (round: number): 1 | 2 | 3 => {
  if (round >= 9) return 3
  if (round >= 5) return 2
  return 1
}

export const getStartingCreditsForDifficulty = (difficulty: GameDifficulty): number =>
  getBalanceProfile(difficulty).startingCredits

export const getRoundIncomeForDifficulty = (nextRound: number, difficulty: GameDifficulty): number => {
  const stage = getStageForRound(nextRound)
  const profile = getBalanceProfile(difficulty).roundIncomeByStage
  if (stage === 1) return profile.stage1
  if (stage === 2) return profile.stage2
  return profile.stage3
}

export const getLoanTermsForDifficulty = (difficulty: GameDifficulty): {
  creditTopUp: number
  repayment: number
  penaltyType: "eco_points" | "env_points"
  penaltyPoints: number
} => {
  const profile = getBalanceProfile(difficulty)
  return {
    creditTopUp: profile.loanCredits,
    repayment: profile.loanRepayment,
    penaltyType: profile.loanPenaltyType,
    penaltyPoints: profile.loanPenaltyPoints,
  }
}

export const scaleInvestmentByDifficulty = (
  investment: Investment,
  difficulty: GameDifficulty
): Investment => {
  const profile = getBalanceProfile(difficulty)
  return {
    ...investment,
    cost: roundToInt(investment.cost * profile.investmentCostMultiplier, 1),
    eco_points: roundToInt(investment.eco_points * profile.investmentPointsMultiplier),
    env_points: Math.round(investment.env_points * profile.investmentPointsMultiplier),
    soc_points: Math.round(investment.soc_points * profile.investmentPointsMultiplier),
  }
}

export const scaleOrderByDifficulty = (order: Order, difficulty: GameDifficulty): Order => {
  const profile = getBalanceProfile(difficulty)
  const requirementMultiplier = profile.orderRequirementMultiplier
  return {
    ...order,
    revenue: roundToInt(order.revenue * profile.orderRevenueMultiplier, 1),
    min_bid: Math.max(1, Math.ceil(order.min_bid * profile.orderMinBidMultiplier)),
    requirement_value: scaleRequirementValue(order.requirement_value, requirementMultiplier) as string | number,
    min_eco_points:
      typeof order.min_eco_points === "number" ? roundToInt(order.min_eco_points * requirementMultiplier) : undefined,
    min_env_points:
      typeof order.min_env_points === "number" ? roundToInt(order.min_env_points * requirementMultiplier) : undefined,
    min_soc_points:
      typeof order.min_soc_points === "number" ? roundToInt(order.min_soc_points * requirementMultiplier) : undefined,
  }
}

export const getOrderPayoutCredits = (
  order: Pick<Order, "revenue" | "min_bid">,
  bidAmount: number,
  difficulty: GameDifficulty
): number => {
  const profile = getBalanceProfile(difficulty)
  const bidBasedPayout = bidAmount * profile.orderPayoutBidMultiplier
  return Math.max(1, Math.min(order.revenue, roundToInt(bidBasedPayout)))
}

export const scaleCollectiveTarget = (baseTarget: number, difficulty: GameDifficulty): number =>
  roundToInt(baseTarget * getBalanceProfile(difficulty).collectiveTargetMultiplier, 1)

export const scaleCollectiveBonusPoints = (baseBonus: number, difficulty: GameDifficulty): number =>
  roundToInt(baseBonus * getBalanceProfile(difficulty).collectiveBonusMultiplier)

export const scaleRewardCredits = (baseCredits: number, difficulty: GameDifficulty): number =>
  roundToInt(baseCredits * getBalanceProfile(difficulty).rewardCreditsMultiplier)

export const scaleGreenwashingPenalty = (basePenalty: number, difficulty: GameDifficulty): number =>
  Math.round(basePenalty * getBalanceProfile(difficulty).greenwashingPenaltyMultiplier)

export const scaleBadgeTargetScore = (baseTarget: number, difficulty: GameDifficulty): number =>
  roundToInt(baseTarget * getBalanceProfile(difficulty).badgeTargetMultiplier)

