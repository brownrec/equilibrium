export type SustainabilityCategory = "eco" | "env" | "soc" | "balanced"

type Points = {
  eco: number
  env: number
  soc: number
}

const toNumber = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function getInvestmentCategory(investment: {
  eco_points?: unknown
  env_points?: unknown
  soc_points?: unknown
}): SustainabilityCategory {
  const points: Points = {
    eco: toNumber(investment.eco_points),
    env: toNumber(investment.env_points),
    soc: toNumber(investment.soc_points),
  }

  const values = [points.eco, points.env, points.soc]
  const max = Math.max(...values)
  const min = Math.min(...values)
  const allPositive = values.every((value) => value > 0)
  if (allPositive && max - min <= 2) {
    return "balanced"
  }

  const topCategories = (Object.entries(points) as Array<[SustainabilityCategory, number]>)
    .filter(([, value]) => value === max)
    .map(([category]) => category)

  if (topCategories.length !== 1) {
    return "balanced"
  }

  return topCategories[0]
}

export function getOrderCategory(order: {
  min_eco_points?: unknown
  min_env_points?: unknown
  min_soc_points?: unknown
}): SustainabilityCategory {
  const points: Points = {
    eco: toNumber(order.min_eco_points),
    env: toNumber(order.min_env_points),
    soc: toNumber(order.min_soc_points),
  }

  const values = [points.eco, points.env, points.soc]
  const max = Math.max(...values)
  const min = Math.min(...values)
  const allPositive = values.every((value) => value > 0)
  if (allPositive && max - min <= 3) {
    return "balanced"
  }

  const topCategories = (Object.entries(points) as Array<[SustainabilityCategory, number]>)
    .filter(([, value]) => value === max)
    .map(([category]) => category)

  if (topCategories.length !== 1) {
    return "balanced"
  }

  return topCategories[0]
}

export function createEmptyCategoryCounts(): Record<SustainabilityCategory, number> {
  return {
    eco: 0,
    env: 0,
    soc: 0,
    balanced: 0,
  }
}
