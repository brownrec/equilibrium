"use client"

import { Suspense, useState, useEffect, useMemo, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Image from "next/image"
import { Trophy, RefreshCw, Eye, EyeOff, Play, Clock, CheckCircle, Settings, BarChart3, X, XCircle, AlertCircle, Gamepad2, ArrowLeft, Menu, Mail } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams, getGameState, updateGameState, patchGameState, getAllWonOrders, getAllTeamsReadyStatus, getSessionTeamsLite, resetSessionTeamsForRoundStart, getSurveyPreferences, getSurveySessionRegistration, markSurveySessionEnded, sortTeamsByEco, getTeamStrategyProfile } from "@/lib/team-operations"
import { TeamData } from "@/lib/team-operations"
import { Order, getRequirementDisplay } from "@/lib/game-utils"
import {
  GreenwashingAudit,
  advanceToRound,
  applyGreenwashingAudit,
  clearEngineStateForOfficialStart,
  prepareGreenwashingAudit,
  settleRound,
} from "@/lib/round-engine"
import ordersData from "@/data/orders.json"
import scenariosData from "@/data/scenarios.json"
import {
  getGameLength,
  shouldShowPremiumOrder,
  getScenarioRound,
  isLargeCohortGame,
  getUniverseDisplay,
  getOrderScaleForTeamCount,
  isLongGame,
} from "@/lib/game-mode-utils"
import {
  scaleBadgeTargetScore,
  scaleGreenwashingPenalty,
  scaleOrderByDifficulty,
  scaleRewardCredits,
} from "@/lib/balance-config"
import { normalizeStrategyProfile, STRATEGY_COLORS } from "@/lib/debrief-operations"
import MainLeaderboard from "@/components/debrief/MainLeaderboard"
import { supabase } from "@/lib/supabase"
import { getCountdownRemainingSeconds, synthesizeEndsAtFromRemaining } from "@/lib/sync-utils"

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
  const [lastMinuteEndsAt, setLastMinuteEndsAt] = useState<string | null>(null)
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
  const [greenwashingAudit, setGreenwashingAudit] = useState<GreenwashingAudit | null>(null)
  const [applyingGreenwashing, setApplyingGreenwashing] = useState(false)
  const [pendingNextRound, setPendingNextRound] = useState<number | null>(null) // Store next round number when showing popup
  const [showRoundNewsFlash, setShowRoundNewsFlash] = useState(false)
  const [pendingRoundNewsFlash, setPendingRoundNewsFlash] = useState<number | null>(null)
  const [roundNewsFlashConfig, setRoundNewsFlashConfig] = useState<{ title: string; message: string; iconType: "warning" | "flash" } | null>(null)
  const [sessionName, setSessionName] = useState<string | null>(null)
  const [teamsReadyStatus, setTeamsReadyStatus] = useState<Array<{ team_id: string; team_name: string; is_ready: boolean; universe?: string | null; strategy_profile?: string | null }>>([])
  const [winnersCalculatedForRound, setWinnersCalculatedForRound] = useState<number | null>(null)
  // Round whose calculation failed: stops the automatic retry loop and shows a retry button.
  const [settleFailedRound, setSettleFailedRound] = useState<number | null>(null)
  const [advancingRound, setAdvancingRound] = useState(false)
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
  const settlingRef = useRef(false)
  const advancingRef = useRef(false)
  const readyRefreshTimerRef = useRef<number | null>(null)
  const readyRefreshForceRef = useRef(false)
  const wonOrdersRefreshTimerRef = useRef<number | null>(null)
  const sessionTeamsCacheRef = useRef<{ at: number; teams: TeamData[] }>({ at: 0, teams: [] })
  const READY_TEAMS_CACHE_TTL_MS = 20000
  const READY_STATUS_FALLBACK_POLL_MS = 12000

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
    lastMinuteEndsAtValue: string | null,
    lastMinuteRemainingSeconds: number | null
  ): string => {
    const parsed = parseGamePhaseMeta(rawPhase)
    const nextMeta = {
      ...parsed.meta,
      phase: parsed.phase,
      lastMinuteEndsAt: lastMinuteEndsAtValue,
      lastMinuteRemainingSeconds,
    }
    return JSON.stringify(nextMeta)
  }

  const applyLastMinuteFromPhase = (rawPhase: string | null | undefined, roundIsEnded: boolean) => {
    if (roundIsEnded) {
      setLastMinuteEndsAt(null)
      setLastMinuteCountdown(null)
      return
    }
    const parsedPhase = parseGamePhaseMeta(rawPhase)
    const endsAt =
      parsedPhase.lastMinuteEndsAt ||
      synthesizeEndsAtFromRemaining(parsedPhase.lastMinuteRemainingSeconds)
    if (!endsAt) {
      setLastMinuteEndsAt(null)
      setLastMinuteCountdown(null)
      return
    }
    const remaining = getCountdownRemainingSeconds(endsAt, parsedPhase.lastMinuteRemainingSeconds)
    setLastMinuteEndsAt(endsAt)
    setLastMinuteCountdown(remaining !== null && remaining > 0 ? remaining : null)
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
        applyLastMinuteFromPhase(gameState.game_phase, !!gameState.round_ended)
      }
    } catch (error) {
      console.error("Error loading admin data:", error)
    } finally {
      setLoading(false)
    }
  }

  // One write path for the facilitator's round controls. With a known session the
  // write is atomic and touches only the named columns, so it cannot undo a change
  // made a moment earlier by the round settlement (or by a second facilitator tab).
  const writeGameState = async (
    updates: { current_round?: number; round_ended?: boolean; round_start_time?: string | null },
    lastMinuteEndsAtValue: string | null,
    lastMinuteRemainingSeconds: number | null
  ): Promise<boolean> => {
    const activeSession = sessionName || scopedSessionFromUrl || undefined
    if (activeSession) {
      const saved = await patchGameState(activeSession, updates, {
        lastMinuteEndsAt: lastMinuteEndsAtValue,
        lastMinuteRemainingSeconds,
      })
      if (saved) return true
    }
    // No session in the address (old link) or the atomic write failed: previous behaviour.
    const latestState = await getGameState(activeSession)
    return updateGameState(
      {
        ...updates,
        game_phase: buildGamePhaseWithLastMinute(latestState?.game_phase, lastMinuteEndsAtValue, lastMinuteRemainingSeconds),
      },
      activeSession
    )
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
        // Practice-round payouts, loans and scenario markers must not carry into the official game.
        await clearEngineStateForOfficialStart(sessionName)
      } catch (error) {
        console.warn("Round 1 reset threw an error. Starting round anyway.", error)
      }
    }

    const now = new Date().toISOString()
    await writeGameState({ round_start_time: now, round_ended: false }, null, null)
    setRoundStarted(true)
    setRoundEnded(false)
    setHasRoundOneStarted(true)
    setAllTeamsReady(false)
    setShowAllReadyNotification(false)
    setBidderCountsByOrder({})
    setWinnersData([])
    setWinnersCalculatedForRound(null)
    setSettleFailedRound(null)
  }

  // Calculate winners and apply every end-of-round settlement.
  // All of it runs in lib/round-engine.ts and is safe to repeat: reloading this screen,
  // a second facilitator tab or a retry never pays a team twice.
  const handleCalculateWinners = async () => {
    const activeSession = sessionName || scopedSessionFromUrl || undefined
    if (!activeSession || settlingRef.current) return
    settlingRef.current = true
    setCalculatingWinners(true)
    const roundToSettle = currentRound

    try {
      const runSettlement = () =>
        settleRound({
          sessionName: activeSession,
          gameMode: adminGameMode,
          difficulty: adminDifficulty,
          round: roundToSettle,
        })

      let result = await runSettlement()
      // The round-ended flag can take a moment to become visible right after it is written.
      for (let attempt = 0; result.status === "not_ended" && attempt < 4; attempt += 1) {
        await wait(300 + attempt * 200)
        result = await runSettlement()
      }
      if (result.status === "not_ended") return

      // Something could not be saved: run it again. Steps already applied are skipped.
      for (let attempt = 0; attempt < 2 && (result.status === "error" || result.issues.length > 0); attempt += 1) {
        await wait(1200)
        result = await runSettlement()
      }

      if (result.status === "error" || result.status === "busy") {
        setSettleFailedRound(roundToSettle)
        setAlertModalConfig({
          title: "Round calculation incomplete",
          message: `${result.issues.join("\n") || "The round could not be calculated."}\n\nNothing was paid twice. Press "Retry calculation" to finish.`,
        })
        setShowAlertModal(true)
        return
      }

      const scopedTeamIds = new Set(
        result.teams
          .filter((team) => selectedUniverse === "all" || team.universe === selectedUniverse)
          .map((team) => team.id)
      )
      const bidderCounts: Record<string, number> = {}
      result.bids.forEach((bid) => {
        if (!scopedTeamIds.has(bid.team_id)) return
        bidderCounts[bid.order_id] = (bidderCounts[bid.order_id] || 0) + 1
      })
      setBidderCountsByOrder(bidderCounts)

      setRoundEnded(true)
      setRoundStarted(false)
      setWinnersData(
        result.winners.map((winner) => ({
          orderId: winner.orderId,
          orderName: winner.orderName,
          winnerTeam: winner.winnerTeam,
          bidAmount: winner.bidAmount,
          universe: winner.universe,
        }))
      )
      setWinnersCalculatedForRound(roundToSettle)
      setTeams(sortTeamsByEco(result.teams))

      // Refresh won orders so a premium order that was won disappears from later rounds.
      const wonOrdersData = await getAllWonOrders(activeSession)
      setAllWonOrders(new Set(wonOrdersData.map((won) => won.order_id)))

      if (result.issues.length > 0) {
        setSettleFailedRound(roundToSettle)
        setAlertModalConfig({
          title: "Round calculation incomplete",
          message: `${result.issues.slice(0, 8).join("\n")}\n\nNothing was paid twice. Press "Retry calculation" to finish the missing steps before the next round.`,
        })
        setShowAlertModal(true)
      } else {
        setSettleFailedRound(null)
      }
    } catch (error) {
      console.error("Error calculating winners:", error)
      setSettleFailedRound(roundToSettle)
      setAlertModalConfig({
        title: "Error",
        message: 'Error calculating winners. Nothing was paid twice. Press "Retry calculation".',
      })
      setShowAlertModal(true)
    } finally {
      settlingRef.current = false
      setCalculatingWinners(false)
    }
  }

  // Team changes arrive in bursts (round end, round income). Refresh once per burst.
  const scheduleReadyStatusRefresh = (forceTeamsRefresh: boolean) => {
    if (typeof window === "undefined") return
    readyRefreshForceRef.current = readyRefreshForceRef.current || forceTeamsRefresh
    if (readyRefreshTimerRef.current !== null) return
    readyRefreshTimerRef.current = window.setTimeout(() => {
      readyRefreshTimerRef.current = null
      const force = readyRefreshForceRef.current
      readyRefreshForceRef.current = false
      void loadTeamsReadyStatus(force)
    }, 1200)
  }

  // Load teams ready status
  const loadTeamsReadyStatus = async (forceTeamsRefresh = false) => {
    if (!sessionName) {
      setTeamsReadyStatus([])
      setAllTeamsReady(false)
      setShowAllReadyNotification(false)
      return
    }
    
    try {
      const nowMs = Date.now()
      const cache = sessionTeamsCacheRef.current
      const shouldRefreshTeams =
        forceTeamsRefresh ||
        cache.teams.length === 0 ||
        nowMs - cache.at >= READY_TEAMS_CACHE_TTL_MS

      let allTeamsData = cache.teams
      if (shouldRefreshTeams) {
        // Lite fetch avoids the extra getGameState verification on every ready poll.
        allTeamsData = await getSessionTeamsLite(sessionName)
        sessionTeamsCacheRef.current = { at: nowMs, teams: allTeamsData }
      }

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
      void loadTeamsReadyStatus(true)
      const interval = setInterval(() => {
        if (typeof document !== "undefined" && document.hidden) return
        void loadTeamsReadyStatus(false)
      }, READY_STATUS_FALLBACK_POLL_MS)
      return () => clearInterval(interval)
    } else {
      sessionTeamsCacheRef.current = { at: 0, teams: [] }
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
          applyLastMinuteFromPhase(latestState.game_phase, !!latestState.round_ended)
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "team_ready_status" },
        () => {
          scheduleReadyStatusRefresh(false)
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "teams" },
        (payload) => {
          const row = (payload.new || payload.old) as any
          if (!row) return
          if (String(row.session_name || "").trim() !== activeSession) return
          scheduleReadyStatusRefresh(true)
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "team_won_orders" },
        () => {
          if (wonOrdersRefreshTimerRef.current !== null) return
          wonOrdersRefreshTimerRef.current = window.setTimeout(async () => {
            wonOrdersRefreshTimerRef.current = null
            const wonOrdersData = await getAllWonOrders(activeSession)
            setAllWonOrders(new Set(wonOrdersData.map((won) => won.order_id)))
          }, 1500)
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
      if (readyRefreshTimerRef.current !== null) {
        window.clearTimeout(readyRefreshTimerRef.current)
        readyRefreshTimerRef.current = null
      }
      if (wonOrdersRefreshTimerRef.current !== null) {
        window.clearTimeout(wonOrdersRefreshTimerRef.current)
        wonOrdersRefreshTimerRef.current = null
      }
    }
  }, [sessionName, scopedSessionFromUrl, currentRound, adminGameMode, roundStarted, roundEnded])

  // Automatically calculate winners when round ends
  useEffect(() => {
    const activeSessionName = sessionName || scopedSessionFromUrl
    if (
      !loading &&
      roundEnded &&
      !calculatingWinners &&
      activeSessionName &&
      winnersCalculatedForRound !== currentRound &&
      settleFailedRound !== currentRound
    ) {
      void handleCalculateWinners()
    }
  }, [loading, roundEnded, calculatingWinners, sessionName, scopedSessionFromUrl, winnersCalculatedForRound, settleFailedRound, currentRound])

  const endRoundNow = async () => {
    if (endingRoundRef.current) return
    endingRoundRef.current = true
    try {
      // Practice round: clear the start marker. Official rounds keep their start time.
      await writeGameState(
        currentRound === 1 && !hasRoundOneStarted ? { round_ended: true, round_start_time: null } : { round_ended: true },
        null,
        null
      )
      setRoundEnded(true)
      setRoundStarted(false)
      setLastMinuteEndsAt(null)
      setLastMinuteCountdown(null)
      await handleCalculateWinners()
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
          const endsAt = new Date(Date.now() + 60 * 1000).toISOString()
          // Write once: absolute end timestamp. Clients tick locally from this.
          await writeGameState({}, endsAt, 60)
          setLastMinuteEndsAt(endsAt)
          setLastMinuteCountdown(60)
        })()
        setShowConfirmModal(false)
        setConfirmModalConfig(null)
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
        // Clear stale practice start marker so "Start Session" always starts official Round 1.
        await writeGameState({ current_round: 1, round_ended: true, round_start_time: null }, null, null)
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
        const contradictory: string[] = Array.isArray(scenario3?.effects?.contradictoryInvestments)
          ? scenario3.effects.contradictoryInvestments.map((id: unknown) => String(id))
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

        const auditSession = sessionName || scopedSessionFromUrl
        if (!auditSession) throw new Error("No active session for the greenwashing audit.")
        const assignments = await prepareGreenwashingAudit({
          sessionName: auditSession,
          contradictoryInvestments: contradictory,
        })
        setGreenwashingAudit(assignments)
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
      // Final round: the end-of-game settlement already ran when the round ended.
      setAlertModalConfig({
        title: "Game Complete",
        message: "Game complete! All rounds finished and the final results have been processed."
      })
      setShowAlertModal(true)
    }
  }

  // Actually advance to the next round (called after greenwashing popup is closed).
  // Round income is paid first (exactly once per team), then the round opens.
  const actuallyAdvanceRound = async (nextRound: number) => {
    if (advancingRef.current) return
    advancingRef.current = true
    setAdvancingRound(true)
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

      const result = await advanceToRound({
        sessionName: activeSessionName,
        gameMode: adminGameMode,
        difficulty: adminDifficulty,
        nextRound,
      })

      if (!result.ok) {
        setAlertModalConfig({
          title: "Round not started",
          message: `${result.issues.join("\n") || "The next round could not be started."}\n\nPress "Next Round" again. Income already paid is not paid twice.`,
        })
        setShowAlertModal(true)
        return
      }

      setCurrentRound(nextRound)
      setRoundEnded(false)
      setRoundStarted(true)
      setLastMinuteCountdown(null)
      setLastMinuteEndsAt(null)
      setWinnersData([])
      setWinnersCalculatedForRound(null)
      setSettleFailedRound(null)
      setBidderCountsByOrder({})
      setAllTeamsReady(false)
      setShowAllReadyNotification(false)

      if (result.issues.length > 0) {
        setAlertModalConfig({
          title: "Round started with warnings",
          message: `${result.issues.slice(0, 8).join("\n")}\n\nPlease check the listed teams.`,
        })
        setShowAlertModal(true)
      }

      // Reload teams data (but preserve the currentRound we just set)
      try {
        const teamsData = await getAllTeams(undefined, undefined, activeSessionName)
        setTeams(sortTeamsByEco(teamsData))
      } catch (error) {
        console.error("Error loading teams:", error)
      }
    } catch (error) {
      console.error("Error in actuallyAdvanceRound:", error)
      setAlertModalConfig({
        title: "Error",
        message: `Error advancing to next round: ${error instanceof Error ? error.message : "Unknown error"}. Press "Next Round" again.`,
      })
      setShowAlertModal(true)
    } finally {
      advancingRef.current = false
      setAdvancingRound(false)
    }
  }

  // Apply the Round-6 audit (penalty + threat/incentive groups), then start the round.
  const confirmGreenwashingAudit = async () => {
    if (applyingGreenwashing) return
    setApplyingGreenwashing(true)
    try {
      const auditSession = sessionName || scopedSessionFromUrl
      const scenario3 = (scenariosData as any[]).find((s: any) => s.id === "3")
      if (auditSession && greenwashingAudit) {
        const issues = await applyGreenwashingAudit({
          sessionName: auditSession,
          audit: greenwashingAudit,
          penaltyPoints: greenwashingPenaltyPoints,
          round: pendingNextRound ?? (scenario3 ? getScenarioRound(scenario3, adminGameMode) : 6),
        })
        if (issues.length > 0) {
          setAlertModalConfig({
            title: "Audit not fully applied",
            message: `${issues.slice(0, 8).join("\n")}\n\nPlease press the button again.`,
          })
          setShowAlertModal(true)
          return
        }
      }
      setShowGreenwashingPopup(false)
      setGreenwashingAudit(null)
      setGreenwashingPenalizedTeams([])
      setGreenwashingThreatenedTeams([])
      setGreenwashingIncentivizedTeams([])
      if (pendingNextRound) {
        await actuallyAdvanceRound(pendingNextRound)
        setPendingNextRound(null)
      }
    } finally {
      setApplyingGreenwashing(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Final-minute countdown ticks locally from absolute endsAt (no per-second DB writes).
  useEffect(() => {
    if (!roundStarted || roundEnded || !lastMinuteEndsAt) {
      if (!lastMinuteEndsAt) setLastMinuteCountdown(null)
      return
    }

    const tick = () => {
      const remaining = getCountdownRemainingSeconds(lastMinuteEndsAt, null)
      if (remaining === null) {
        setLastMinuteCountdown(null)
        return
      }
      if (remaining <= 0) {
        setLastMinuteCountdown(null)
        setLastMinuteEndsAt(null)
        void endRoundNow()
        return
      }
      setLastMinuteCountdown(remaining)
    }

    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [lastMinuteEndsAt, roundStarted, roundEnded, sessionName, scopedSessionFromUrl])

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
              onClick={() => { void confirmGreenwashingAudit() }}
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
                onClick={() => { void confirmGreenwashingAudit() }}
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
              onClick={() =>
                router.push(sessionName ? `/admin/debrief?session=${encodeURIComponent(sessionName)}` : "/admin/debrief")
              }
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
          {roundEnded && settleFailedRound === currentRound && (
            <Button
              onClick={() => {
                setSettleFailedRound(null)
              }}
              disabled={calculatingWinners}
              style={{
                backgroundColor: '#d97706',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.5rem',
                padding: '0.5rem 1.5rem',
                fontSize: '0.875rem',
                fontWeight: '500',
                cursor: 'pointer',
                letterSpacing: '-0.02em',
                width: '200px',
                height: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <RefreshCw className="h-4 w-4" />
              Retry calculation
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
              disabled={advancingRound || calculatingWinners}
              style={{
                opacity: advancingRound || calculatingWinners ? 0.6 : 1,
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


