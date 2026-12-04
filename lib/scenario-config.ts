// Parameters of the two group scenarios (2a Workplace Safety Fund, 2b Carbon Bonus Pool).
//
// Round-3 roles are drawn per universe, which leaves only 1-2 teams per role in a
// universe. A threshold of "6 teams" or a "top 3" ranking is meaningless at that
// size, so both scenarios are played across the whole session: all teams that
// received the scenario compete / contribute together, whatever their universe.
// The numbers shown to the teams are derived from the real group size.

export type GroupScenarioParams = {
  /** Workplace Safety Fund: teams that received the scenario, and how many must invest. */
  publicGoods: { teams: number; target: number }
  /** Carbon Bonus Pool: teams that received the scenario, and how many ranks are paid. */
  rewardPooling: { teams: number; paidRanks: number }
}

/** At least half of the invited teams must invest (minimum 2, or 1 if only one team). */
export function getSafetyFundTarget(groupSize: number, scenarioTarget: number): number {
  const size = Math.max(0, Math.floor(groupSize))
  if (size <= 1) return Math.max(1, size)
  return Math.min(Math.max(1, Math.floor(scenarioTarget)), Math.max(2, Math.ceil(size / 2)))
}

/** At most half of the competing teams are rewarded (never more ranks than the scenario defines). */
export function getRewardPoolPaidRanks(groupSize: number, scenarioRanks: number): number {
  const size = Math.max(0, Math.floor(groupSize))
  if (size <= 0) return 0
  return Math.min(Math.max(1, Math.floor(scenarioRanks)), Math.max(1, Math.floor(size / 2)))
}

export function buildGroupScenarioParams(
  publicGoodsTeams: number,
  rewardPoolingTeams: number,
  scenarios: any[]
): GroupScenarioParams {
  const safetyScenario = scenarios.find((scenario) => scenario?.effects?.type === "workplaceSafetyFund")
  const rewardScenario = scenarios.find((scenario) => scenario?.effects?.type === "rewardPool")
  const scenarioTarget = Number(safetyScenario?.effects?.targetTeams || 6)
  const scenarioRanks = Array.isArray(rewardScenario?.effects?.rewards) ? rewardScenario.effects.rewards.length : 3
  return {
    publicGoods: {
      teams: publicGoodsTeams,
      target: getSafetyFundTarget(publicGoodsTeams, scenarioTarget),
    },
    rewardPooling: {
      teams: rewardPoolingTeams,
      paidRanks: getRewardPoolPaidRanks(rewardPoolingTeams, scenarioRanks),
    },
  }
}

export function parseGroupScenarioParams(raw: unknown): GroupScenarioParams | null {
  if (!raw || typeof raw !== "object") return null
  const value = raw as any
  const publicGoodsTeams = Number(value?.publicGoods?.teams)
  const publicGoodsTarget = Number(value?.publicGoods?.target)
  const rewardTeams = Number(value?.rewardPooling?.teams)
  const rewardRanks = Number(value?.rewardPooling?.paidRanks)
  if (![publicGoodsTeams, publicGoodsTarget, rewardTeams, rewardRanks].every((n) => Number.isFinite(n))) return null
  return {
    publicGoods: { teams: publicGoodsTeams, target: publicGoodsTarget },
    rewardPooling: { teams: rewardTeams, paidRanks: rewardRanks },
  }
}

const ordinal = (rank: number): string => (rank === 1 ? "1st" : rank === 2 ? "2nd" : rank === 3 ? "3rd" : `${rank}th`)

/**
 * Briefing text shown to a team, with the group numbers filled in so the text
 * always matches what the game will actually check.
 */
export function getScenarioBriefingText(scenario: any, params: GroupScenarioParams | null): string {
  const briefing = String(scenario?.briefing || "")
  if (!params) return briefing

  if (scenario?.effects?.type === "workplaceSafetyFund") {
    const { teams, target } = params.publicGoods
    const bonusPoints = Number(scenario.effects.bonusPoints || 6)
    const checkRound = Number(scenario.effects.checkRound || 4)
    const investment = String(scenario.effects.targetInvestment || "A1")
    const teamWord = (count: number) => (count === 1 ? "team" : "teams")
    return (
      `A coalition of brands is launching an initiative to fund workplace safety programs for the businesses. ` +
      `While voluntary, we believe collective action is key to long-term progress and will enhance reputational value for all involved. ` +
      `${teams} ${teamWord(teams)} across this session ${teams === 1 ? "has" : "have"} been invited to this special "Workplace Safety Insurance Fund" project, ` +
      `and all invited teams are expected to contribute voluntarily. ` +
      `If a total of ${target} invited ${teamWord(target)} invest in ${investment} by the end of round ${checkRound}, ` +
      `every invited team will get a bonus of +${bonusPoints} Social Score. ` +
      `If this target of ${target} ${teamWord(target)} is not met, there will not be any additional bonus on any teams.`
    )
  }

  if (scenario?.effects?.type === "rewardPool") {
    const { teams, paidRanks } = params.rewardPooling
    const rewards: Array<{ rank: number; credits: number }> = Array.isArray(scenario.effects.rewards)
      ? scenario.effects.rewards.slice(0, Math.max(1, paidRanks))
      : []
    const rewardRound = Number(scenario.effects.rewardRound || 4)
    const rewardList = rewards.map((reward) => `${ordinal(reward.rank)} ${reward.credits} Cr`).join(", ")
    const topText = rewards.length === 1 ? "The top Env team" : `The top ${rewards.length} Env teams`
    return (
      `A Carbon Bonus Pool is available for teams that improve their Environmental Score. ` +
      `${teams} ${teams === 1 ? "team" : "teams"} across this session ${teams === 1 ? "is" : "are"} competing for this pool. ` +
      `Rewards will be paid at the end of Round ${rewardRound}. ` +
      `${topText} among them will receive ${rewards.length === 1 ? "a reward" : "rewards"} (${rewardList}). ` +
      `To compete for this pool, focus on improving your Env points.`
    )
  }

  return briefing
}
