"use client"

import { Suspense, useState, useEffect, useMemo, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Image from "next/image"
import { Trophy, RefreshCw, Eye, EyeOff, Play, Clock, CheckCircle, Settings, BarChart3, X, XCircle, AlertCircle, Gamepad2, ArrowLeft, Menu, Mail } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams, getGameState, updateGameState, getAllBidsForRound, getAllWonOrders, getGreenwashingScenarioAssignments, applyGreenwashingPenalty, checkBadgePathResults, getAllTeamsReadyStatus, resetSessionTeamsForRoundStart, getSurveyPreferences, getSurveySessionRegistration, markSurveySessionEnded, sortTeamsByEco, loadTeamData, getTeamStrategyProfile } from "@/lib/team-operations"
import { TeamData } from "@/lib/team-operations"
import { Order, getRequirementDisplay, calculateOrderWinner, Bid } from "@/lib/game-utils"
import ordersData from "@/data/orders.json"
import scenariosData from "@/data/scenarios.json"
import {
  getGameLength,
  shouldShowPremiumOrder,
  getScenarioRound,
  getScenarioAffectedRounds,
  getRewardRound,
  isLargeCohortGame,
  getUniverseDisplay,
  getOrderScaleForTeamCount,
  getRewardPoolConfigForTeamCount,
  isLongGame,
} from "@/lib/game-mode-utils"
import {
  getOrderPayoutCredits,
  getRoundIncomeForDifficulty,
  scaleBadgeTargetScore,
  scaleGreenwashingPenalty,
  scaleOrderByDifficulty,
  scaleRewardCredits,
} from "@/lib/balance-config"
import { getUniversesForGameMode } from "@/lib/team-operations"
import { recordWonOrder, updateTeamStats, getTeamWonOrders, processRewardPool, getPurchasedInvestments } from "@/lib/team-operations"
import { recordRoundStats, getBalancedScenarioRoleAssignments, normalizeStrategyProfile, STRATEGY_COLORS } from "@/lib/debrief-operations"
import MainLeaderboard from "@/components/debrief/MainLeaderboard"
import { supabase } from "@/lib/supabase"

function AdminPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const scopedSessionFromUrl = (searchParams.get("session") || "").trim() || null
  const [teams, setTeams] = useState<TeamData[]>([])
  const [currentRound, setCurrentRound] = useState(1)
  const [showLeaderboard, setShowLeaderboard] = useState(false)
  const [loading, setLoading] = useState(true)
  const [roundStarted, setRoundStarted] = useState(false)
  const [roundEnded, setRoundEnded] = useState(false)
  const [calculatingWinners, setCalculatingWinners] = useState(false)
  const [winnersData, setWinnersData] = useState<Array<{
    orderId: string
    orderName: string
    winnerTeam: string
    bidAmount: number
    universe?: string | null
  }>>([])
  const [allTeamsReady, setAllTeamsReady] = useState(false)
  const [showAllReadyNotification, setShowAllReadyNotification] = useState(false)
  const [lastMinuteCountdown, setLastMinuteCountdown] = useState<number | null>(null)
  const [allWonOrders, setAllWonOrders] = useState<Set<string>>(new Set()) // Track all won orders across all teams (for premium orders)
  const [showGreenwashingPopup, setShowGreenwashingPopup] = useState(false)
  const [greenwashingPenalizedTeams, setGreenwashingPenalizedTeams] = useState<Array<{ team_id: string; team_name: string }>>([])
  const [greenwashingThreatenedTeams, setGreenwashingThreatenedTeams] = useState<Array<{ team_id: string; team_name: string }>>([])
  const [greenwashingIncentivizedTeams, setGreenwashingIncentivizedTeams] = useState<Array<{ team_id: string; team_name: string }>>([])
  const [greenwashingPenaltyPoints, setGreenwashingPenaltyPoints] = useState(-10)
  const [greenwashingThreatTarget, setGreenwashingThreatTarget] = useState(55)
  const [greenwashingThreatFineCredits, setGreenwashingThreatFineCredits] = useState(15)
  const [greenwashingIncentiveTarget, setGreenwashingIncentiveTarget] = useState(65)
  const [greenwashingIncentiveBonusCredits, setGreenwashingIncentiveBonusCredits] = useState(30)
  const [pendingNextRound, setPendingNextRound] = useState<number | null>(null) // Store next round number when showing popup
  const [showRoundNewsFlash, setShowRoundNewsFlash] = useState(false)
  const [pendingRoundNewsFlash, setPendingRoundNewsFlash] = useState<number | null>(null)
  const [roundNewsFlashConfig, setRoundNewsFlashConfig] = useState<{ title: string; message: string; iconType: "warning" | "flash" } | null>(null)
  const [sessionName, setSessionName] = useState<string | null>(null)
  const [teamsReadyStatus, setTeamsReadyStatus] = useState<Array<{ team_id: string; team_name: string; is_ready: boolean; universe?: string | null; strategy_profile?: string | null }>>([])
  const [winnersCalculatedForRound, setWinnersCalculatedForRound] = useState<number | null>(null)
  const [bidderCountsByOrder, setBidderCountsByOrder] = useState<Record<string, number>>({})
  const [hasRoundOneStarted, setHasRoundOneStarted] = useState(false)
  const [showConfirmModal, setShowConfirmModal] = useState(false)
  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    title: string
    message: string
    onConfirm: () => void
    middleActionLabel?: string
    onMiddleAction?: () => void
  } | null>(null)
  const [showAlertModal, setShowAlertModal] = useState(false)
  const [alertModalConfig, setAlertModalConfig] = useState<{ title: string; message: string } | null>(null)
  const [sideMenuOpen, setSideMenuOpen] = useState(false)
  const [adminDifficulty, setAdminDifficulty] = useState<"educative" | "challenging">("educative")
  const [surveyOptIn, setSurveyOptIn] = useState(false)
  const [surveyEmail, setSurveyEmail] = useState("")
  const endingRoundRef = useRef(false)
  const lastMinutePersistedAtRef = useRef(0)

  // Get current round orders (including premium orders P1, P2, and P3 for long games, but exclude if already won)
  // Note: Admin page manages all game modes, so we need to get game mode from teams or make it configurable
  // For now, we'll use a default or get it from the first team's game_mode
  const [adminGameMode, setAdminGameMode] = useState<string>("executive")
  const [selectedUniverse, setSelectedUniverse] = useState<string | "all">("all") // "all" for viewing all universes, or a specific letter (A, B, C, etc.)
  const [availableUniverses, setAvailableUniverses] = useState<string[]>([])
  const balancedOrders = useMemo(
    () => (ordersData as Order[]).map((order) => scaleOrderByDifficulty(order, adminDifficulty)),
    [adminDifficulty]
  )
  
  const currentRoundOrders = useMemo(() => {
    const scaledTeamCount = (() => {
      if (isLargeCohortGame(adminGameMode)) {
        if (selectedUniverse !== "all") {
          return Math.max(1, teams.filter((team) => team.universe === selectedUniverse).length)
        }
        // All-universe admin view is supervisory; keep default 10-team deck.
        return 10
      }
      return Math.max(1, teams.length)
    })()

    const orderScale = getOrderScaleForTeamCount(scaledTeamCount)

    return balancedOrders
      .filter((order) => {
        // Regular orders: show if they match the current round
        if (!order.id.startsWith("P")) {
          if (order.round !== currentRound) return false
          const orderType = order.id.slice(-1) as "A" | "B" | "C" | "D"
          return orderScale.allowedOrderTypes.includes(orderType)
        }
        // Premium orders: use game mode utility to determine visibility
        // But only show if they haven't been won yet
        if (orderScale.includePremiumOrders && shouldShowPremiumOrder(order.id, currentRound, adminGameMode)) {
          if (!roundEnded) {
            return !allWonOrders.has(order.id)
          }
          // Keep premium visible only on the round-end page where it was won.
          return winnersData.some((winner) => winner.orderId === order.id)
        }
        return false
      })
      .sort((a, b) => Number(a.id.startsWith("P")) - Number(b.id.startsWith("P")))
      .slice(0, 5)
  }, [currentRound, allWonOrders, adminGameMode, teams, selectedUniverse, balancedOrders, roundEnded, winnersData])

  const compactLayout = !isLargeCohortGame(adminGameMode)

  const getStrategyNameColor = (strategyProfile: unknown): string => {
    const strategy = normalizeStrategyProfile(strategyProfile)
    if (strategy === "eco") return STRATEGY_COLORS.eco
    if (strategy === "sust") return STRATEGY_COLORS.sust
    if (strategy === "balanced") return STRATEGY_COLORS.balanced
    return "#64748b"
  }

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  const waitForRoundEndedState = async (
    activeSession: string | undefined,
    expectedRound: number
  ): Promise<boolean> => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const state = await getGameState(activeSession)
      if (state && state.round_ended && Number(state.current_round) === Number(expectedRound)) {
        return true
      }
      await wait(200 + attempt * 150)
    }
    return false
  }

  const applyTeamCreditDelta = async (
    teamId: string,
    creditDelta: number,
    options?: { currentRound?: number }
  ): Promise<number | null> => {
    const latestTeam = await loadTeamData(teamId)
    if (!latestTeam) return null
    const updatedCredits = Number(latestTeam.credits || 0) + Number(creditDelta || 0)
    const payload: { credits: number; current_round?: number } = { credits: updatedCredits }
    if (typeof options?.currentRound === "number") {
      payload.current_round = options.currentRound
    }
    await updateTeamStats(teamId, payload)
    return updatedCredits
  }
  const headerPadding = compactLayout ? "0.75rem 1.5rem" : "1rem 2rem"
  const mainPadding = compactLayout ? "1rem 1.25rem" : "2rem"
  const orderCardHeight = compactLayout ? (roundEnded ? "352px" : "320px") : (roundEnded ? "410px" : "380px")
  const orderSectionGap = compactLayout ? "1rem" : "1.5rem"
  const orderCardsGap = compactLayout ? "0.6rem" : "0.75rem"
  const teamStatusMarginTop = compactLayout ? "1rem" : "1.5rem"
  const footerPadding = compactLayout ? "0.65rem 1.5rem" : "1rem 2rem"
  const isRoundOneStartAction = currentRound === 1 && !roundStarted && !roundEnded
  const isPracticeRoundEnded = currentRound === 1 && roundEnded && !hasRoundOneStarted
  const adminRoundLabel = isPracticeRoundEnded
    ? "Practice round ended"
    : isRoundOneStartAction
      ? "Practice round"
      : `Round ${currentRound} of ${getGameLength(adminGameMode)}`

  const getRoundNewsFlashConfig = (nextRound: number) => {
    if (nextRound === 3) {
      return {
        title: "News Flash",
        message: isLongGame(adminGameMode) ? "An update from the customer!" : "Market and Customer updates!",
        iconType: "warning" as const
      }
    }
    if (nextRound === 6) {
      return {
        title: "News Flash",
        message: "Media prepares to expose info on greenwashing teams in the upcoming rounds!",
        iconType: "flash" as const
      }
    }
    if (isLongGame(adminGameMode) && nextRound === 9) {
      return {
        title: "News Flash",
        message: "An update from the customer!",
        iconType: "warning" as const
      }
    }
    return null
  }

  const parseGamePhaseMeta = (rawPhase: string | null | undefined): { phase: string; meta: Record<string, any>; lastMinuteEndsAt: string | null; lastMinuteRemainingSeconds: number | null } => {
    const fallbackPhase = rawPhase && rawPhase.trim().length > 0 ? rawPhase : "lobby"
    if (!rawPhase || !rawPhase.trim().startsWith("{")) {
      return { phase: fallbackPhase, meta: { phase: fallbackPhase }, lastMinuteEndsAt: null, lastMinuteRemainingSeconds: null }
    }
    try {
      const parsed = JSON.parse(rawPhase)
      if (!parsed || typeof parsed !== "object") {
        return { phase: fallbackPhase, meta: { phase: fallbackPhase }, lastMinuteEndsAt: null, lastMinuteRemainingSeconds: null }
      }
      const phase = typeof parsed.phase === "string" && parsed.phase.trim().length > 0 ? parsed.phase : "lobby"
      const lastMinuteEndsAt =
        typeof parsed.lastMinuteEndsAt === "string" && parsed.lastMinuteEndsAt.trim().length > 0
          ? parsed.lastMinuteEndsAt
          : null
      const remainingRaw = Number(parsed.lastMinuteRemainingSeconds)
      const lastMinuteRemainingSeconds = Number.isFinite(remainingRaw) ? Math.max(0, Math.floor(remainingRaw)) : null
      return { phase, meta: { ...parsed, phase }, lastMinuteEndsAt, lastMinuteRemainingSeconds }
    } catch {
      return { phase: fallbackPhase, meta: { phase: fallbackPhase }, lastMinuteEndsAt: null, lastMinuteRemainingSeconds: null }
    }
  }

  const buildGamePhaseWithLastMinute = (
    rawPhase: string | null | undefined,
    lastMinuteEndsAt: string | null,
    lastMinuteRemainingSeconds: number | null
  ): string => {
    const parsed = parseGamePhaseMeta(rawPhase)
    const nextMeta = {
      ...parsed.meta,
      phase: parsed.phase,
      lastMinuteEndsAt,
      lastMinuteRemainingSeconds,
    }
    return JSON.stringify(nextMeta)
  }

  useEffect(() => {
    if (typeof window === "undefined") return
    const storedDifficulty = localStorage.getItem("gameDifficulty")
    setAdminDifficulty(storedDifficulty === "challenging" ? "challenging" : "educative")
  }, [])

  useEffect(() => {
    if (typeof window === "undefined") return
    const warningMessage = "Please use the back button in the side menu if you need to go to the lobby, otherwise it may disconnect your session!"
    window.history.pushState({ adminGuard: true }, "", window.location.href)

    const handlePopState = () => {
      const shouldLeave = window.confirm(warningMessage)
      if (shouldLeave) {
        window.removeEventListener("popstate", handlePopState)
        window.history.back()
        return
      }
      window.history.pushState({ adminGuard: true }, "", window.location.href)
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = warningMessage
      return warningMessage
    }

    window.addEventListener("popstate", handlePopState)
    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => {
      window.removeEventListener("popstate", handlePopState)
      window.removeEventListener("beforeunload", handleBeforeUnload)
    }
  }, [])

  // Load data (only on mount and manual refresh)
  const loadData = async () => {
    setLoading(true)
    try {
      const surveyPreferences = await getSurveyPreferences(scopedSessionFromUrl || undefined)
      const sessionSurveyRegistration = scopedSessionFromUrl
        ? await getSurveySessionRegistration(scopedSessionFromUrl)
        : { optedIn: false, email: "" }
      setSurveyOptIn(surveyPreferences.optedIn || sessionSurveyRegistration.optedIn)
      setSurveyEmail((surveyPreferences.email || sessionSurveyRegistration.email).trim())

      // Get current ACTIVE session name from game state (has name and hasn't ended)
      const gameState = await getGameState(scopedSessionFromUrl || undefined)
      const currentSessionName = scopedSessionFromUrl || ((gameState?.session_name && !gameState?.session_end_time) 
        ? gameState.session_name 
        : null)
      
      // Debug: Log session name for troubleshooting
      if (currentSessionName) {
        console.log("Filtering teams by active session:", currentSessionName)
      } else {
        console.log("No active session - showing empty team list")
      }
      
      const [teamsData, wonOrdersData] = await Promise.all([
        getAllTeams(undefined, undefined, currentSessionName), // Filter by current active session
        getAllWonOrders(currentSessionName),
      ])
      
      // Debug: Log how many teams were found
      console.log(`Found ${teamsData.length} teams for active session: ${currentSessionName || 'none'}`)

      // Track all won orders to filter out won premium orders
      const wonOrderIds = new Set(wonOrdersData.map(w => w.order_id))
      setAllWonOrders(wonOrderIds)

      // ECO-first ranking for game winner objective.
      const sortedTeams = sortTeamsByEco(teamsData)
      setTeams(sortedTeams)
      
      // Determine game mode from teams (use most common game mode, or default to executive)
      if (sortedTeams.length > 0) {
        const gameModeCounts: Record<string, number> = {}
        sortedTeams.forEach(team => {
          const mode = team.game_mode || "executive"
          gameModeCounts[mode] = (gameModeCounts[mode] || 0) + 1
        })
        const mostCommonMode = Object.entries(gameModeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "executive"
        setAdminGameMode(mostCommonMode)
        
        // Load available universes for this game mode (filtered by session)
        if (isLargeCohortGame(mostCommonMode)) {
          // Get unique universes from the already-filtered teams
          const universeArray = sortedTeams.map(t => t.universe).filter((u): u is string => u !== null)
          const uniqueUniverses = Array.from(new Set(universeArray))
          setAvailableUniverses(uniqueUniverses)
          if (uniqueUniverses.length > 0 && selectedUniverse === "all") {
            // Default to showing all universes
          }
        } else {
          setAvailableUniverses([])
          setSelectedUniverse("all")
        }
      }

      if (gameState) {
        setCurrentRound(gameState.current_round)
        setRoundEnded(gameState.round_ended || false)
        const roundOneStarted =
          Number(gameState.current_round || 1) > 1 ||
          (Number(gameState.current_round || 1) === 1 &&
            Boolean(gameState.round_start_time))
        setHasRoundOneStarted(roundOneStarted)
        
        // Only set session name if session is active (has name and hasn't ended)
        const loadedSessionName = (gameState.session_name && !gameState.session_end_time) 
          ? gameState.session_name 
          : null
        setSessionName(loadedSessionName)
        
        // Debug: Log session name
        if (loadedSessionName) {
          console.log("Active session name loaded:", loadedSessionName)
        } else {
          console.log("No active session in game state")
        }
        
        // Treat a round as started when start time exists and it is not ended.
        if (gameState.round_start_time && !gameState.round_ended) {
          setRoundStarted(true)
        } else {
          setRoundStarted(false)
        }
        const parsedPhase = parseGamePhaseMeta(gameState.game_phase)
        if (!gameState.round_ended && parsedPhase.lastMinuteRemainingSeconds !== null) {
          setLastMinuteCountdown(parsedPhase.lastMinuteRemainingSeconds > 0 ? parsedPhase.lastMinuteRemainingSeconds : null)
        } else {
          setLastMinuteCountdown(null)
        }
      }
    } catch (error) {
      console.error("Error loading admin data:", error)
    } finally {
      setLoading(false)
    }
  }

  // Start round
  const handleStartRound = async () => {
    // For official Round 1 start, wipe any pre-round sandbox actions.
    if (currentRound === 1 && sessionName && !hasRoundOneStarted) {
      try {
        const resetSuccess = await resetSessionTeamsForRoundStart(adminGameMode, sessionName, adminDifficulty)
        if (!resetSuccess) {
          console.warn("Round 1 reset could not fully complete. Starting round anyway.")
        }
      } catch (error) {
        console.warn("Round 1 reset threw an error. Starting round anyway.", error)
      }
    }

    const latestState = await getGameState(sessionName || scopedSessionFromUrl || undefined)
    const now = new Date().toISOString()
    await updateGameState({
      round_start_time: now,
      round_ended: false,
      game_phase: buildGamePhaseWithLastMinute(latestState?.game_phase, null, null),
    }, sessionName || scopedSessionFromUrl || undefined)
    setRoundStarted(true)
    setRoundEnded(false)
    setHasRoundOneStarted(true)
    setAllTeamsReady(false)
    setShowAllReadyNotification(false)
    setBidderCountsByOrder({})
  }

  // Calculate winners and update leaderboard
  const handleCalculateWinners = async (options?: { skipRoundStateCheck?: boolean }) => {
    const activeSession = sessionName || scopedSessionFromUrl || undefined
    const roundEndedConfirmed = options?.skipRoundStateCheck
      ? true
      : await waitForRoundEndedState(activeSession, currentRound)
    if (!roundEndedConfirmed) {
      return
    }
    setCalculatingWinners(true)
    const winners: Array<{ orderId: string; orderName: string; winnerTeam: string; bidAmount: number; universe?: string | null }> = []
    
    try {
      // Re-check won premiums from DB right before calculation to avoid stale UI state.
      const wonPremiumOrderIdsForCalc = new Set((await getAllWonOrders(activeSession)).map((won) => won.order_id))
      const roundOrdersForWinnerCalc = currentRoundOrders.filter((order) => !order.id.startsWith("P") || !wonPremiumOrderIdsForCalc.has(order.id))
      const roundBids = await getAllBidsForRound(currentRound)
      const scopedTeamsForBidCount = await getAllTeams(
        adminGameMode,
        selectedUniverse !== "all" ? selectedUniverse : undefined,
        activeSession
      )
      const scopedTeamIds = new Set(scopedTeamsForBidCount.map((team) => team.id))
      const bidderCounts: Record<string, number> = {}
      roundOrdersForWinnerCalc.forEach((order) => {
        bidderCounts[order.id] = 0
      })
      roundBids.forEach((bid) => {
        if (!scopedTeamIds.has(bid.team_id)) return
        bidderCounts[bid.order_id] = (bidderCounts[bid.order_id] || 0) + 1
      })
      setBidderCountsByOrder(bidderCounts)
      const scenariosData = await import("@/data/scenarios.json").then(m => m.default)

      // For large cohort games, calculate winners per universe
      if (isLargeCohortGame(adminGameMode) && selectedUniverse === "all" && availableUniverses.length > 0) {
        // Calculate winners for each universe separately
        for (const universeLetter of availableUniverses) {
          const universeTeams = await getAllTeams(adminGameMode, universeLetter, activeSession)
          const universeTeamById = new Map(universeTeams.map((team) => [team.id, team]))
          const getUniverseTeam = async (teamId: string) => {
            const cached = universeTeamById.get(teamId)
            if (cached) return cached
            const loaded = await loadTeamData(teamId)
            if (loaded) {
              universeTeamById.set(teamId, loaded)
            }
            return loaded
          }
          const sortedUniverseTeams = [...universeTeams].sort(
            (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
          )
          const roleAssignments = await getBalancedScenarioRoleAssignments(adminGameMode, activeSession, universeLetter)
          const coerciveAssignedNumbers = new Set(roleAssignments.coercive)
          const activeScenario1a = (scenariosData as any[]).find((scenario: any) => {
            const affectedRounds = getScenarioAffectedRounds(scenario, adminGameMode)
            return scenario.id === "1a" && affectedRounds?.includes(currentRound)
          })
          const scenario1aOrderTypes = new Set<string>(activeScenario1a?.effects?.orderTypes || [])
          const scenario1aRequiredInvestment = String(activeScenario1a?.effects?.requiredInvestment || "C1")
          const scenario1aBlockedTeamIds = new Set<string>()
          if (activeScenario1a) {
            for (let index = 0; index < sortedUniverseTeams.length; index += 1) {
              const team = sortedUniverseTeams[index]
              const teamNumber = index + 1
              if (!coerciveAssignedNumbers.has(teamNumber)) continue
              const investments = await getPurchasedInvestments(team.id)
              if (!investments.includes(scenario1aRequiredInvestment)) {
                scenario1aBlockedTeamIds.add(team.id)
              }
            }
          }
          const teamIds = universeTeams.map(t => t.id)
          const universeBids = await getAllBidsForRound(currentRound, teamIds)
          const provisionalUniverseWinners: Array<{
            order: typeof roundOrdersForWinnerCalc[number]
            teamId: string
            bidAmount: number
          }> = []
          const universeOrderCandidates = new Map<string, Bid[]>()
          const universeOrderPrioritization = new Map<string, "env_points" | undefined>()
          
          for (const order of roundOrdersForWinnerCalc) {
            const orderBids = universeBids.filter(b => b.order_id === order.id)
            if (orderBids.length === 0) {
              winners.push({
                orderId: order.id,
                orderName: `${order.id}. ${order.name}`,
                winnerTeam: "No bids",
                bidAmount: 0,
                universe: universeLetter,
              })
              continue
            }
            const orderType = order.id.slice(-1)
            const eligibleOrderBids =
              activeScenario1a && scenario1aOrderTypes.has(orderType)
                ? orderBids.filter((bid) => !scenario1aBlockedTeamIds.has(bid.team_id))
                : orderBids
            if (eligibleOrderBids.length === 0) {
              winners.push({
                orderId: order.id,
                orderName: `${order.id}. ${order.name}`,
                winnerTeam: "No eligible winner",
                bidAmount: 0,
                universe: universeLetter,
              })
              continue
            }

            const bidsWithStats: Bid[] = []
            for (const bid of eligibleOrderBids) {
              const team = await getUniverseTeam(bid.team_id)
              bidsWithStats.push({
                orderId: bid.order_id,
                bidAmount: bid.bid_amount,
                teamId: bid.team_id,
                teamCredits: team?.credits || 0,
                teamStats: {
                  eco: team?.eco_points || 0,
                  env: team?.env_points || 0,
                  soc: team?.soc_points || 0,
                },
              })
            }
            universeOrderCandidates.set(order.id, bidsWithStats)

            let prioritizationType: "env_points" | undefined = undefined
            const activeScenario1b = (scenariosData as any[]).find((scenario: any) => {
              const affectedRounds = getScenarioAffectedRounds(scenario, adminGameMode)
              return scenario.id === "1b" && 
                     affectedRounds && 
                     affectedRounds.includes(currentRound) &&
                     scenario.effects?.orderTypes?.includes(orderType)
            })
            
            if (activeScenario1b) {
              prioritizationType = activeScenario1b.effects.prioritizationType as "env_points"
            }
            universeOrderPrioritization.set(order.id, prioritizationType)

            const winner = calculateOrderWinner(order, bidsWithStats, prioritizationType)

            if (winner && winner.teamId) {
              provisionalUniverseWinners.push({
                order,
                teamId: winner.teamId,
                bidAmount: winner.bidAmount,
              })
            } else {
              winners.push({
                orderId: order.id,
                orderName: `${order.id}. ${order.name}`,
                winnerTeam: "No eligible winner",
                bidAmount: 0,
                universe: universeLetter,
              })
            }
          }

          // Teams can submit up to two bids, but can only win one order (their highest bid win).
          const selectedUniverseWinnerByTeam = new Map<string, { order: typeof roundOrdersForWinnerCalc[number]; bidAmount: number }>()
          for (const candidate of [...provisionalUniverseWinners].sort((a, b) => b.bidAmount - a.bidAmount)) {
            if (!selectedUniverseWinnerByTeam.has(candidate.teamId)) {
              selectedUniverseWinnerByTeam.set(candidate.teamId, {
                order: candidate.order,
                bidAmount: candidate.bidAmount,
              })
            }
          }

          // Re-allocate displaced order winners to next eligible teams (if available).
          const selectedUniverseOrderIds = new Set(
            Array.from(selectedUniverseWinnerByTeam.values()).map((selection) => selection.order.id)
          )
          const selectedUniverseTeamIds = new Set(selectedUniverseWinnerByTeam.keys())
          for (const order of roundOrdersForWinnerCalc) {
            if (selectedUniverseOrderIds.has(order.id)) continue
            const orderCandidates = universeOrderCandidates.get(order.id) || []
            if (orderCandidates.length === 0) continue
            const remainingCandidates = orderCandidates.filter(
              (candidate) => candidate.teamId && !selectedUniverseTeamIds.has(candidate.teamId)
            )
            if (remainingCandidates.length === 0) continue
            const fallbackWinner = calculateOrderWinner(
              order,
              remainingCandidates,
              universeOrderPrioritization.get(order.id)
            )
            if (fallbackWinner?.teamId) {
              selectedUniverseWinnerByTeam.set(fallbackWinner.teamId, {
                order,
                bidAmount: fallbackWinner.bidAmount,
              })
              selectedUniverseTeamIds.add(fallbackWinner.teamId)
              selectedUniverseOrderIds.add(order.id)
            }
          }

          for (const [teamId, selection] of selectedUniverseWinnerByTeam.entries()) {
            const winningTeam = await getUniverseTeam(teamId)
            winners.push({
              orderId: selection.order.id,
              orderName: `${selection.order.id}. ${selection.order.name}`,
              winnerTeam: winningTeam?.team_name || "Unknown",
              bidAmount: selection.bidAmount,
              universe: universeLetter,
            })
            await recordWonOrder(teamId, selection.order.id, currentRound, selection.order.revenue)
            if (winningTeam) {
              const payoutCredits = getOrderPayoutCredits(selection.order, selection.bidAmount, adminDifficulty)
              const updatedCredits = await applyTeamCreditDelta(teamId, payoutCredits)
              if (updatedCredits !== null) {
                winningTeam.credits = updatedCredits
              }
            }
          }

          const initialUniverseCandidateOrderIds = new Set(
            provisionalUniverseWinners.map((candidate) => candidate.order.id)
          )
          for (const candidate of provisionalUniverseWinners) {
            if (!selectedUniverseOrderIds.has(candidate.order.id) && initialUniverseCandidateOrderIds.has(candidate.order.id)) {
              winners.push({
                orderId: candidate.order.id,
                orderName: `${candidate.order.id}. ${candidate.order.name}`,
                winnerTeam: "No eligible winner",
                bidAmount: 0,
                universe: universeLetter,
              })
            }
          }
          
          // Update progress tracking for universe teams
          for (const team of universeTeams) {
            const wonOrders = await getTeamWonOrders(team.id)
            const wonThisRound = wonOrders.some(w => w.round === currentRound)
            const madeProgress = wonThisRound
            const currentConsecutive = team.consecutive_rounds_without_progress || 0
            const newConsecutive = madeProgress ? 0 : currentConsecutive + 1

            await updateTeamStats(team.id, {
              consecutive_rounds_without_progress: newConsecutive,
            })
            await recordRoundStats(team.id, currentRound)
          }
        }
      } else {
        // Single universe or small cohort game - calculate normally
        const universeFilter = selectedUniverse !== "all" ? selectedUniverse : undefined
        const allBids = await getAllBidsForRound(currentRound)
        const allTeams = await getAllTeams(adminGameMode, universeFilter, activeSession)
        const teamById = new Map(allTeams.map((team) => [team.id, team]))
        const getTeam = async (teamId: string) => {
          const cached = teamById.get(teamId)
          if (cached) return cached
          const loaded = await loadTeamData(teamId)
          if (loaded) {
            teamById.set(teamId, loaded)
          }
          return loaded
        }
        const sortedTeams = [...allTeams].sort(
          (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
        )
        const roleAssignments = await getBalancedScenarioRoleAssignments(adminGameMode, activeSession, universeFilter)
        const coerciveAssignedNumbers = new Set(roleAssignments.coercive)
        const activeScenario1a = (scenariosData as any[]).find((scenario: any) => {
          const affectedRounds = getScenarioAffectedRounds(scenario, adminGameMode)
          return scenario.id === "1a" && affectedRounds?.includes(currentRound)
        })
        const scenario1aOrderTypes = new Set<string>(activeScenario1a?.effects?.orderTypes || [])
        const scenario1aRequiredInvestment = String(activeScenario1a?.effects?.requiredInvestment || "C1")
        const scenario1aBlockedTeamIds = new Set<string>()
        if (activeScenario1a) {
          for (let index = 0; index < sortedTeams.length; index += 1) {
            const team = sortedTeams[index]
            const teamNumber = index + 1
            if (!coerciveAssignedNumbers.has(teamNumber)) continue
            const investments = await getPurchasedInvestments(team.id)
            if (!investments.includes(scenario1aRequiredInvestment)) {
              scenario1aBlockedTeamIds.add(team.id)
            }
          }
        }
        const teamIds = allTeams.map(t => t.id)
        const filteredBids = teamIds.length > 0 ? allBids.filter(b => teamIds.includes(b.team_id)) : allBids
        const provisionalWinners: Array<{
          order: typeof roundOrdersForWinnerCalc[number]
          teamId: string
          bidAmount: number
        }> = []
        const orderCandidatesById = new Map<string, Bid[]>()
        const orderPrioritizationById = new Map<string, "env_points" | undefined>()

        for (const order of roundOrdersForWinnerCalc) {
          const orderBids = filteredBids.filter(b => b.order_id === order.id)
          if (orderBids.length === 0) {
            winners.push({
              orderId: order.id,
              orderName: `${order.id}. ${order.name}`,
              winnerTeam: "No bids",
              bidAmount: 0,
            })
            continue
          }
          const orderType = order.id.slice(-1)
          const eligibleOrderBids =
            activeScenario1a && scenario1aOrderTypes.has(orderType)
              ? orderBids.filter((bid) => !scenario1aBlockedTeamIds.has(bid.team_id))
              : orderBids
          if (eligibleOrderBids.length === 0) {
            winners.push({
              orderId: order.id,
              orderName: `${order.id}. ${order.name}`,
              winnerTeam: "No eligible winner",
              bidAmount: 0,
            })
            continue
          }

          // Get team stats for each bidder
          const bidsWithStats: Bid[] = []
          for (const bid of eligibleOrderBids) {
            const team = await getTeam(bid.team_id)
            bidsWithStats.push({
              orderId: bid.order_id,
              bidAmount: bid.bid_amount,
              teamId: bid.team_id,
              teamCredits: team?.credits || 0,
              teamStats: {
                eco: team?.eco_points || 0,
                env: team?.env_points || 0,
                soc: team?.soc_points || 0,
              },
            })
          }
          orderCandidatesById.set(order.id, bidsWithStats)

          // Check if scenario 1b (Mimetic Pressure) is active for this round
          // This prioritizes teams with higher env_points for C & D orders
          let prioritizationType: "env_points" | undefined = undefined
          
          const activeScenario1b = (scenariosData as any[]).find((scenario: any) => {
            const affectedRounds = getScenarioAffectedRounds(scenario, adminGameMode)
            return scenario.id === "1b" && 
                   affectedRounds && 
                   affectedRounds.includes(currentRound) &&
                   scenario.effects?.orderTypes?.includes(orderType)
          })
          
          if (activeScenario1b) {
            prioritizationType = activeScenario1b.effects.prioritizationType as "env_points"
          }
          orderPrioritizationById.set(order.id, prioritizationType)

          // Calculate winner with prioritization if applicable
          const winner = calculateOrderWinner(order, bidsWithStats, prioritizationType)

          if (winner && winner.teamId) {
            provisionalWinners.push({
              order,
              teamId: winner.teamId,
              bidAmount: winner.bidAmount,
            })
          } else {
            winners.push({
              orderId: order.id,
              orderName: `${order.id}. ${order.name}`,
              winnerTeam: "No eligible winner",
              bidAmount: 0,
            })
          }
        }

        // Teams can submit up to two bids, but can only win one order (their highest bid win).
        const selectedWinnerByTeam = new Map<string, { order: typeof roundOrdersForWinnerCalc[number]; bidAmount: number }>()
        for (const candidate of [...provisionalWinners].sort((a, b) => b.bidAmount - a.bidAmount)) {
          if (!selectedWinnerByTeam.has(candidate.teamId)) {
            selectedWinnerByTeam.set(candidate.teamId, {
              order: candidate.order,
              bidAmount: candidate.bidAmount,
            })
          }
        }

        // Re-allocate displaced order winners to next eligible teams (if available).
        const selectedOrderIds = new Set(
          Array.from(selectedWinnerByTeam.values()).map((selection) => selection.order.id)
        )
        const selectedTeamIds = new Set(selectedWinnerByTeam.keys())
        for (const order of roundOrdersForWinnerCalc) {
          if (selectedOrderIds.has(order.id)) continue
          const orderCandidates = orderCandidatesById.get(order.id) || []
          if (orderCandidates.length === 0) continue
          const remainingCandidates = orderCandidates.filter(
            (candidate) => candidate.teamId && !selectedTeamIds.has(candidate.teamId)
          )
          if (remainingCandidates.length === 0) continue
          const fallbackWinner = calculateOrderWinner(
            order,
            remainingCandidates,
            orderPrioritizationById.get(order.id)
          )
          if (fallbackWinner?.teamId) {
            selectedWinnerByTeam.set(fallbackWinner.teamId, {
              order,
              bidAmount: fallbackWinner.bidAmount,
            })
            selectedTeamIds.add(fallbackWinner.teamId)
            selectedOrderIds.add(order.id)
          }
        }

        for (const [teamId, selection] of selectedWinnerByTeam.entries()) {
          const winningTeam = await getTeam(teamId)
          winners.push({
            orderId: selection.order.id,
            orderName: `${selection.order.id}. ${selection.order.name}`,
            winnerTeam: winningTeam?.team_name || "Unknown",
            bidAmount: selection.bidAmount,
          })
          await recordWonOrder(teamId, selection.order.id, currentRound, selection.order.revenue)
          if (winningTeam) {
            const payoutCredits = getOrderPayoutCredits(selection.order, selection.bidAmount, adminDifficulty)
            const updatedCredits = await applyTeamCreditDelta(teamId, payoutCredits)
            if (updatedCredits !== null) {
              winningTeam.credits = updatedCredits
            }
          }
        }

        const initialCandidateOrderIds = new Set(
          provisionalWinners.map((candidate) => candidate.order.id)
        )
        for (const candidate of provisionalWinners) {
          if (!selectedOrderIds.has(candidate.order.id) && initialCandidateOrderIds.has(candidate.order.id)) {
            winners.push({
              orderId: candidate.order.id,
              orderName: `${candidate.order.id}. ${candidate.order.name}`,
              winnerTeam: "No eligible winner",
              bidAmount: 0,
            })
          }
        }

        // Update progress tracking for all teams
        for (const team of allTeams) {
          const wonOrders = await getTeamWonOrders(team.id)
          const wonThisRound = wonOrders.some(w => w.round === currentRound)
          const madeProgress = wonThisRound
          const currentConsecutive = team.consecutive_rounds_without_progress || 0
          const newConsecutive = madeProgress ? 0 : currentConsecutive + 1

          await updateTeamStats(team.id, {
            consecutive_rounds_without_progress: newConsecutive,
          })
          
          // Record round stats for debrief
          await recordRoundStats(team.id, currentRound)
        }
      }

      // Process workplace safety fund scenarios (Scenario 2a)
      const workplaceSafetyScenarios = (scenariosData as any[]).filter((scenario: any) => {
        if (scenario.effects?.type !== "workplaceSafetyFund") return false
        const checkRound = Number(scenario.effects?.checkRound || 4)
        return checkRound === currentRound
      })

      for (const scenario of workplaceSafetyScenarios) {
        const scopedUniverse = selectedUniverse !== "all" ? selectedUniverse : undefined
        const scopedTeams = await getAllTeams(adminGameMode, scopedUniverse, activeSession)
        const sortedTeams = [...scopedTeams].sort(
          (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
        )
        if (!sortedTeams.length) continue

        const roleAssignments = await getBalancedScenarioRoleAssignments(adminGameMode, sessionName, scopedUniverse)
        const assignedNumbers = new Set(roleAssignments.publicGoods)
        const assignedTeams = sortedTeams.filter((_, index) => assignedNumbers.has(index + 1))
        const requiredInvestment = String(scenario.effects?.targetInvestment || "A1")
        const targetTeams = Number(scenario.effects?.targetTeams || 6)
        const bonusPoints = Number(scenario.effects?.bonusPoints || 6)

        const matchedTeams: TeamData[] = []
        for (const team of assignedTeams) {
          const investments = await getPurchasedInvestments(team.id)
          if (investments.includes(requiredInvestment)) {
            matchedTeams.push(team)
          }
        }

        if (matchedTeams.length >= targetTeams) {
          for (const team of matchedTeams) {
            const nextSocPoints = Number(team.soc_points || 0) + bonusPoints
            await updateTeamStats(team.id, { soc_points: nextSocPoints })
          }
        }
      }

      // Process reward pooling scenarios (check if this is the reward round)
      const rewardPoolScenarios = (scenariosData as any[]).filter((scenario: any) => {
        if (scenario.effects?.type === "rewardPool") {
          const rewardRound = getRewardRound(scenario, adminGameMode)
          return rewardRound === currentRound
        }
        return false
      })
      
      for (const scenario of rewardPoolScenarios) {
        const scopedTeams = await getAllTeams(
          adminGameMode,
          selectedUniverse !== "all" ? selectedUniverse : undefined,
          activeSession
        )
        const applyRewardPoolForTeams = async (teamsForPool: TeamData[]) => {
          if (!teamsForPool.length) return
          const teamCountForScenario = Math.max(1, teamsForPool.length)
          const defaultRewardPoolConfig = getRewardPoolConfigForTeamCount(teamCountForScenario)
          const scenarioRewards = Array.isArray(scenario.effects?.rewards) ? scenario.effects.rewards : []
          const baseRewards = scenarioRewards.length > 0 ? scenarioRewards : defaultRewardPoolConfig.rewards
          const scaledRewards = baseRewards.map((reward: { rank: number; credits: number }) => ({
            ...reward,
            credits: scaleRewardCredits(reward.credits, adminDifficulty),
          }))
          const results = await processRewardPool(
            scenario.id,
            currentRound,
            scenario.effects.scoreType,
            scaledRewards,
            teamsForPool.map((team) => team.id)
          )
          console.log(`Reward Pool ${scenario.id} processed:`, results)
        }

        if (isLargeCohortGame(adminGameMode) && selectedUniverse === "all") {
          const teamsByUniverse = new Map<string, TeamData[]>()
          for (const team of scopedTeams) {
            const universeKey = String(team.universe || "A")
            const group = teamsByUniverse.get(universeKey) || []
            group.push(team)
            teamsByUniverse.set(universeKey, group)
          }
          for (const teamsForUniverse of teamsByUniverse.values()) {
            await applyRewardPoolForTeams(teamsForUniverse)
          }
        } else {
          await applyRewardPoolForTeams(scopedTeams)
        }
      }

      // Check badge path results at end of final round
      const gameLength = getGameLength(adminGameMode)
      if (currentRound === gameLength) {
        await checkBadgePathResults(adminDifficulty, adminGameMode, sessionName)
      }

      // Mark round as ended
      const gameStateAfterCalc = await getGameState(activeSession)
      if (!gameStateAfterCalc || !gameStateAfterCalc.round_ended || Number(gameStateAfterCalc.current_round) !== Number(currentRound)) {
        return
      }
      await updateGameState({ round_ended: true }, activeSession)
      setRoundEnded(true)
      setRoundStarted(false)

      // Set winners data to display under order cards
      setWinnersData(winners)
      setWinnersCalculatedForRound(currentRound)

      // Reload data to update leaderboard and refresh won orders
      await loadData()
      
      // Refresh won orders to ensure premium orders disappear if won
      const wonOrdersData = await getAllWonOrders(activeSession)
      const wonOrderIds = new Set(wonOrdersData.map(w => w.order_id))
      setAllWonOrders(wonOrderIds)
    } catch (error) {
      console.error("Error calculating winners:", error)
      setAlertModalConfig({
        title: "Error",
        message: "Error calculating winners. Please try again."
      })
      setShowAlertModal(true)
    } finally {
      setCalculatingWinners(false)
    }
  }

  // Load teams ready status
  const loadTeamsReadyStatus = async () => {
    if (!sessionName) {
      setTeamsReadyStatus([])
      setAllTeamsReady(false)
      setShowAllReadyNotification(false)
      return
    }
    
    try {
      const allTeamsData = await getAllTeams(undefined, undefined, sessionName)
      const readyStatus = await getAllTeamsReadyStatus(currentRound, adminGameMode, sessionName, allTeamsData)
      
      // Map ready status to team names, only include teams from current session
      const statusMap = new Map(readyStatus.map(r => [r.team_id, r.is_ready]))
      const teamsWithStatus = allTeamsData
        .filter(team => team.session_name === sessionName)
        .map(team => {
          const isReady = statusMap.get(team.id) === true // Explicitly check for true
          return {
            team_id: team.id,
            team_name: team.team_name,
            is_ready: isReady,
            universe: team.universe || null,
            strategy_profile: getTeamStrategyProfile(team),
          }
        })
      
      // Debug logging
      console.log("Ready status for round", currentRound, ":", readyStatus)
      console.log("Teams with status:", teamsWithStatus.map(t => ({ name: t.team_name, ready: t.is_ready })))
      
      setTeamsReadyStatus(teamsWithStatus)

      if (roundStarted && !roundEnded && teamsWithStatus.length > 0) {
        const allReady = teamsWithStatus.every((team) => team.is_ready)
        if (allReady && !allTeamsReady) {
          setAllTeamsReady(true)
          setShowAllReadyNotification(true)
        } else if (!allReady && allTeamsReady) {
          setAllTeamsReady(false)
          setShowAllReadyNotification(false)
        }
      } else if (!roundStarted || roundEnded) {
        setAllTeamsReady(false)
        setShowAllReadyNotification(false)
      }
    } catch (error) {
      console.error("Error loading teams ready status:", error)
      setTeamsReadyStatus([])
    }
  }

  // Load teams ready status when round starts or data refreshes
  useEffect(() => {
    if (sessionName) {
      loadTeamsReadyStatus()
      const interval = setInterval(loadTeamsReadyStatus, 3000)
      return () => clearInterval(interval)
    } else {
      setTeamsReadyStatus([])
      setAllTeamsReady(false)
      setShowAllReadyNotification(false)
    }
  }, [sessionName, currentRound, adminGameMode, roundStarted, roundEnded])

  // Realtime session events for lower-latency admin updates with polling fallback.
  useEffect(() => {
    const activeSession = sessionName || scopedSessionFromUrl
    if (!activeSession) return

    const channel = supabase.channel(`admin-sync-${activeSession}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "game_state" },
        (payload) => {
          const latestState = (payload.new || payload.old) as any
          if (!latestState) return
          if (String(latestState.session_name || "").trim() !== activeSession) return

          setCurrentRound(Number(latestState.current_round || 1))
          setRoundEnded(!!latestState.round_ended)
          setRoundStarted(!!latestState.round_start_time && !latestState.round_ended)
          const parsedPhase = parseGamePhaseMeta(latestState.game_phase)
          if (!latestState.round_ended && parsedPhase.lastMinuteRemainingSeconds !== null) {
            setLastMinuteCountdown(parsedPhase.lastMinuteRemainingSeconds > 0 ? parsedPhase.lastMinuteRemainingSeconds : null)
          } else {
            setLastMinuteCountdown(null)
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "team_ready_status" },
        () => {
          void loadTeamsReadyStatus()
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "team_won_orders" },
        async () => {
          const wonOrdersData = await getAllWonOrders(activeSession)
          const wonOrderIds = new Set(wonOrdersData.map((won) => won.order_id))
          setAllWonOrders(wonOrderIds)
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [sessionName, scopedSessionFromUrl, currentRound, adminGameMode, roundStarted, roundEnded])

  // Automatically calculate winners when round ends
  useEffect(() => {
    const activeSessionName = sessionName || scopedSessionFromUrl
    if (roundEnded && !calculatingWinners && activeSessionName && winnersCalculatedForRound !== currentRound) {
      handleCalculateWinners()
    }
  }, [roundEnded, calculatingWinners, sessionName, scopedSessionFromUrl, winnersCalculatedForRound, currentRound])

  const endRoundNow = async () => {
    if (endingRoundRef.current) return
    endingRoundRef.current = true
    try {
      const activeSession = sessionName || scopedSessionFromUrl || undefined
      const latestState = await getGameState(activeSession)
      await updateGameState(
        {
          round_ended: true,
          round_start_time: currentRound === 1 && !hasRoundOneStarted ? null : latestState?.round_start_time || null,
          game_phase: buildGamePhaseWithLastMinute(latestState?.game_phase, null, null),
        },
        activeSession
      )
      setRoundEnded(true)
      setRoundStarted(false)
      setLastMinuteCountdown(null)
      await handleCalculateWinners({ skipRoundStateCheck: true })
    } finally {
      endingRoundRef.current = false
    }
  }

  // Manually end the round early
  const handleEndRoundEarly = () => {
    setConfirmModalConfig({
      title: "End Round Early",
      message: "Are you sure you want to end the round early? This will calculate winners for all orders in this round.",
      middleActionLabel: "Last 1 minute!",
      onMiddleAction: () => {
        void (async () => {
          const activeSession = sessionName || scopedSessionFromUrl || undefined
          const latestState = await getGameState(activeSession)
          const endsAt = new Date(Date.now() + 60 * 1000).toISOString()
          await updateGameState(
            {
              game_phase: buildGamePhaseWithLastMinute(latestState?.game_phase, endsAt, 60),
            },
            activeSession
          )
        })()
        setShowConfirmModal(false)
        setConfirmModalConfig(null)
        setLastMinuteCountdown(60)
      },
      onConfirm: async () => {
        await endRoundNow()
        setShowConfirmModal(false)
        setConfirmModalConfig(null)
      }
    })
    setShowConfirmModal(true)
  }

  const handleEndPracticeRound = () => {
    setConfirmModalConfig({
      title: "End Practice Round",
      message: "Are you sure you want to end the practice round? This will calculate and show practice winners.",
      onConfirm: async () => {
        const activeSession = sessionName || scopedSessionFromUrl || undefined
        const latestState = await getGameState(activeSession)
        await updateGameState(
          {
            current_round: 1,
            round_ended: true,
            // Clear stale practice start marker so "Start Session" always starts official Round 1.
            round_start_time: null,
            game_phase: buildGamePhaseWithLastMinute(latestState?.game_phase, null, null),
          },
          activeSession
        )
        setRoundEnded(true)
        setRoundStarted(false)
        setHasRoundOneStarted(false)
        setShowConfirmModal(false)
        setConfirmModalConfig(null)
      }
    })
    setShowConfirmModal(true)
  }

  // End current session
  const handleEndSession = () => {
    if (!sessionName) {
      setAlertModalConfig({
        title: "No Active Session",
        message: "No active session to end."
      })
      setShowAlertModal(true)
      return
    }

    const currentSessionName = sessionName // Store before clearing
    setConfirmModalConfig({
      title: "End Session",
      message: `Are you sure you want to end the session "${currentSessionName}"?\n\nThis will mark the session as ended. Teams from this session will no longer appear in the leaderboard. You can start a new session from the admin lobby.`,
      onConfirm: async () => {
        try {
          const sessionSurveyRegistration = await getSurveySessionRegistration(currentSessionName)
          const finalSurveyOptIn = surveyOptIn || sessionSurveyRegistration.optedIn
          const finalSurveyEmail = (surveyEmail.trim() || sessionSurveyRegistration.email || "").trim()
          await markSurveySessionEnded(currentSessionName, {
            optedIn: finalSurveyOptIn,
            email: finalSurveyEmail,
          })

          // Mark session as ended by setting session_end_time
          const now = new Date().toISOString()
          await updateGameState({
            session_end_time: now,
          }, sessionName || scopedSessionFromUrl || undefined)

          const queryParams = new URLSearchParams()
          queryParams.set("session", currentSessionName)
          if (finalSurveyOptIn) {
            queryParams.set("survey", "1")
            if (finalSurveyEmail) {
              queryParams.set("email", finalSurveyEmail)
            }
          }
          const nextUrl = queryParams.toString()
            ? `/admin/session-ended?${queryParams.toString()}`
            : "/admin/session-ended"
          router.push(nextUrl)
        } catch (error) {
          console.error("Error ending session:", error)
          setShowConfirmModal(false)
          setConfirmModalConfig(null)
          setAlertModalConfig({
            title: "Error",
            message: "Error ending session. Please try again."
          })
          setShowAlertModal(true)
        }
      }
    })
    setShowConfirmModal(true)
  }

  const handleBackToQr = () => {
    const targetPath = sessionName
      ? `/admin/${adminGameMode}?session=${encodeURIComponent(sessionName)}`
      : `/admin/${adminGameMode}`
    router.push(targetPath)
  }

  const advanceWithPreChecks = async (nextRound: number, options?: { skipNewsFlash?: boolean }) => {
    if (!options?.skipNewsFlash) {
      const roundNewsConfig = getRoundNewsFlashConfig(nextRound)
      if (roundNewsConfig) {
        setRoundNewsFlashConfig(roundNewsConfig)
        setPendingRoundNewsFlash(nextRound)
        setShowRoundNewsFlash(true)
        return
      }
    }

    // Check if we're moving to scenario 3 round (6 for short, 7 for long) - show greenwashing popup first
    const scenario3 = (scenariosData as any[]).find((s: any) => s.id === "3")
    const scenario3Round = scenario3 ? getScenarioRound(scenario3, adminGameMode) : 6
    if (nextRound === scenario3Round) {
      try {
        const contradictory = Array.isArray(scenario3?.effects?.contradictoryInvestments)
          ? scenario3.effects.contradictoryInvestments
          : ["J1", "J2"]
        const [investmentA, investmentB] = contradictory.length >= 2
          ? [String(contradictory[0]), String(contradictory[1])]
          : ["J1", "J2"]
        const scaledPenalty = scaleGreenwashingPenalty(Number(scenario3?.effects?.penaltyPoints ?? -10), adminDifficulty)
        const scaledThreatTarget = scaleBadgeTargetScore(Number(scenario3?.effects?.threatTargetScore ?? 55), adminDifficulty)
        const scaledThreatFine = scaleRewardCredits(Number(scenario3?.effects?.threatFineCredits ?? 15), adminDifficulty)
        const scaledIncentiveTarget = scaleBadgeTargetScore(Number(scenario3?.effects?.incentiveTargetSocScore ?? 65), adminDifficulty)
        const scaledIncentiveBonus = scaleRewardCredits(Number(scenario3?.effects?.incentiveBonusCredits ?? 30), adminDifficulty)
        setGreenwashingPenaltyPoints(scaledPenalty)
        setGreenwashingThreatTarget(scaledThreatTarget)
        setGreenwashingThreatFineCredits(scaledThreatFine)
        setGreenwashingIncentiveTarget(scaledIncentiveTarget)
        setGreenwashingIncentiveBonusCredits(scaledIncentiveBonus)

        const assignments = await getGreenwashingScenarioAssignments(investmentA, investmentB, adminGameMode, sessionName)
        setGreenwashingPenalizedTeams(assignments.penalizedTeams)
        setGreenwashingThreatenedTeams(assignments.threateningTeams)
        setGreenwashingIncentivizedTeams(assignments.incentivizingTeams)
        setPendingNextRound(nextRound)
        setShowGreenwashingPopup(true)
        return // Don't advance yet, wait for admin to close popup
      } catch (error) {
        console.error("Error detecting greenwashing teams:", error)
      }
    }

    await actuallyAdvanceRound(nextRound)
  }

  // Advance to next round or start current round
  const handleNextRound = async () => {
    // If round hasn't started yet, start it
    if (!roundStarted && !roundEnded) {
      await handleStartRound()
      return
    }

    // Practice round has ended; start official session at Round 1.
    if (isPracticeRoundEnded) {
      await handleStartRound()
      return
    }

    // Otherwise, advance to next round
    const gameLength = getGameLength(adminGameMode)
    if (currentRound < gameLength) {
      const nextRound = currentRound + 1
      await advanceWithPreChecks(nextRound)
    } else {
      // Round 8 - check badge path results before ending
      await checkBadgePathResults(adminDifficulty, adminGameMode, sessionName)
      setAlertModalConfig({
        title: "Game Complete",
        message: "Game complete! All 8 rounds finished. Badge path results have been processed."
      })
      setShowAlertModal(true)
    }
  }

  // Actually advance to the next round (called after greenwashing popup is closed)
  const actuallyAdvanceRound = async (nextRound: number) => {
    try {
      const activeSessionName = sessionName || scopedSessionFromUrl
      if (!activeSessionName) {
        setAlertModalConfig({
          title: "Missing Session",
          message: "Cannot advance rounds without an active session. Please start or select a session first."
        })
        setShowAlertModal(true)
        return
      }
      const now = new Date().toISOString()
      // Update game state in database first
      const success = await updateGameState({
        current_round: nextRound,
        round_ended: false,
        round_start_time: now,
        game_phase: buildGamePhaseWithLastMinute((await getGameState(activeSessionName))?.game_phase, null, null),
      }, activeSessionName)
        
      if (success) {
        try {
          const roundIncome = getRoundIncomeForDifficulty(nextRound, adminDifficulty)
          const teamsForSession = await getAllTeams(undefined, undefined, activeSessionName)
          if (teamsForSession.length === 0) {
            throw new Error("No teams found in the active session while applying round income.")
          }
          for (const team of teamsForSession) {
            await applyTeamCreditDelta(team.id, roundIncome, { currentRound: nextRound })
          }
        } catch (incomeError) {
          console.error("Error applying round income:", incomeError)
          setAlertModalConfig({
            title: "Round Income Error",
            message: "Round advanced, but incomes could not be applied to all teams. Please refresh and verify team credits."
          })
          setShowAlertModal(true)
        }

        // Update local state immediately
        setCurrentRound(nextRound)
        setRoundEnded(false)
        setRoundStarted(true)
        setLastMinuteCountdown(null)
        setWinnersData([])
        setWinnersCalculatedForRound(null)
        setBidderCountsByOrder({})
        setAllTeamsReady(false)
        setShowAllReadyNotification(false)
        
        // Reload teams data (but preserve the currentRound we just set)
        try {
          const teamsData = await getAllTeams(undefined, undefined, activeSessionName)
          const sortedTeams = sortTeamsByEco(teamsData)
          setTeams(sortedTeams)
        } catch (error) {
          console.error("Error loading teams:", error)
        }
      } else {
        // Check browser console for detailed error
        setAlertModalConfig({
          title: "Error",
          message: "Error advancing to next round. Please check the browser console (F12) for details and try again."
        })
        setShowAlertModal(true)
      }
    } catch (error) {
      console.error("Error in actuallyAdvanceRound:", error)
      setAlertModalConfig({
        title: "Error",
        message: `Error advancing to next round: ${error instanceof Error ? error.message : 'Unknown error'}. Please check the browser console (F12) for details.`
      })
      setShowAlertModal(true)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Final-minute countdown stays admin-authoritative and persists remaining seconds in game_state.
  useEffect(() => {
    if (!roundStarted || roundEnded) {
      setLastMinuteCountdown(null)
      return
    }
    if (lastMinuteCountdown === null || lastMinuteCountdown <= 0) return

    const timer = setInterval(async () => {
      const activeSession = sessionName || scopedSessionFromUrl || undefined
      const latestState = await getGameState(activeSession)
      const currentRemaining = Number(parseGamePhaseMeta(latestState?.game_phase).lastMinuteRemainingSeconds ?? lastMinuteCountdown)
      const nextRemaining = currentRemaining - 1
      if (nextRemaining <= 0) {
        await updateGameState(
          {
            game_phase: buildGamePhaseWithLastMinute(latestState?.game_phase, null, null),
          },
          activeSession
        )
        setLastMinuteCountdown(null)
        void endRoundNow()
        return
      }
      const nowMs = Date.now()
      if (!lastMinutePersistedAtRef.current || nowMs - lastMinutePersistedAtRef.current >= 5000) {
        await updateGameState(
          {
            game_phase: buildGamePhaseWithLastMinute(
              latestState?.game_phase,
              parseGamePhaseMeta(latestState?.game_phase).lastMinuteEndsAt,
              nextRemaining
            ),
          },
          activeSession
        )
        lastMinutePersistedAtRef.current = nowMs
      }
      setLastMinuteCountdown(nextRemaining)
    }, 1000)

    return () => clearInterval(timer)
  }, [lastMinuteCountdown, roundStarted, roundEnded, sessionName, scopedSessionFromUrl])

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="h-8 w-8 animate-spin text-emerald-600 mx-auto mb-4" />
          <p className="text-slate-600">Loading admin data...</p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc', display: 'flex', flexDirection: 'column' }}>
      {/* All Teams Ready Notification */}
      {showAllReadyNotification && allTeamsReady && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 520px)', maxWidth: '520px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            <CardHeader style={{ padding: '0 0 12px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle className="h-5 w-5" style={{ color: '#16a34a', width: '1.25rem', height: '1.25rem' }} />
                <CardTitle style={{ fontWeight: '600', color: '#166534', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>
                  All Teams Ready
                </CardTitle>
              </div>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.75', margin: 0 }}>
                All teams have finished their investments and bidding decisions. You can end the round early.
              </p>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <Button
                variant="outline"
                onClick={() => setShowAllReadyNotification(false)}
                style={{ backgroundColor: '#ffffff', color: '#374151', border: '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                Dismiss
              </Button>
              <Button
                onClick={() => {
                  setShowAllReadyNotification(false)
                  handleEndRoundEarly()
                }}
                style={{ backgroundColor: '#059669', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                End Round Now
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Scenario Round News Flash Popup */}
      {showRoundNewsFlash && roundNewsFlashConfig && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#dcfce7', borderRadius: '0.5rem', width: 'min(92vw, 560px)', maxWidth: '560px', border: '2px solid #166534', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.12), 0 10px 10px -5px rgba(0, 0, 0, 0.06)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            <button
              onClick={async () => {
                const roundToAdvance = pendingRoundNewsFlash
                setShowRoundNewsFlash(false)
                setRoundNewsFlashConfig(null)
                setPendingRoundNewsFlash(null)
                if (roundToAdvance !== null) {
                  await advanceWithPreChecks(roundToAdvance, { skipNewsFlash: true })
                }
              }}
              className="absolute top-3 right-3 p-1 hover:bg-green-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
              aria-label="Close news flash"
            >
              <X className="h-5 w-5" style={{ width: '1.25rem', height: '1.25rem', color: '#14532d' }} />
            </button>
            <CardHeader style={{ padding: '0 0 12px 0', textAlign: 'center', alignItems: 'center' }}>
              {roundNewsFlashConfig.iconType === "flash" ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem', marginBottom: '0.6rem' }}>
                  <BarChart3 className="h-8 w-8" style={{ width: '2rem', height: '2rem', color: '#14532d' }} />
                  <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#166534', letterSpacing: '0.12em' }}>FLASH NEWS</span>
                </div>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.6rem' }}>
                  <AlertCircle className="h-8 w-8" style={{ width: '2rem', height: '2rem', color: '#b45309' }} />
                </div>
              )}
              <CardTitle style={{ fontWeight: '700', color: '#14532d', fontSize: '1.25rem', marginBottom: '0.25rem', letterSpacing: '-0.02em' }}>
                {roundNewsFlashConfig.title}
              </CardTitle>
            </CardHeader>
            <CardContent style={{ padding: '0', textAlign: 'center' }}>
              <p style={{ fontSize: '0.975rem', color: '#14532d', letterSpacing: '-0.01em', lineHeight: '1.6', margin: 0 }}>
                {roundNewsFlashConfig.message}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Greenwashing Penalty Popup (Before Round 6) */}
      {showGreenwashingPopup && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="max-h-[90vh] overflow-y-auto bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(95vw, 1200px)', maxWidth: '1200px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            {/* Close Button */}
            <button
              onClick={async () => {
                await applyGreenwashingPenalty(
                  greenwashingPenalizedTeams.map((t) => t.team_id),
                  greenwashingThreatenedTeams.map((t) => t.team_id),
                  greenwashingIncentivizedTeams.map((t) => t.team_id),
                  greenwashingPenaltyPoints,
                  adminGameMode,
                  sessionName
                )
                setShowGreenwashingPopup(false)
                setGreenwashingPenalizedTeams([])
                setGreenwashingThreatenedTeams([])
                setGreenwashingIncentivizedTeams([])
                // Now actually advance to round 6
                if (pendingNextRound) {
                  await actuallyAdvanceRound(pendingNextRound)
                  setPendingNextRound(null)
                }
              }}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardContent className="space-y-4" style={{ padding: '0' }}>
              <div className="rounded-lg border" style={{ backgroundColor: '#ecfeff', borderColor: '#bae6fd', padding: '16px' }}>
                <div style={{ textAlign: 'center', marginBottom: '12px' }}>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0c4a6e', letterSpacing: '0.04em', margin: 0 }}>NEWS FLASH</h2>
                  <p style={{ marginTop: '0.5rem', color: '#0f172a', fontSize: '0.95rem', lineHeight: 1.6 }}>
                    An independent media group is running a surprise audit on the apparel industry to expose sustainability performance and greenwashing.
                  </p>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(260px, 1fr))', gap: '12px', minWidth: '820px' }}>
                    <div className="rounded-lg border p-3" style={{ backgroundColor: '#fef2f2', borderColor: '#fecaca' }}>
                      <h3 style={{ margin: '0 0 0.5rem 0', color: '#991b1b', fontWeight: 700 }}>Penalty</h3>
                      <p style={{ fontSize: '0.85rem', color: '#7f1d1d', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
                        {`A team is flagged as greenwasher when it follows a sustainability-dominant or balanced strategy but also invests in either of 'Aggressive Cost-Cutting Tactics' (J1) and 'Fast-Fashion Mass Production' (J2).
Following teams are now receiving a Social Score penalty of ${Math.abs(greenwashingPenaltyPoints)} points and are blocked from bidding on 'Ethical Brands' (D orders) in the next round.`}
                      </p>
                      <p style={{ marginTop: '0.6rem', fontWeight: 600, fontSize: '0.82rem', color: '#991b1b' }}>List of the penalised teams:</p>
                      {greenwashingPenalizedTeams.length > 0 ? (
                        <ul style={{ marginTop: '0.35rem', paddingLeft: '1rem', fontSize: '0.82rem', color: '#7f1d1d', lineHeight: 1.5 }}>
                          {greenwashingPenalizedTeams.map((team) => (
                            <li key={team.team_id}>{team.team_name}</li>
                          ))}
                        </ul>
                      ) : (
                        <p style={{ marginTop: '0.35rem', fontSize: '0.82rem', color: '#7f1d1d' }}>No penalised teams this round.</p>
                      )}
                    </div>

                    <div className="rounded-lg border p-3" style={{ backgroundColor: '#fff7ed', borderColor: '#fed7aa' }}>
                      <h3 style={{ margin: '0 0 0.5rem 0', color: '#9a3412', fontWeight: 700 }}>Threat</h3>
                      <p style={{ fontSize: '0.85rem', color: '#7c2d12', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
                        {`Teams following Sustainability-dominant or Balanced strategy paths are expected to meet at least ${greenwashingThreatTarget} Environmental or Social score by the end of the game. Following teams are warned to be more careful for their environmental and social investment, otherwise they will receive a credit fine of ${greenwashingThreatFineCredits} credits.`}
                      </p>
                      <p style={{ marginTop: '0.6rem', fontWeight: 600, fontSize: '0.82rem', color: '#9a3412' }}>List of threatened teams:</p>
                      {greenwashingThreatenedTeams.length > 0 ? (
                        <ul style={{ marginTop: '0.35rem', paddingLeft: '1rem', fontSize: '0.82rem', color: '#7c2d12', lineHeight: 1.5 }}>
                          {greenwashingThreatenedTeams.map((team) => (
                            <li key={team.team_id}>{team.team_name}</li>
                          ))}
                        </ul>
                      ) : (
                        <p style={{ marginTop: '0.35rem', fontSize: '0.82rem', color: '#7c2d12' }}>No threatened teams this round.</p>
                      )}
                    </div>

                    <div className="rounded-lg border p-3" style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' }}>
                      <h3 style={{ margin: '0 0 0.5rem 0', color: '#166534', fontWeight: 700 }}>Incentive</h3>
                      <p style={{ fontSize: '0.85rem', color: '#14532d', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
                        {`Following teams, on the other hand, are now offered a bonus! If they reach the target Social Score of ${greenwashingIncentiveTarget} by the end of the game, they will receive ${greenwashingIncentiveBonusCredits} credits.`}
                      </p>
                      <p style={{ marginTop: '0.6rem', fontWeight: 600, fontSize: '0.82rem', color: '#166534' }}>List of incentivised teams:</p>
                      {greenwashingIncentivizedTeams.length > 0 ? (
                        <ul style={{ marginTop: '0.35rem', paddingLeft: '1rem', fontSize: '0.82rem', color: '#14532d', lineHeight: 1.5 }}>
                          {greenwashingIncentivizedTeams.map((team) => (
                            <li key={team.team_id}>{team.team_name}</li>
                          ))}
                        </ul>
                      ) : (
                        <p style={{ marginTop: '0.35rem', fontSize: '0.82rem', color: '#14532d' }}>No incentivised teams this round.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
              <Button
                onClick={async () => {
                  await applyGreenwashingPenalty(
                    greenwashingPenalizedTeams.map((t) => t.team_id),
                    greenwashingThreatenedTeams.map((t) => t.team_id),
                    greenwashingIncentivizedTeams.map((t) => t.team_id),
                    greenwashingPenaltyPoints,
                    adminGameMode,
                    sessionName
                  )
                  setShowGreenwashingPopup(false)
                  setGreenwashingPenalizedTeams([])
                  setGreenwashingThreatenedTeams([])
                  setGreenwashingIncentivizedTeams([])
                  // Now actually advance to round 6
                  if (pendingNextRound) {
                    await actuallyAdvanceRound(pendingNextRound)
                    setPendingNextRound(null)
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-700"
                style={{ backgroundColor: '#059669', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                Apply Scenario Effects & Start Next Round
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}


      {/* Header - Only Logo, Game Name, Round Info */}
      <header style={{ backgroundColor: '#ffffff', padding: headerPadding, borderBottom: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', maxWidth: '1200px', margin: '0 auto' }}>
          <Image
            src="/equilibrium-logo-small.png"
            alt="Equilibrium Logo"
            width={140}
            height={50}
            style={{ objectFit: 'contain' }}
            priority
          />
          {sessionName && (
            <h1 style={{ 
              fontSize: '1.5rem', 
              fontWeight: '700', 
              color: '#0f172a', 
              letterSpacing: '-0.02em',
              margin: 0
            }}>
              {sessionName}
            </h1>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ 
              paddingLeft: '1rem', 
              paddingRight: '1rem', 
              paddingTop: '0.5rem', 
              paddingBottom: '0.5rem', 
              backgroundColor: '#f3f4f6', 
              borderRadius: '9999px',
              fontSize: '0.875rem',
              fontWeight: '500',
              color: '#374151',
              letterSpacing: '-0.02em'
            }}>
              {adminRoundLabel}
            </div>
            {lastMinuteCountdown !== null && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                paddingLeft: '1rem',
                paddingRight: '1rem',
                paddingTop: '0.5rem',
                paddingBottom: '0.5rem',
                backgroundColor: '#fee2e2',
                border: '1px solid #fecaca',
                borderRadius: '0.5rem'
              }}>
                <Clock className="h-4 w-4 text-red-600" />
                <span style={{
                  fontSize: '0.875rem',
                  fontWeight: '700',
                  color: '#dc2626',
                  letterSpacing: '-0.02em'
                }}>
                  {`${Math.floor(lastMinuteCountdown / 60)}:${(lastMinuteCountdown % 60).toString().padStart(2, "0")}`}
                </span>
              </div>
            )}
          </div>
                  </div>
      </header>

      {/* Top-left menu opener */}
      <Button
        type="button"
        onClick={() => setSideMenuOpen((prev) => !prev)}
        style={{
          position: 'fixed',
          top: '1rem',
          left: '1rem',
          zIndex: 1301,
          backgroundColor: '#0f172a',
          color: '#ffffff',
          border: '1px solid #334155',
          borderRadius: '0.6rem',
          width: '2.5rem',
          height: '2.5rem',
          padding: 0,
          display: sideMenuOpen ? 'none' : 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.25)'
        }}
        aria-label="Toggle side menu"
      >
        <Menu className="h-5 w-5" />
      </Button>

      {/* Hover-open left side menu */}
      <div
        onMouseEnter={() => setSideMenuOpen(true)}
        onMouseLeave={() => setSideMenuOpen(false)}
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          bottom: 0,
          width: sideMenuOpen ? '250px' : '18px',
          zIndex: 1200
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: '250px',
            transform: sideMenuOpen ? 'translateX(0)' : 'translateX(-232px)',
            transition: 'transform 0.2s ease',
            backgroundColor: '#0f172a',
            borderRight: '1px solid #1e293b',
            boxShadow: '0 10px 25px rgba(15, 23, 42, 0.35)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '1rem 0.75rem'
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '0.15rem', paddingBottom: '0.35rem' }}>
              <Image
                src="/equilibrium-logo.png"
                alt="Equilibrium Logo"
                width={210}
                height={54}
                style={{ objectFit: 'contain', width: '100%', maxWidth: '210px', height: 'auto' }}
                priority
              />
            </div>
            <Button
              onClick={() => setShowLeaderboard(!showLeaderboard)}
              style={{ backgroundColor: '#fbbf24', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', width: '100%', justifyContent: 'flex-start', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Trophy className="h-4 w-4" />
              {showLeaderboard ? "Hide Leaderboard" : "Show Leaderboard"}
            </Button>
            <Button
              onClick={() => router.push("/admin/debrief")}
              style={{ backgroundColor: '#6b7280', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', width: '100%', justifyContent: 'flex-start', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <BarChart3 className="h-4 w-4" />
              Debrief
            </Button>
            <Button
              onClick={() => router.push("/dashboard?demo=1")}
              style={{ backgroundColor: '#0f172a', color: '#ffffff', border: '1px solid #334155', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', width: '100%', justifyContent: 'flex-start', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Gamepad2 className="h-4 w-4" />
              Demo
            </Button>
            <Button
              onClick={() => router.push("/admin/instructions?from=admin")}
              style={{ backgroundColor: '#0f172a', color: '#ffffff', border: '1px solid #334155', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', width: '100%', justifyContent: 'flex-start', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Settings className="h-4 w-4" />
              Instructor Guidance
            </Button>
            <Button
              onClick={() => router.push("/contact?from=admin")}
              style={{ backgroundColor: '#0f172a', color: '#ffffff', border: '1px solid #334155', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', width: '100%', justifyContent: 'flex-start', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Mail className="h-4 w-4" />
              Contact Us
            </Button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <Button
              onClick={handleBackToQr}
              style={{ backgroundColor: '#0f172a', color: '#ffffff', border: '1px solid #334155', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', width: '100%', justifyContent: 'flex-start', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            {sessionName && (
              <Button
                onClick={handleEndSession}
                style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', fontWeight: '600', width: '100%', justifyContent: 'flex-start', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
              >
                <X className="h-4 w-4" />
                End Session
              </Button>
            )}
          </div>
        </div>
      </div>

      <main className="admin-main" style={{ maxWidth: '1200px', margin: '0 auto', padding: mainPadding, backgroundColor: '#f8fafc', flex: 1, width: '100%' }}>

        {showLeaderboard ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <MainLeaderboard gameMode={adminGameMode} sessionName={sessionName} />
            <div style={{ position: "fixed", left: "1rem", bottom: "1rem", zIndex: 40 }}>
              <Button
                onClick={() => setShowLeaderboard(false)}
                style={{
                  backgroundColor: "#0f172a",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "0.5rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.45rem",
                  padding: "0.5rem 0.85rem",
                }}
              >
                <XCircle className="h-4 w-4" style={{ width: "1rem", height: "1rem" }} />
                Back to Main Screen
              </Button>
            </div>
          </div>
        ) : (
          /* Current Round Orders View */
          <div style={{ display: 'flex', flexDirection: 'column', gap: orderSectionGap }}>
            {/* Order Cards - Wrapped and centered */}
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: orderCardsGap,
              alignItems: 'stretch',
              width: '100%',
              padding: '0',
              boxSizing: 'border-box'
            }}>
              {currentRoundOrders.map((order, index) => {
                const isPremium = order.id === 'P1' || order.id === 'P2' || order.id === 'P3'
                return (
                  <Card 
                    key={order.id} 
                    style={{ 
                      width: '100%',
                      minWidth: '200px',
                      maxWidth: '220px',
                      flex: '1 1 200px',
                      minHeight: orderCardHeight,
                      backgroundColor: isPremium ? '#ffffff' : '#ffffff',
                      border: isPremium ? '2px solid #fbbf24' : '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      boxShadow: isPremium ? '0 4px 6px -1px rgba(0, 0, 0, 0.1)' : '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
                      background: isPremium ? 'linear-gradient(135deg, #fef3c7 0%, #fde68a 50%, #fcd34d 100%)' : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'visible'
                    }}
                  >
                    <CardHeader style={{ padding: '1rem', paddingBottom: '0.75rem', minHeight: '6.25rem' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.5rem', gap: '0.5rem', width: '100%', minWidth: 0 }}>
                        <CardTitle style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', flex: 1, minWidth: 0, lineHeight: '1.3', minHeight: '3.9rem', maxHeight: '3.9rem', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>
                          {order.id}. {order.name}
                        </CardTitle>
                        <Badge style={{ backgroundColor: '#4ade80', color: '#ffffff', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', flexShrink: 0, alignSelf: 'flex-start', marginLeft: '0.25rem' }}>
                        {order.revenue} Cr
                      </Badge>
                    </div>
                  </CardHeader>
                    <CardContent style={{ padding: '0 1rem 1rem 1rem', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                        <CardDescription style={{ fontSize: '0.8rem', color: '#64748b', letterSpacing: '-0.02em', lineHeight: '1.4', minHeight: '3.5rem', maxHeight: '3.5rem', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>
                          {order.description}
                        </CardDescription>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: 'auto', minHeight: '4rem' }}>
                          <span style={{ fontSize: '0.875rem', fontWeight: '500', color: '#374151', letterSpacing: '-0.02em' }}>Requirements</span>
                          <Badge variant="outline" style={{ borderColor: '#d1d5db', color: '#6b7280', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', width: 'fit-content', borderRadius: '0.375rem', minHeight: '1.75rem', display: 'inline-flex', alignItems: 'center' }}>
                          {getRequirementDisplay(order)}
                        </Badge>
                      </div>
                    </div>
                      <div style={{ paddingTop: '0.75rem', borderTop: '1px solid #e5e7eb' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'nowrap' }}>
                          <span style={{ fontSize: '0.875rem', color: '#6b7280', letterSpacing: '-0.02em' }}>Min Bid: </span>
                          <span style={{ fontSize: '0.875rem', fontWeight: '600', color: '#374151', letterSpacing: '-0.02em' }}>{Math.ceil(order.min_bid)} Cr</span>
                    </div>
                      </div>
                      {/* Winner Display - Show for every order when round ends */}
                      {roundEnded && (() => {
                        const isUniverseGame = isLargeCohortGame(adminGameMode)
                        const winnersForOrder = winnersData.filter((w) => w.orderId === order.id)
                        const hasValidWinnerAcrossUniverses = winnersForOrder.some(
                          (winner) =>
                            winner.winnerTeam !== "No bids" &&
                            winner.winnerTeam !== "No eligible winner"
                        )

                        return (
                          <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid #e5e7eb', minHeight: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
                            {isUniverseGame ? (
                              !hasValidWinnerAcrossUniverses ? (
                                <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
                                  <Badge
                                    style={{
                                      backgroundColor: '#6b7280',
                                      color: '#ffffff',
                                      padding: '0.25rem 0.5rem',
                                      fontSize: '0.75rem',
                                      letterSpacing: '-0.02em',
                                      width: 'fit-content',
                                      display: 'inline-flex',
                                      justifyContent: 'center',
                                      textAlign: 'center'
                                    }}
                                  >
                                    No Winner
                                  </Badge>
                                </div>
                              ) : (
                                <span style={{ display: 'inline-block', width: '1px', height: '1px', opacity: 0 }} aria-hidden="true">.</span>
                              )
                            ) : (
                              (() => {
                                const winner = winnersForOrder[0]
                                const hasValidWinner =
                                  winner &&
                                  winner.winnerTeam !== "No bids" &&
                                  winner.winnerTeam !== "No eligible winner"

                                return (
                                  <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
                                    <Badge
                                      style={{
                                        backgroundColor: hasValidWinner ? '#00798c' : '#6b7280',
                                        color: '#ffffff',
                                        padding: '0.25rem 0.5rem',
                                        fontSize: '0.75rem',
                                        letterSpacing: '-0.02em',
                                        width: 'fit-content',
                                        maxWidth: '100%',
                                        display: 'inline-flex',
                                        justifyContent: 'center',
                                        textAlign: 'center'
                                      }}
                                    >
                                      {hasValidWinner ? `Winner: ${winner.winnerTeam}` : 'No Winner'}
                                    </Badge>
                                  </div>
                                )
                              })()
                            )}
                            <span style={{ fontSize: '0.75rem', color: '#475569', textAlign: 'center', letterSpacing: '-0.01em' }}>
                              Bidders: {bidderCountsByOrder[order.id] || 0}
                            </span>
                          </div>
                        )
                      })()}
                  </CardContent>
                </Card>
                )
              })}
            </div>

            {/* Team Status Box - Two Columns, Double Width of Order Card */}
            {teamsReadyStatus.length > 0 && (() => {
              const isUniverseGame = isLargeCohortGame(adminGameMode)
              const winnerOrdersByUniverseTeam = new Map<string, string[]>()
              if (isUniverseGame && roundEnded) {
                winnersData.forEach((winner) => {
                  const hasValidWinner =
                    winner.winnerTeam !== "No bids" &&
                    winner.winnerTeam !== "No eligible winner" &&
                    !!winner.universe
                  if (!hasValidWinner) return
                  const key = `${winner.universe}|${winner.winnerTeam}`
                  const existing = winnerOrdersByUniverseTeam.get(key) || []
                  winnerOrdersByUniverseTeam.set(key, [...existing, winner.orderId])
                })
              }
              
              // Group teams by universe for universe games
              const teamsByUniverse: Record<string, typeof teamsReadyStatus> = {}
              if (isUniverseGame) {
                teamsReadyStatus.forEach(team => {
                  const universe = team.universe || "Unassigned"
                  if (!teamsByUniverse[universe]) {
                    teamsByUniverse[universe] = []
                  }
                  teamsByUniverse[universe].push(team)
                })
                
                // Sort universes (A, B, C, etc.)
                const sortedUniverses = Object.keys(teamsByUniverse).sort((a, b) => {
                  if (a === "Unassigned") return 1
                  if (b === "Unassigned") return -1
                  return a.localeCompare(b)
                })
                
                return (
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: teamStatusMarginTop }}>
                    <Card style={{
                      width: 'min(100%, 62rem)',
                      maxWidth: '62rem',
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)'
                    }}>
                      <CardHeader style={{ padding: '1rem' }}>
                        <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', textAlign: 'center' }}>
                          Team Status
                        </CardTitle>
                      </CardHeader>
                      <CardContent style={{ padding: '0 1rem 1rem 1rem' }}>
                        <div style={{ display: 'flex', flexWrap: 'nowrap', gap: '1rem', justifyContent: 'center', alignItems: 'stretch', overflowX: 'auto' }}>
                          {sortedUniverses.map((universe) => (
                            <div
                              key={universe}
                              style={{
                                backgroundColor: '#f1f5f9',
                                borderRadius: '0.5rem',
                                padding: '1rem',
                                minWidth: '180px',
                                flex: '1 1 0'
                              }}
                            >
                              <div style={{ fontSize: '0.875rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.75rem', textAlign: 'center' }}>
                                {getUniverseDisplay(universe)}
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                {teamsByUniverse[universe].map((team, index) => (
                                  <div
                                    key={team.team_id}
                                    style={{
                                      fontSize: '0.875rem',
                                      letterSpacing: '-0.02em',
                                      width: '100%',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: '0.35rem',
                                      position: 'relative',
                                      minHeight: '1.4rem'
                                    }}
                                  >
                                    {(() => {
                                      const wonOrderCodes = winnerOrdersByUniverseTeam.get(`${universe}|${team.team_name}`) || []
                                      return (
                                        <>
                                    <span style={{
                                          color: getStrategyNameColor(team.strategy_profile),
                                          fontWeight: 700,
                                          textAlign: 'center'
                                    }}>
                                      {index + 1}. {team.team_name}
                                      {!roundEnded && team.is_ready ? " 👍" : ""}
                                    </span>
                                          <div
                                            style={{
                                              minWidth: '3.25rem',
                                              display: 'flex',
                                              justifyContent: 'center',
                                              flexWrap: 'wrap',
                                              gap: '0.2rem',
                                              marginLeft: wonOrderCodes.length > 0 ? '0.35rem' : 0,
                                            }}
                                          >
                                            {wonOrderCodes.map((code) => (
                                              <span
                                                key={`${team.team_id}-${code}`}
                                                style={{
                                                  backgroundColor: '#fef3c7',
                                                  color: '#92400e',
                                                  border: '1px solid #fcd34d',
                                                  borderRadius: '9999px',
                                                  padding: '0.08rem 0.38rem',
                                                  fontSize: '0.68rem',
                                                  fontWeight: 700,
                                                  lineHeight: 1.2
                                                }}
                                              >
                                                {code}
                                              </span>
                                            ))}
                                          </div>
                                        </>
                                      )
                                    })()}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )
              } else {
                // Non-universe games: show in two columns as before
                return (
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: teamStatusMarginTop }}>
                    <Card style={{
                      width: 'calc(40% - 0.3rem)',
                      maxWidth: 'none',
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)'
                    }}>
                      <CardHeader style={{ padding: '1rem' }}>
                        <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', textAlign: 'center' }}>
                          Team Status
                        </CardTitle>
                      </CardHeader>
                      <CardContent style={{ padding: '0 1rem 1rem 1rem' }}>
                        <div style={{ display: 'flex', width: '100%' }}>
                          {/* First Half - Left Column */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: '1', alignItems: 'center' }}>
                            {teamsReadyStatus.slice(0, Math.ceil(teamsReadyStatus.length / 2)).map((team, index) => (
                              <div key={team.team_id} style={{ fontSize: '0.875rem', letterSpacing: '-0.02em', textAlign: 'center', width: '100%' }}>
                                <span style={{
                                  color: getStrategyNameColor(team.strategy_profile),
                                  fontWeight: 700
                                }}>
                                  {index + 1}. {team.team_name}
                                  {!roundEnded && team.is_ready ? " 👍" : ""}
                                </span>
                              </div>
                            ))}
                          </div>
                          {/* Second Half - Right Column */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: '1', alignItems: 'center' }}>
                            {teamsReadyStatus.slice(Math.ceil(teamsReadyStatus.length / 2)).map((team, index) => (
                              <div key={team.team_id} style={{ fontSize: '0.875rem', letterSpacing: '-0.02em', textAlign: 'center', width: '100%' }}>
                                <span style={{
                                  color: getStrategyNameColor(team.strategy_profile),
                                  fontWeight: 700
                                }}>
                                  {Math.ceil(teamsReadyStatus.length / 2) + index + 1}. {team.team_name}
                                  {!roundEnded && team.is_ready ? " 👍" : ""}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )
              }
            })()}

            {currentRoundOrders.length === 0 && (
              <Card>
                <CardContent style={{ padding: '3rem', textAlign: 'center' }}>
                  <p style={{ color: '#64748b', letterSpacing: '-0.02em' }}>No orders available for this round.</p>
                </CardContent>
              </Card>
            )}
          </div>
        )}

      </main>

      {/* Footer Controls */}
      <footer style={{ backgroundColor: '#ffffff', padding: footerPadding, borderTop: '1px solid #e2e8f0' }}>
        {isRoundOneStartAction && (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.75rem' }}>
            <div
              className="pre-round-info-box"
              style={{
                backgroundColor: '#0f172a',
                color: '#ffffff',
                border: '1px solid #334155',
                borderRadius: '0.65rem',
                padding: '0.5rem 0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                boxShadow: '0 8px 18px rgba(15, 23, 42, 0.24)',
                width: 'fit-content',
                maxWidth: 'calc(100vw - 1.5rem)'
              }}
            >
              <span className="pre-round-info-text" style={{ fontSize: '0.82rem', fontWeight: 500, letterSpacing: '-0.01em', lineHeight: 1.4 }}>
                Till Round 1 starts, players can discover the investments and customer orders, and practice with the buttons!
              </span>
            </div>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', maxWidth: '1200px', margin: '0 auto', flexWrap: 'wrap' }}>
          {isRoundOneStartAction ? (
            <Button
              onClick={handleEndPracticeRound}
              style={{
                backgroundColor: '#f472b6',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.5rem',
                padding: '0.5rem 1.5rem',
                fontSize: '0.875rem',
                fontWeight: '500',
                cursor: 'pointer',
                letterSpacing: '-0.02em',
                width: '180px',
                height: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <Clock className="h-4 w-4" />
              End Practice Round
            </Button>
          ) : roundStarted && !roundEnded && (
            <Button
              onClick={handleEndRoundEarly}
              style={{
                backgroundColor: '#f472b6',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.5rem',
                padding: '0.5rem 1.5rem',
                fontSize: '0.875rem',
                fontWeight: '500',
                cursor: 'pointer',
                letterSpacing: '-0.02em',
                width: '180px',
                height: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <Clock className="h-4 w-4" />
              End Round
            </Button>
          )}
          {roundEnded && currentRound === getGameLength(adminGameMode) ? (
            <Button
              onClick={handleEndSession}
              style={{
                backgroundColor: '#dc2626',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.5rem',
                padding: '0.5rem 1.5rem',
                fontSize: '0.875rem',
                fontWeight: '500',
                cursor: 'pointer',
                letterSpacing: '-0.02em',
                width: '180px',
                height: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <X className="h-4 w-4" />
              End Session
            </Button>
          ) : ((isPracticeRoundEnded || (((!roundStarted && !roundEnded) || (roundEnded && winnersData.length > 0)) && !isRoundOneStartAction)) && (
            <Button
              onClick={isPracticeRoundEnded ? handleStartRound : handleNextRound}
              style={{
                backgroundColor: '#16a34a',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.5rem',
                padding: '0.5rem 1.5rem',
                fontSize: '0.875rem',
                fontWeight: '500',
                cursor: 'pointer',
                letterSpacing: '-0.02em',
                width: '180px',
                height: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <Play className="h-4 w-4" />
              {isPracticeRoundEnded ? "Start Session" : (isRoundOneStartAction ? "Start Round 1" : "Next Round")}
            </Button>
          ))}
        </div>
      </footer>

      {/* Confirmation Modal */}
      {showConfirmModal && confirmModalConfig && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            <CardHeader style={{ padding: '0 0 12px 0' }}>
              <CardTitle style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>
                {confirmModalConfig.title}
              </CardTitle>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.75', whiteSpace: 'pre-line', margin: 0 }}>
                {confirmModalConfig.message}
              </p>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <Button
                onClick={() => {
                  setShowConfirmModal(false)
                  setConfirmModalConfig(null)
                }}
                variant="outline"
                style={{ backgroundColor: '#ffffff', color: '#374151', border: '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                Cancel
              </Button>
              {confirmModalConfig.onMiddleAction && confirmModalConfig.middleActionLabel && (
                <Button
                  onClick={confirmModalConfig.onMiddleAction}
                  style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
                >
                  {confirmModalConfig.middleActionLabel}
                </Button>
              )}
              <Button
                onClick={confirmModalConfig.onConfirm}
                style={{ backgroundColor: '#059669', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                Confirm
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Alert Modal */}
      {showAlertModal && alertModalConfig && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            <CardHeader style={{ padding: '0 0 12px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle className="h-5 w-5" style={{ color: '#f59e0b', width: '1.25rem', height: '1.25rem' }} />
                <CardTitle style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>
                  {alertModalConfig.title}
                </CardTitle>
              </div>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.75', whiteSpace: 'pre-line', margin: 0 }}>
                {alertModalConfig.message}
              </p>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                onClick={() => {
                  setShowAlertModal(false)
                  setAlertModalConfig(null)
                }}
                style={{ backgroundColor: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                OK
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}
      <style jsx global>{`
        .pre-round-info-box {
          width: fit-content;
          max-width: calc(100vw - 1.5rem);
        }

        .pre-round-info-text {
          white-space: nowrap;
        }

        @media (max-width: 768px) {
          .pre-round-info-box {
            width: calc(100vw - 1rem) !important;
            max-width: calc(100vw - 1rem) !important;
          }

          .pre-round-info-text {
            white-space: normal !important;
          }

          .admin-main {
            padding: 1rem 0.75rem !important;
          }

          .admin-top-actions {
            flex-wrap: wrap !important;
            gap: 0.625rem !important;
            margin-bottom: 1.25rem !important;
          }

          .admin-top-action-btn {
            flex: 1 1 145px !important;
            max-width: 180px !important;
            min-width: 145px !important;
            width: auto !important;
            font-size: 0.875rem !important;
            line-height: 1.15 !important;
            text-align: center !important;
            white-space: normal !important;
            word-break: keep-all !important;
            overflow-wrap: normal !important;
            hyphens: none !important;
            padding: 0.5rem 0.75rem !important;
          }
        }

        @media (max-width: 420px) {
          .admin-top-actions {
            display: grid !important;
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            width: 100% !important;
          }

          .admin-top-action-btn {
            max-width: 100% !important;
            min-width: 0 !important;
            font-size: 0.8rem !important;
            padding: 0.45rem 0.5rem !important;
          }
        }
      `}</style>
    </div>
  )
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="text-center">
            <RefreshCw className="h-8 w-8 animate-spin text-emerald-600 mx-auto mb-4" />
            <p className="text-slate-600">Loading admin data...</p>
          </div>
        </div>
      }
    >
      <AdminPageContent />
    </Suspense>
  )
}


