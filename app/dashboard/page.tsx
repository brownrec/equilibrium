"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Leaf, Droplet, Users, RefreshCw, Coins, CheckCircle2, XCircle, Briefcase, Trophy, DollarSign, Star, AlertCircle, ClipboardList, Mail } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { getBalancedScenarioRoleAssignments } from "@/lib/debrief-operations"
import { Order, Investment, Bid, calculateOrderWinner, getBidEligibilityFailureReason, getRequirementDisplay, isBidEligible } from "@/lib/game-utils"
import ordersData from "@/data/orders.json"
import investmentsData from "@/data/investments.json"
import {
  getGameLength,
  shouldShowInvestment,
  shouldShowPremiumOrder,
  getScenarioRound,
  getScenarioAffectedRounds,
  getScenarioTeamDistribution,
  getRewardRound,
  isLargeCohortGame,
  getOrderScaleForTeamCount,
  getScenarioCollectiveActionTargetCredits,
  getRewardPoolConfigForTeamCount,
} from "@/lib/game-mode-utils"
import {
  getLoanTermsForDifficulty,
  getOrderPayoutCredits,
  getRoundIncomeForDifficulty,
  getStartingCreditsForDifficulty,
  scaleCollectiveBonusPoints,
  scaleCollectiveTarget,
  scaleInvestmentByDifficulty,
  scaleOrderByDifficulty,
  scaleRewardCredits,
} from "@/lib/balance-config"
import {
  loadTeamData,
  updateTeamStats,
  purchaseInvestment,
  removeInvestment,
  getPurchasedInvestments,
  submitBid,
  getTeamBids,
  recordWonOrder,
  getGameState,
  getSurveyPreferences,
  updateGameState,
  getAllBidsForRound,
  getAllTeams,
  getTeamWonOrders,
  getAllWonOrders,
  getBadgePathStatus,
  setTeamStrategyProfile,
  submitContribution,
  getTeamContribution,
  getAllContributions,
  processCollectiveAction,
  markTeamReady,
  getTeamReadyStatus,
  TeamData,
} from "@/lib/team-operations"

export default function DashboardPage() {
  const MAX_BIDS_PER_ROUND = 2
  const router = useRouter()
  const isDemoMode = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1"
  const PRE_SURVEY_LINK =
    "https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=DJWFoCVM1USUWrhS-kSiId024nW1dVNNtn2lJthRDE1URTYwUk1XWVNZUVpRWjhCMUJRR0dDVlQwVS4u"
  const POST_SURVEY_LINK =
    "https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=DJWFoCVM1USUWrhS-kSiId024nW1dVNNtn2lJthRDE1UQ1dDS0dBUUxIWjkzT0o5UUhVME1TR0EwMS4u"
  const getScopedSessionName = () =>
    typeof window !== "undefined" ? (localStorage.getItem("sessionName") || "").trim() : ""
  
  // Team identification
  const [teamId, setTeamId] = useState<string | null>(null)
  const [teamName, setTeamName] = useState<string>("Team")
  const [loading, setLoading] = useState(true)
  const [sessionEndedForPlayer, setSessionEndedForPlayer] = useState(false)
  
  // Game State
  const [currentRound, setCurrentRound] = useState(1)
  const [credits, setCredits] = useState(20)
  const [ecoPoints, setEcoPoints] = useState(0)
  const [envPoints, setEnvPoints] = useState(0)
  const [socPoints, setSocPoints] = useState(0)
  
  // Game Data
  const [purchasedInvestments, setPurchasedInvestments] = useState<Set<string>>(new Set())
  const [submittedBids, setSubmittedBids] = useState<Record<string, number>>({}) // orderId -> bidAmount
  const [bidInputs, setBidInputs] = useState<Record<string, string>>({}) // orderId -> input value (string)
  const [wonOrders, setWonOrders] = useState<Set<string>>(new Set())
  const [allWonOrders, setAllWonOrders] = useState<Set<string>>(new Set()) // Track all won orders across all teams (for premium orders)
  const [roundEnded, setRoundEnded] = useState(false)
  const [showScenario, setShowScenario] = useState(false)
  const [currentScenario, setCurrentScenario] = useState<any>(null)
  const [activeScenarios, setActiveScenarios] = useState<any[]>([])
  const [scenariosShownForRound, setScenariosShownForRound] = useState<Set<number>>(new Set())
  const [environmentalLeaderboard, setEnvironmentalLeaderboard] = useState<TeamData[]>([])
  const scenariosShownRef = useRef<Set<number>>(new Set())
  const [contributionAmount, setContributionAmount] = useState<string>("")
  const [myContribution, setMyContribution] = useState<number | null>(null)
  const [totalContributions, setTotalContributions] = useState<number>(0)
  const [contributionProgress, setContributionProgress] = useState<Array<{ team_name: string; amount: number }>>([])
  const [showContributionModal, setShowContributionModal] = useState(false)
  const [showContributionResult, setShowContributionResult] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)
  const [hoverHintMessage, setHoverHintMessage] = useState<string | null>(null)
  const [temporaryActionMessage, setTemporaryActionMessage] = useState<string | null>(null)
  const temporaryActionTimeoutRef = useRef<number | null>(null)
  const [contributionResult, setContributionResult] = useState<{ targetReached: boolean; bonusAwarded: boolean } | null>(null)
  const [showContributionPrompt, setShowContributionPrompt] = useState(false)
  const [showRewardPoolResult, setShowRewardPoolResult] = useState(false)
  const [rewardPoolResult, setRewardPoolResult] = useState<{ rank: number; credits: number; score: number } | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [badgePathOptedIn, setBadgePathOptedIn] = useState(false)
  const [showBadgePathOptIn, setShowBadgePathOptIn] = useState(false)
  const [introStrategyChoice, setIntroStrategyChoice] = useState<"eco" | "sustainable" | "balanced" | null>(null)
  const [showReadyConfirmModal, setShowReadyConfirmModal] = useState(false)
  const [showSessionStartingPopup, setShowSessionStartingPopup] = useState(false)
  const sessionStartingPopupTimeoutRef = useRef<number | null>(null)
  const [badgePathOptInShownForRound, setBadgePathOptInShownForRound] = useState<number | null>(null)
  const previousRoundStartTimeRef = useRef<string | null>(null)
  const hasInitializedRoundStartTrackingRef = useRef(false)
  const allowBrowserHistoryLeaveRef = useRef(false)
  const [greenwashingBlocked, setGreenwashingBlocked] = useState(false) // Block D orders if penalized
  const [showInvestmentConfirm, setShowInvestmentConfirm] = useState(false)
  const [pendingInvestment, setPendingInvestment] = useState<Investment | null>(null)
  const [showBidConfirm, setShowBidConfirm] = useState(false)
  const [pendingBidOrder, setPendingBidOrder] = useState<Order | null>(null)
  const [pendingBidAmount, setPendingBidAmount] = useState<number | null>(null)
  const [pendingMinBid, setPendingMinBid] = useState<number>(0)
  const [showResults, setShowResults] = useState(false)
  const [roundResults, setRoundResults] = useState<Array<{
    orderId: string
    orderName: string
    bidAmount: number
    won: boolean
  }>>([])
  const [resultsCreditsBefore, setResultsCreditsBefore] = useState(0)
  const [resultsCreditsAfter, setResultsCreditsAfter] = useState(0)
  const [showPortfolio, setShowPortfolio] = useState(false)
  const [portfolioInvestments, setPortfolioInvestments] = useState<Investment[]>([])
  const [portfolioWonOrders, setPortfolioWonOrders] = useState<Array<{
    order: Order
    round: number
    revenue: number
  }>>([])
  const [isBankrupt, setIsBankrupt] = useState(false)
  const [showBankruptcy, setShowBankruptcy] = useState(false)
  const [gameDifficulty, setGameDifficulty] = useState<"educative" | "challenging">("educative")
  const [investmentsPurchasedThisRound, setInvestmentsPurchasedThisRound] = useState(0)
  const [cancellableInvestmentIds, setCancellableInvestmentIds] = useState<Set<string>>(new Set())
  const [activeTab, setActiveTab] = useState("investments")
  const [showInfoMode, setShowInfoMode] = useState(false)
  const [teamCountInScope, setTeamCountInScope] = useState(10)
  const [roundLive, setRoundLive] = useState(false)
  const [lastMinuteCountdown, setLastMinuteCountdown] = useState<number | null>(null)
  const [isMobileLandscape, setIsMobileLandscape] = useState(false)
  const [surveyOptedIn, setSurveyOptedIn] = useState(false)
  const [showRoundZeroSurveyBox, setShowRoundZeroSurveyBox] = useState(true)

  const getRoundIncome = (nextRound: number, _mode: string, difficulty: "educative" | "challenging"): number =>
    getRoundIncomeForDifficulty(nextRound, difficulty)

  const parseGamePhaseMeta = (rawPhase: string | null | undefined): { lastMinuteEndsAt: string | null } => {
    if (!rawPhase || !rawPhase.trim().startsWith("{")) return { lastMinuteEndsAt: null }
    try {
      const parsed = JSON.parse(rawPhase)
      const lastMinuteEndsAt =
        typeof parsed?.lastMinuteEndsAt === "string" && parsed.lastMinuteEndsAt.trim().length > 0
          ? parsed.lastMinuteEndsAt
          : null
      return { lastMinuteEndsAt }
    } catch {
      return { lastMinuteEndsAt: null }
    }
  }

  const getLoanTerms = (difficulty: "educative" | "challenging") => {
    const terms = getLoanTermsForDifficulty(difficulty)
    return { repayment: terms.repayment, penaltyType: terms.penaltyType, penaltyPoints: terms.penaltyPoints, creditTopUp: terms.creditTopUp }
  }

  const getLoanStorageKey = (keyType: "taken" | "settled", activeTeamId: string, activeSessionName: string) =>
    `${keyType === "taken" ? "bankruptcyLoanTaken" : "bankruptcyLoanSettled"}:${activeTeamId}:${activeSessionName}`
  const getRoundPurchaseStorageKey = (activeTeamId: string, round: number) => `roundPurchaseIds:${activeTeamId}:${round}`

  const balancedInvestments = useMemo(
    () => (investmentsData as Investment[]).map((investment) => scaleInvestmentByDifficulty(investment, gameDifficulty)),
    [gameDifficulty]
  )

  const balancedOrders = useMemo(
    () => (ordersData as Order[]).map((order) => scaleOrderByDifficulty(order, gameDifficulty)),
    [gameDifficulty]
  )

  const formatPointDelta = (value: number): string => (value > 0 ? `+${value}` : `${value}`)
  const getScaledCollectiveTarget = (scenario: any): number => {
    const scenarioTargetCredits = Number(scenario?.effects?.targetCredits)
    const baseTarget = getScenarioCollectiveActionTargetCredits(
      Number.isFinite(scenarioTargetCredits) ? scenarioTargetCredits : undefined,
      teamCountInScope
    )
    return scaleCollectiveTarget(baseTarget, gameDifficulty)
  }

  useEffect(() => {
    if (typeof window === "undefined" || !teamId) return
    try {
      const key = getRoundPurchaseStorageKey(teamId, currentRound)
      const raw = localStorage.getItem(key)
      if (!raw) {
        setCancellableInvestmentIds(new Set())
        return
      }
      const parsed = JSON.parse(raw)
      const ids = Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []
      setCancellableInvestmentIds(new Set(ids))
    } catch {
      setCancellableInvestmentIds(new Set())
    }
  }, [teamId, currentRound])

  useEffect(() => {
    if (typeof window === "undefined" || !teamId) return
    try {
      const key = getRoundPurchaseStorageKey(teamId, currentRound)
      localStorage.setItem(key, JSON.stringify(Array.from(cancellableInvestmentIds)))
    } catch {
      // Ignore storage errors in private mode.
    }
  }, [teamId, currentRound, cancellableInvestmentIds])

  const refreshScopedTeamCount = async (
    mode: string,
    activeSessionName: string | null,
    activeUniverse: string | null
  ) => {
    if (!activeSessionName) return
    const scopedUniverse = isLargeCohortGame(mode) ? (activeUniverse || undefined) : undefined
    const scopedTeams = await getAllTeams(mode, scopedUniverse, activeSessionName)
    setTeamCountInScope(Math.max(1, scopedTeams.length))
  }

  const showRoundLockedTemporaryMessage = () => {
    if (temporaryActionTimeoutRef.current) {
      window.clearTimeout(temporaryActionTimeoutRef.current)
      temporaryActionTimeoutRef.current = null
    }
    setTemporaryActionMessage("You have completed the round and cannot do any other action in this round.")
    temporaryActionTimeoutRef.current = window.setTimeout(() => {
      setTemporaryActionMessage(null)
      temporaryActionTimeoutRef.current = null
    }, 5000)
  }

  const maybeShowBadgePathOptInForRoundOne = async (activeTeamId: string) => {
    const alreadyShown = badgePathOptInShownForRound === 1
    if (alreadyShown) return

    const scenariosData = await import("@/data/scenarios.json").then((m) => m.default)
    const badgeScenario = (scenariosData as any[]).find((s: any) => s.id === "3-badge")
    if (badgeScenario) {
      const activeTeam = await loadTeamData(activeTeamId)
      const profile = String(activeTeam?.strategy_profile || "").trim().toLowerCase()
      const mappedChoice: "eco" | "sustainable" | "balanced" | null =
        profile === "eco" ? "eco" : profile === "sust" ? "sustainable" : profile === "balanced" ? "balanced" : null
      setCurrentScenario(badgeScenario)
      setShowBadgePathOptIn(true)
      setIntroStrategyChoice(mappedChoice)
      setBadgePathOptedIn(mappedChoice !== "eco" && mappedChoice !== null)
      setBadgePathOptInShownForRound(1)
    }
  }

  useEffect(() => {
    return () => {
      if (temporaryActionTimeoutRef.current) {
        window.clearTimeout(temporaryActionTimeoutRef.current)
        temporaryActionTimeoutRef.current = null
      }
      if (sessionStartingPopupTimeoutRef.current) {
        window.clearTimeout(sessionStartingPopupTimeoutRef.current)
        sessionStartingPopupTimeoutRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (typeof window === "undefined") return
    const mediaQuery = window.matchMedia("(orientation: landscape) and (max-height: 500px) and (pointer: coarse)")
    const updateLayoutMode = () => setIsMobileLandscape(mediaQuery.matches)
    updateLayoutMode()

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", updateLayoutMode)
      return () => mediaQuery.removeEventListener("change", updateLayoutMode)
    }

    mediaQuery.addListener(updateLayoutMode)
    return () => mediaQuery.removeListener(updateLayoutMode)
  }, [])

  const clearTeamSessionStorage = () => {
    if (typeof window === "undefined") return
    localStorage.removeItem("teamId")
    localStorage.removeItem("teamName")
    localStorage.removeItem("universe")
    // Keep game/session context for rejoin flows.
  }

  const disconnectForEndedSession = () => {
    if (sessionEndedForPlayer) return
    clearTeamSessionStorage()

    setSessionEndedForPlayer(true)
    setLoading(false)
  }

  useEffect(() => {
    if (typeof window === "undefined" || !teamId || isDemoMode || sessionEndedForPlayer) return

    const warningMessage = "If you go back or refresh this page, your session will be disconnected."
    window.history.pushState({ dashboardGuard: true }, "", window.location.href)

    const handlePopState = () => {
      if (allowBrowserHistoryLeaveRef.current) {
        allowBrowserHistoryLeaveRef.current = false
        return
      }

      const shouldLeave = window.confirm(warningMessage)
      if (shouldLeave) {
        clearTeamSessionStorage()
        allowBrowserHistoryLeaveRef.current = true
        window.history.back()
        return
      }

      // Reinsert guard state so subsequent back/forward attempts are still intercepted.
      window.history.pushState({ dashboardGuard: true }, "", window.location.href)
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
  }, [teamId, isDemoMode, sessionEndedForPlayer])

  const handleToggleInfoMode = () => {
    const next = !showInfoMode
    setShowInfoMode(next)
    if (next) {
      setShowPortfolio(false)
      setShowInvestmentConfirm(false)
      setShowBidConfirm(false)
    }
  }

  const openPortfolio = async () => {
    if (showInfoMode || !teamId) return
    setShowPortfolio(true)
    const investments = balancedInvestments.filter((inv) => purchasedInvestments.has(inv.id))
    setPortfolioInvestments(investments)

    const wonOrdersData = await getTeamWonOrders(teamId)
    const wonOrdersWithDetails = wonOrdersData
      .map((won) => {
        const order = balancedOrders.find((o) => o.id === won.order_id)
        return order
          ? {
              order,
              round: won.round,
              revenue: won.revenue,
            }
          : null
      })
      .filter((item): item is { order: Order; round: number; revenue: number } => item !== null)
    setPortfolioWonOrders(wonOrdersWithDetails)
  }

  // Load contribution data for collective action scenarios
  const loadContributionData = async () => {
    if (!teamId || !currentScenario || currentScenario.effects?.type !== "collectiveAction") return
    
    try {
      // Load my contribution
      const myContrib = await getTeamContribution(teamId, currentScenario.id, currentRound)
      setMyContribution(myContrib)
      
      // Load all contributions
      const allContribs = await getAllContributions(currentScenario.id, currentRound)
      const total = allContribs.reduce((sum, c) => sum + c.contribution_amount, 0)
      setTotalContributions(total)
      
      // Get team names for contributions (filter by universe for large cohort games)
      const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
      const universe = typeof window !== "undefined" ? (localStorage.getItem("universe") || "").trim() : ""
      const currentSessionName = getScopedSessionName() || null
      const scopedUniverse = isLargeCohortGame(gameMode) ? (universe || undefined) : undefined
      const allTeams = await getAllTeams(gameMode, scopedUniverse, currentSessionName)
      const progress = allContribs.map(c => {
        const team = allTeams.find(t => t.id === c.team_id)
        return {
          team_name: team?.team_name || "Unknown",
          amount: c.contribution_amount
        }
      })
      setContributionProgress(progress)
    } catch (error) {
      console.error("Error loading contribution data:", error)
    }
  }

  // Function to check scenarios for a specific round (called 30 seconds after round start)
  const checkScenariosForRound = async (round: number, teamIdToCheck: string) => {
    if (!teamIdToCheck) return
    
    // Don't show if already shown for this round (use ref to avoid closure issues)
    if (scenariosShownRef.current.has(round)) return
    
    try {
      // Get all teams for this game mode to determine team number
      const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
      const universe = typeof window !== "undefined" ? (localStorage.getItem("universe") || "").trim() : ""
      const currentSessionName = getScopedSessionName() || null
      const scopedUniverse = isLargeCohortGame(gameMode) ? (universe || undefined) : undefined
      const allTeams = await getAllTeams(gameMode, scopedUniverse, currentSessionName)
      const gameModeTeams = allTeams
        .sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime())
      
      const currentTeam = gameModeTeams.find(t => t.id === teamIdToCheck)
      if (!currentTeam) return
      
      const teamNumber = gameModeTeams.indexOf(currentTeam) + 1
      const roleAssignments = await getBalancedScenarioRoleAssignments(gameMode, currentSessionName, scopedUniverse)

      const isScenarioAssignedToTeam = (scenario: any): boolean => {
        if (!scenario) return false
        if (scenario.id === "1a") return roleAssignments.coercive.includes(teamNumber)
        if (scenario.id === "1b") return roleAssignments.mimetic.includes(teamNumber)
        if (scenario.id === "2a") return roleAssignments.publicGoods.includes(teamNumber)
        if (scenario.id === "2b") return roleAssignments.rewardPooling.includes(teamNumber)
        const affectedTeams = getScenarioTeamDistribution(scenario, gameMode)
        return affectedTeams === "all" || (Array.isArray(affectedTeams) && affectedTeams.includes(teamNumber))
      }
      
      // Check for scenarios that should trigger this round (using game mode utilities)
      const scenariosDataModule = await import("@/data/scenarios.json")
      const scenariosData = scenariosDataModule.default
      const scenariosForRound = (scenariosData as any[]).filter((scenario: any) => {
        if (scenario.id === "3-badge") return false
        const scenarioRound = getScenarioRound(scenario, gameMode)
        return scenarioRound === round
      })
      
      // Check if this team should see any scenario
      for (const scenario of scenariosForRound) {
        if (isScenarioAssignedToTeam(scenario)) {
          setCurrentScenario(scenario)
          setShowScenario(true)
          // Mark scenario as shown for this round (update both state and ref)
          scenariosShownRef.current.add(round)
          setScenariosShownForRound(prev => new Set(prev).add(round))
          // Mark scenario as active
          setActiveScenarios(prev => {
            if (!prev.find(s => s.id === scenario.id)) {
              return [...prev, scenario]
            }
            return prev
          })
          
          // Load leaderboard if scenario requires it
          if (scenario.effects?.showLeaderboard) {
            const gameModeTeamsForLeaderboard = [...gameModeTeams]
              .sort((a, b) => (b.env_points || 0) - (a.env_points || 0))
            setEnvironmentalLeaderboard(gameModeTeamsForLeaderboard)
          }
          
          // Load contribution data if collective action scenario
          if (scenario.effects?.type === "collectiveAction") {
            await loadContributionData()
          }
          
          break
        }
      }
      
      // Update active scenarios based on affected rounds (always update, even if no popup)
      const scenariosDataForActive = await import("@/data/scenarios.json")
      const active = (scenariosDataForActive.default as any[]).filter((scenario: any) => {
        if (scenario.id === "3-badge") return false
        const affectedRounds = getScenarioAffectedRounds(scenario, gameMode)
        if (affectedRounds && affectedRounds.includes(round)) {
          return isScenarioAssignedToTeam(scenario)
        }
        return false
      })
      setActiveScenarios(active)
    } catch (error) {
      console.error("Error checking scenarios:", error)
    }
  }

  // Load team data on mount
  useEffect(() => {
    let isMounted = true
    let loadingCompleted = false
    
    const loadTeam = async () => {
      console.log("Starting loadTeam...")

      if (isDemoMode) {
        if (!isMounted) return
        setTeamId("demo-team")
        setTeamName("Demo")
        setCurrentRound(1)
        setCredits(20)
        setEcoPoints(0)
        setEnvPoints(0)
        setSocPoints(0)
        setRoundEnded(false)
        setPurchasedInvestments(new Set())
        setCancellableInvestmentIds(new Set())
        setSubmittedBids({})
        setBidInputs({})
        setWonOrders(new Set())
        setAllWonOrders(new Set())
        setIsReady(false)
        setIsBankrupt(false)
        setLoading(false)
        loadingCompleted = true
        return
      }
      
      // Set a maximum timeout to ensure loading always completes
      const maxTimeout = setTimeout(() => {
        if (!loadingCompleted && isMounted) {
          console.log("Max timeout reached: forcing loading to false")
          setLoading(false)
          loadingCompleted = true
        }
      }, 20000) // 20 second max timeout
      
      try {
        const storedTeamId = localStorage.getItem("teamId")
        const storedTeamName = localStorage.getItem("teamName")
        const storedDifficulty = localStorage.getItem("gameDifficulty")
        const normalizedDifficulty = storedDifficulty === "challenging" ? "challenging" : "educative"
        
        if (!storedTeamId) {
          console.log("No teamId found, redirecting to lobby")
          const params = new URLSearchParams()
          const mode = (localStorage.getItem("gameMode") || "").trim()
          const session = (localStorage.getItem("sessionName") || "").trim()
          const difficulty = (localStorage.getItem("gameDifficulty") || "").trim()
          if (mode) params.set("gameMode", mode)
          if (session) params.set("session", session)
          if (difficulty) params.set("difficulty", difficulty)
          const query = params.toString()
          router.push(query ? `/lobby?${query}` : "/lobby")
          if (isMounted) {
            setLoading(false)
            loadingCompleted = true
          }
          clearTimeout(maxTimeout)
          return
        }

        console.log("Team ID found:", storedTeamId)
        if (isMounted) {
          setTeamId(storedTeamId)
          setTeamName(storedTeamName || "Team")
          setGameDifficulty(normalizedDifficulty)
        }

        // Load team data from Supabase with timeout
        let teamData = null
        try {
          console.log("Loading team data...")
          const teamDataPromise = loadTeamData(storedTeamId)
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error("Timeout loading team data")), 30000)
          )
          teamData = await Promise.race([teamDataPromise, timeoutPromise]) as any
          console.log("Team data loaded:", teamData)
          if (teamData && isMounted) {
            if (typeof window !== "undefined") {
              if (teamData.game_mode) {
                localStorage.setItem("gameMode", teamData.game_mode)
              }
              if (teamData.universe) {
                localStorage.setItem("universe", String(teamData.universe))
              }
            }
            setCredits(teamData.credits)
            setEcoPoints(teamData.eco_points)
            setEnvPoints(teamData.env_points)
            setSocPoints(teamData.soc_points)
            setCurrentRound(teamData.current_round)
            if (teamData.is_bankrupt) {
              setIsBankrupt(true)
            }
          }
        } catch (error) {
          console.error("Error loading team data:", error)
        }

        // Load purchased investments with timeout
        try {
          console.log("Loading investments...")
          const investmentsPromise = getPurchasedInvestments(storedTeamId)
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error("Timeout loading investments")), 30000)
          )
          const investments = await Promise.race([investmentsPromise, timeoutPromise]) as string[]
          console.log("Investments loaded:", investments)
          if (isMounted) {
            setPurchasedInvestments(new Set(investments))
          }
        } catch (error) {
          console.error("Error loading investments:", error)
          if (isMounted) {
            setPurchasedInvestments(new Set())
            setCancellableInvestmentIds(new Set())
          }
        }

        // Load game state with timeout
        let gameState = null
        try {
          console.log("Loading game state...")
          const gameStatePromise = getGameState(getScopedSessionName() || undefined)
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error("Timeout loading game state")), 30000)
          )
          gameState = await Promise.race([gameStatePromise, timeoutPromise]) as any
          console.log("Game state loaded:", gameState)
          const playerSessionName = (typeof window !== "undefined" ? (localStorage.getItem("sessionName") || "") : "").trim()
          const activeSessionName = String(gameState?.session_name || "").trim()
          const sessionEndedOrSwitched = !!playerSessionName && (!!gameState?.session_end_time || !activeSessionName || activeSessionName !== playerSessionName)
          if (sessionEndedOrSwitched) {
            disconnectForEndedSession()
            clearTimeout(maxTimeout)
            loadingCompleted = true
            return
          }

          if (gameState && isMounted) {
            const previousRound = currentRound
            setCurrentRound(gameState.current_round)
            setRoundEnded(gameState.round_ended || false)
            setRoundLive(!!gameState.round_start_time && !gameState.round_ended)
            const parsedPhase = parseGamePhaseMeta(gameState.game_phase)
            if (!gameState.round_ended && parsedPhase.lastMinuteEndsAt) {
              const remaining = Math.max(0, Math.ceil((new Date(parsedPhase.lastMinuteEndsAt).getTime() - Date.now()) / 1000))
              setLastMinuteCountdown(remaining > 0 ? remaining : null)
            } else {
              setLastMinuteCountdown(null)
            }
            const surveyPreferences = await getSurveyPreferences()
            setSurveyOptedIn(surveyPreferences.optedIn)

            const activeGameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
            const activeUniverse = typeof window !== "undefined" ? localStorage.getItem("universe") : null
            await refreshScopedTeamCount(
              activeGameMode,
              activeSessionName || null,
              activeUniverse
            )
            
            // Reset scenarios shown when round changes
            if (previousRound !== gameState.current_round) {
              scenariosShownRef.current = new Set()
              setScenariosShownForRound(new Set())
              setShowScenario(false)
              setCurrentScenario(null)
            }
            
            // Countdown is fully manual from admin's "Last 1 minute" flow only.
            // Player dashboard intentionally does not run any automatic timer/beep logic.
          }
        } catch (error) {
          console.error("Error loading game state:", error)
        }

        // Load submitted bid for current round with timeout
        try {
          console.log("Loading bid...")
          // Use the round from gameState if available, otherwise from teamData
          const roundToCheck = gameState?.current_round || teamData?.current_round || 1
          const bidPromise = getTeamBids(storedTeamId, roundToCheck)
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error("Timeout loading bid")), 10000)
          )
          const bids = await Promise.race([bidPromise, timeoutPromise]) as any[]
          console.log("Bids loaded:", bids)
          if (bids && bids.length > 0 && isMounted) {
            const bidMap: Record<string, number> = {}
            bids.forEach((bid) => {
              bidMap[bid.order_id] = bid.bid_amount
            })
            setSubmittedBids(bidMap)
          }
        } catch (error) {
          console.error("Error loading bid:", error)
        }

        // Check for contribution results from previous round
        try {
          const scenariosData = await import("@/data/scenarios.json").then(m => m.default)
          const previousRound = (gameState?.current_round || teamData?.current_round || 1) - 1
          const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
          if (previousRound > 0 && isMounted) {
            const collectiveActionScenarios = (scenariosData as any[]).filter((s: any) => 
              s.effects?.type === "collectiveAction" && getScenarioAffectedRounds(s, gameMode).includes(previousRound)
            )
            
            for (const scenario of collectiveActionScenarios) {
              const allContribs = await getAllContributions(scenario.id, previousRound)
              const total = allContribs.reduce((sum, c) => sum + c.contribution_amount, 0)
              const targetReached = total >= getScaledCollectiveTarget(scenario)
              
              // Check if bonus was awarded by checking current soc_points vs expected
              const currentTeamData = await loadTeamData(storedTeamId)
              const bonusAwarded = targetReached // Simplified check
              
              if (isMounted) {
                setContributionResult({ targetReached, bonusAwarded })
                setShowContributionResult(true)
              }
              break // Only show one result
            }
          }
        } catch (error) {
          console.error("Error checking contribution results:", error)
        }

        // Load strategy profile for state (popup timing is handled by round polling).
        try {
          if (isMounted && storedTeamId) {
            const currentRoundNum = gameState?.current_round || teamData?.current_round || 1
            if (currentRoundNum === 1) {
              const latestTeam = await loadTeamData(storedTeamId)
              const profile = String(latestTeam?.strategy_profile || "").trim().toLowerCase()
              if (profile === "eco" || profile === "sust" || profile === "balanced") {
                setIntroStrategyChoice(profile === "sust" ? "sustainable" : (profile as "eco" | "balanced"))
                setBadgePathOptedIn(profile !== "eco")
              }
            }
          }
        } catch (error) {
          console.error("Error loading strategy profile:", error)
        }

        // Check for badge path reminder (Round 6 for short, Round 7 for long - at 30 seconds)
        try {
          if (isMounted && storedTeamId) {
            const currentRoundNum = gameState?.current_round || teamData?.current_round || 1
            const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
            const gameLength = getGameLength(gameMode)
            // Check if this is the scenario 3 round (6 for short, 7 for long)
            const scenariosData = await import("@/data/scenarios.json").then(m => m.default)
            const scenario3 = (scenariosData as any[]).find((s: any) => s.id === "3")
            const badgeScenario = (scenariosData as any[]).find((s: any) => s.id === "3-badge")
            const scenario3Round = scenario3 ? getScenarioRound(scenario3, gameMode) : 6
            
            if (currentRoundNum === scenario3Round) {
              try {
                const badgeStatus = await getBadgePathStatus(storedTeamId)
                const activeTeam = await loadTeamData(storedTeamId)
                const strategyProfile = String(activeTeam?.strategy_profile || "").trim().toLowerCase()
                const isScenarioTarget = strategyProfile === "sust" || strategyProfile === "balanced"
                
                // Check if team was penalized for greenwashing (block D orders)
                if (isScenarioTarget && badgeStatus?.greenwashing_penalized) {
                  setGreenwashingBlocked(true)
                }
              } catch (badgeError) {
                // If badge path table doesn't exist yet, just skip this check
                console.warn("Badge path reminder check skipped (table may not exist):", badgeError)
              }
            }
          }
        } catch (error) {
          console.error("Error checking badge path reminder:", error)
        }

        // Check for reward pool results from previous round
        try {
          const scenariosData = await import("@/data/scenarios.json").then(m => m.default)
          const previousRound = (gameState?.current_round || teamData?.current_round || 1) - 1
          const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
          if (previousRound > 0 && isMounted && storedTeamId) {
            const rewardPoolScenarios = (scenariosData as any[]).filter((s: any) => {
              if (s.effects?.type === "rewardPool") {
                const rewardRound = getRewardRound(s, gameMode)
                return rewardRound === previousRound
              }
              return false
            })
            
            if (rewardPoolScenarios.length > 0) {
              // Get all teams and check if this team received a reward (filter by universe)
              const { getAllTeams, getGameState } = await import("@/lib/team-operations")
              const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
              const universe = typeof window !== "undefined" ? (localStorage.getItem("universe") || "A") : "A"
              let currentSessionName: string | null = null
              try {
                const gameState = await getGameState(getScopedSessionName() || undefined)
                currentSessionName = (gameState?.session_name && !gameState?.session_end_time) ? gameState.session_name : null
              } catch (error) {
                console.error("Error getting game state for reward pool:", error)
              }
              const allTeams = await getAllTeams(gameMode, universe, currentSessionName)
              const currentTeam = allTeams.find(t => t.id === storedTeamId)
              
              if (currentTeam) {
                const scenario = rewardPoolScenarios[0]
                const scoreType = scenario.effects.scoreType
                const teamScore = scoreType === "eco_points" ? (currentTeam.eco_points || 0)
                              : scoreType === "env_points" ? (currentTeam.env_points || 0)
                              : (currentTeam.soc_points || 0)
                
                // Sort all teams by score to determine rank
                const sortedTeams = [...allTeams].sort((a, b) => {
                  const aScore = scoreType === "eco_points" ? (a.eco_points || 0)
                               : scoreType === "env_points" ? (a.env_points || 0)
                               : (a.soc_points || 0)
                  const bScore = scoreType === "eco_points" ? (b.eco_points || 0)
                               : scoreType === "env_points" ? (b.env_points || 0)
                               : (b.soc_points || 0)
                  return bScore - aScore
                })
                
                const teamRank = sortedTeams.findIndex(t => t.id === storedTeamId) + 1
                
                const dynamicRewardPool = getRewardPoolConfigForTeamCount(teamCountInScope)
                const scenarioRewards = Array.isArray(scenario.effects?.rewards) && scenario.effects.rewards.length > 0
                  ? scenario.effects.rewards
                  : dynamicRewardPool.rewards
                const scaledRewards = scenarioRewards.map((reward: { rank: number; credits: number }) => ({
                  rank: reward.rank,
                  credits: scaleRewardCredits(reward.credits, gameDifficulty),
                }))
                const maxPaidRank = scaledRewards.length
                // Check if team is in paid ranks and received a reward.
                if (teamRank <= maxPaidRank) {
                  const reward = scaledRewards.find((r: any) => r.rank === teamRank)
                  if (reward) {
                    if (isMounted) {
                      setRewardPoolResult({
                        rank: teamRank,
                        credits: reward.credits,
                        score: teamScore
                      })
                      setShowRewardPoolResult(true)
                    }
                  }
                }
              }
            }
          }
        } catch (error) {
          console.error("Error checking reward pool results:", error)
        }
        
        console.log("loadTeam completed successfully")
        loadingCompleted = true
      } catch (error) {
        console.error("Error in loadTeam:", error)
        loadingCompleted = true
      } finally {
        console.log("Setting loading to false")
        clearTimeout(maxTimeout)
        if (isMounted && !loadingCompleted) {
          setLoading(false)
          loadingCompleted = true
        } else if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadTeam()
    
    return () => {
      isMounted = false
    }
  }, [router, isDemoMode]) // Only depend on router and demo mode
  
  // Poll for game state updates every 1 second (for timer and scenario checks)
  useEffect(() => {
    if (isDemoMode || !teamId || sessionEndedForPlayer) return
    
    const interval = setInterval(async () => {
      if (teamId) {
        const gameState = await getGameState(getScopedSessionName() || undefined)
        if (gameState) {
          const surveyPreferences = await getSurveyPreferences()
          setSurveyOptedIn(surveyPreferences.optedIn)
          const playerSessionName = (typeof window !== "undefined" ? (localStorage.getItem("sessionName") || "") : "").trim()
          const activeSessionName = String(gameState.session_name || "").trim()
          const sessionEndedOrSwitched = !!playerSessionName && (!!gameState.session_end_time || !activeSessionName || activeSessionName !== playerSessionName)
          if (sessionEndedOrSwitched) {
            disconnectForEndedSession()
            return
          }

          const previousRound = currentRound
          setCurrentRound(gameState.current_round)
          setRoundEnded(gameState.round_ended || false)
          setRoundLive(!!gameState.round_start_time && !gameState.round_ended)
          const parsedPhase = parseGamePhaseMeta(gameState.game_phase)
          if (!gameState.round_ended && parsedPhase.lastMinuteEndsAt) {
            const remaining = Math.max(0, Math.ceil((new Date(parsedPhase.lastMinuteEndsAt).getTime() - Date.now()) / 1000))
            setLastMinuteCountdown(remaining > 0 ? remaining : null)
          } else {
            setLastMinuteCountdown(null)
          }

          const mode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
          const activeUniverse = typeof window !== "undefined" ? localStorage.getItem("universe") : null
          await refreshScopedTeamCount(mode, activeSessionName || null, activeUniverse)
          
          // Load all won orders to check if premium orders have been won
          try {
            const wonOrdersData = await getAllWonOrders(activeSessionName || null)
            const wonOrderIds = new Set(wonOrdersData.map(w => w.order_id))
            setAllWonOrders(wonOrderIds)
          } catch (error) {
            console.error("Error loading all won orders:", error)
          }
          
          // Reset scenarios shown when round changes
          if (previousRound !== gameState.current_round) {
            scenariosShownRef.current = new Set()
            setScenariosShownForRound(new Set())
            setShowScenario(false)
            setCurrentScenario(null)
            setIsReady(false) // Reset ready status when round changes
            setWonOrders(new Set())
            setBidInputs({})
            try {
              const latestTeamData = await loadTeamData(teamId)
              if (latestTeamData) {
                setCredits(Number(latestTeamData.credits || 0))
                setEcoPoints(Number(latestTeamData.eco_points || 0))
                setEnvPoints(Number(latestTeamData.env_points || 0))
                setSocPoints(Number(latestTeamData.soc_points || 0))
              }
            } catch (teamRefreshError) {
              console.error("Error refreshing team state for new round:", teamRefreshError)
            }
            try {
              const nextRoundBids = await getTeamBids(teamId, gameState.current_round)
              const nextRoundBidMap: Record<string, number> = {}
              nextRoundBids.forEach((bid) => {
                nextRoundBidMap[bid.order_id] = bid.bid_amount
              })
              setSubmittedBids(nextRoundBidMap)
            } catch (roundBidError) {
              console.error("Error loading bids for new round:", roundBidError)
              setSubmittedBids({})
            }

            // Round 3 scenarios should appear immediately at round start (not delayed).
            if (gameState.current_round === 3 && !!gameState.round_start_time && !gameState.round_ended && teamId) {
              checkScenariosForRound(gameState.current_round, teamId)
            }
          }
          
          // Check for badge path opt-in when Round 1 starts.
          // Behavior target:
          // - On initial page entry, players should see the main dashboard (no immediate pop-up).
          // - When admin starts Round 1, the pop-up should appear for players already on this screen.
          const isRoundOneActive = gameState.current_round === 1 && !!gameState.round_start_time && !gameState.round_ended
          if (!hasInitializedRoundStartTrackingRef.current) {
            hasInitializedRoundStartTrackingRef.current = true
            previousRoundStartTimeRef.current = isRoundOneActive && typeof gameState.round_start_time === "string"
              ? gameState.round_start_time
              : null
            // Late joiners who open the dashboard after Round 1 has already started
            // should still get the opt-in popup once.
            if (isRoundOneActive && teamId) {
              try {
                await maybeShowBadgePathOptInForRoundOne(teamId)
              } catch (badgeError) {
                // Ignore errors
              }
            }
          } else if (isRoundOneActive) {
            const currentRoundStartTime = gameState.round_start_time as string
            const previousRoundStartTime = previousRoundStartTimeRef.current
            const roundJustStarted = previousRoundStartTime === null || previousRoundStartTime !== currentRoundStartTime
            const alreadyShown = badgePathOptInShownForRound === 1
            previousRoundStartTimeRef.current = currentRoundStartTime

            if (roundJustStarted && !alreadyShown && teamId) {
              try {
                setSubmittedBids({})
                setBidInputs({})
                setWonOrders(new Set())
                setIsReady(false)
                setInvestmentsPurchasedThisRound(0)

                // Refresh local team state so any pre-round sandbox actions are cleared
                // immediately when admin starts Round 1.
                const latestTeamData = await loadTeamData(teamId)
                if (latestTeamData) {
                  setCredits(latestTeamData.credits)
                  setEcoPoints(latestTeamData.eco_points)
                  setEnvPoints(latestTeamData.env_points)
                  setSocPoints(latestTeamData.soc_points)
                }
                const latestInvestments = await getPurchasedInvestments(teamId)
                setPurchasedInvestments(new Set(latestInvestments))
                setSubmittedBids({})
                setBidInputs({})
                setWonOrders(new Set())
                if (sessionStartingPopupTimeoutRef.current) {
                  window.clearTimeout(sessionStartingPopupTimeoutRef.current)
                  sessionStartingPopupTimeoutRef.current = null
                }
                setShowSessionStartingPopup(true)
                sessionStartingPopupTimeoutRef.current = window.setTimeout(() => {
                  setShowSessionStartingPopup(false)
                  sessionStartingPopupTimeoutRef.current = null
                }, 5000)

                await maybeShowBadgePathOptInForRoundOne(teamId)
              } catch (badgeError) {
                // Ignore errors
              }
            }
          } else if (!gameState.round_start_time) {
            // Reset the start-time tracker when round hasn't started or has been cleared.
            previousRoundStartTimeRef.current = null
          }
          
          // Check for scenarios
          if (gameState.round_start_time && !gameState.round_ended) {
            const startTime = new Date(gameState.round_start_time).getTime()
            const now = Date.now()
            const elapsed = Math.floor((now - startTime) / 1000)
            
            // Check for scenarios 30 seconds after round start
            if (elapsed >= 30 && teamId && !scenariosShownRef.current.has(gameState.current_round)) {
              // Trigger scenario check after 30 seconds
              checkScenariosForRound(gameState.current_round, teamId)
            }
          }
        }
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [teamId, currentRound, isDemoMode, sessionEndedForPlayer])

  // Keep order-win status synced from DB when admin ends a round.
  useEffect(() => {
    if (isDemoMode || !teamId) return

    if (!roundEnded) {
      setWonOrders(new Set())
      return
    }

    let isCancelled = false
    let attempts = 0
    const hasSubmittedBidsThisRound = Object.keys(submittedBids).length > 0
    const loadRoundWonOrders = async () => {
      try {
        const wonOrdersData = await getTeamWonOrders(teamId)
        const wonThisRound = new Set(
          wonOrdersData
            .filter((won) => Number(won.round) === Number(currentRound))
            .map((won) => won.order_id)
        )
        if (!isCancelled) {
          setWonOrders(wonThisRound)
        }
        attempts += 1
        const shouldStopPolling =
          !hasSubmittedBidsThisRound ||
          wonThisRound.size > 0 ||
          attempts >= 8
        if (shouldStopPolling && pollTimer) {
          window.clearInterval(pollTimer)
          pollTimer = null
        }
      } catch (error) {
        console.error("Error loading team won orders for round result:", error)
      }
    }

    let pollTimer: number | null = null
    loadRoundWonOrders()
    if (hasSubmittedBidsThisRound) {
      pollTimer = window.setInterval(loadRoundWonOrders, 1200)
    }
    return () => {
      isCancelled = true
      if (pollTimer) {
        window.clearInterval(pollTimer)
      }
    }
  }, [teamId, currentRound, roundEnded, isDemoMode, submittedBids])

  // Poll for contribution updates when collective action scenario is active
  useEffect(() => {
    if (!teamId || !currentScenario || currentScenario.effects?.type !== "collectiveAction") return
    
    const interval = setInterval(() => {
      loadContributionData()
    }, 3000) // Update every 3 seconds
    
    return () => clearInterval(interval)
  }, [teamId, currentScenario, currentRound])

  // Get current round orders (limit to 5, including premium orders P1, P2, and P3 for long games)
  // Apply scenario effects to orders
  const getCurrentRoundOrders = () => {
    try {
      if (!currentRound) return []
      const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
      
      const effectiveTeamCount = currentRound === 1 && !roundLive ? 10 : teamCountInScope
      const orderScale = getOrderScaleForTeamCount(effectiveTeamCount)

      // First, get regular orders for the current round based on team-count scaling.
      const regularOrders = balancedOrders
        .filter((order) => {
          if (order.id.startsWith("P")) return false
          if (order.round !== currentRound) return false
          const orderType = order.id.slice(-1) as "A" | "B" | "C" | "D"
          return orderScale.allowedOrderTypes.includes(orderType)
        })
      
      // Then, get premium orders that should be shown
      const premiumOrders = balancedOrders
        .filter((order) => {
          if (order.id.startsWith("P")) {
            if (orderScale.includePremiumOrders && shouldShowPremiumOrder(order.id, currentRound, gameMode)) {
              return !allWonOrders.has(order.id) // Don't show if already won
            }
          }
          return false
        })
      
      // Combine regular and premium orders, prioritizing regular orders
      // This ensures rounds 7 and 8 show all regular orders (7A-7D, 8A-8D) plus P2
      let orders = [...regularOrders, ...premiumOrders].slice(0, 5)
      
      // Apply active scenario effects
      if (activeScenarios && activeScenarios.length > 0) {
        for (const scenario of activeScenarios) {
          const affectedRounds = getScenarioAffectedRounds(scenario, gameMode)
          if (scenario?.effects && affectedRounds.includes(currentRound)) {
            const orderTypes = scenario.effects.orderTypes || []
            orders = orders.map(order => {
              // Check if order ID ends with one of the affected types (C or D)
              const orderType = order.id.slice(-1) // Get last character (C, D, etc.)
              if (orderTypes.includes(orderType)) {
                // Add scenario requirement to order
                return {
                  ...order,
                  scenarioRequirement: scenario.effects.requiredInvestment,
                  scenarioMessage: `Requires: ${scenario.effects.requiredInvestment}`
                }
              }
              return order
            })
          }
        }
      }
      
      return [...orders].sort((a, b) => Number(a.id.startsWith("P")) - Number(b.id.startsWith("P")))
    } catch (error) {
      console.error("Error getting current round orders:", error)
      // Return basic orders without scenario effects if there's an error
      const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
      const effectiveTeamCount = currentRound === 1 && !roundLive ? 10 : teamCountInScope
      const orderScale = getOrderScaleForTeamCount(effectiveTeamCount)
      return balancedOrders
        .filter((order) => {
          // Regular orders: show if they match the current round
          if (!order.id.startsWith("P")) {
            if (order.round !== currentRound) return false
            const orderType = order.id.slice(-1) as "A" | "B" | "C" | "D"
            return orderScale.allowedOrderTypes.includes(orderType)
          }
          // Premium orders: use game mode utility
          if (orderScale.includePremiumOrders && shouldShowPremiumOrder(order.id, currentRound, gameMode)) {
            return !allWonOrders.has(order.id) // Don't show if already won
          }
          return false
        })
        .sort((a, b) => Number(a.id.startsWith("P")) - Number(b.id.startsWith("P")))
        .slice(0, 5)
    }
  }
  
  const currentRoundOrders = getCurrentRoundOrders()
  const primaryOpportunityOrders = currentRoundOrders.slice(0, 3)
  const secondaryOpportunityOrders = currentRoundOrders.slice(3, 5)
  const opportunityRows = (() => {
    if (!isMobileLandscape) {
      return [primaryOpportunityOrders, secondaryOpportunityOrders]
    }

    const premiumOrders = currentRoundOrders.filter((order) => order.id.startsWith("P"))
    const regularOrders = currentRoundOrders.filter((order) => !order.id.startsWith("P"))
    const rows: Order[][] = []

    const firstRow = regularOrders.slice(0, 2)
    if (firstRow.length > 0) rows.push(firstRow)

    const secondRow = regularOrders.slice(2, 4)
    if (secondRow.length > 0) rows.push(secondRow)

    if (premiumOrders.length > 0) {
      rows.push([premiumOrders[0]])
    }

    const remainingRegular = regularOrders.slice(4)
    if (remainingRegular.length > 0) {
      rows.push(remainingRegular)
    }

    const remainingPremium = premiumOrders.slice(1)
    remainingPremium.forEach((order) => rows.push([order]))

    return rows
  })()
  // Practice sandbox exists only before official Round 1 starts.
  // Once Round 1 is ended, this must stay false so players see Round 1 results/state.
  const isRoundZeroSandbox = currentRound === 1 && !roundLive && !roundEnded

  useEffect(() => {
    if (!isRoundZeroSandbox) {
      setShowRoundZeroSurveyBox(true)
    }
  }, [isRoundZeroSandbox])

  // Get available investments (filter by tier and round based on game mode, and exclude already purchased ones)
  const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
  const availableInvestments = balancedInvestments.filter((inv) => {
    // Filter by tier and round based on game mode
    if (!shouldShowInvestment(inv, currentRound, gameMode)) {
      return false
    }
    // Exclude investments that have already been purchased (they should only show in team portfolio)
    return !purchasedInvestments.has(inv.id)
  })

  const getInvestmentDisabledMessage = (investment: Investment): string | null => {
    if (showInfoMode || isBankrupt || roundEnded) return null
    if (isReady && !roundEnded) {
      return "You have completed the round and cannot do any other action in this round."
    }
    const isPurchased = purchasedInvestments.has(investment.id)
    if (!isPurchased && credits < investment.cost) {
      return "You don't have enough credit to invest on this!"
    }
    return null
  }

  const getBidDisabledMessage = (
    order: Order,
    hasBid: boolean,
    hasAnyBid: boolean,
    hasWon: boolean
  ): string | null => {
    if (showInfoMode || isBankrupt || roundEnded || hasWon || hasBid) return null
    if (isReady && !roundEnded) {
      return "You have completed the round and cannot do any other action in this round."
    }

    if (hasAnyBid && !hasBid && Object.keys(submittedBids).length >= MAX_BIDS_PER_ROUND) {
      return `You've already submitted ${MAX_BIDS_PER_ROUND} bids this round.`
    }

    if ((order as any).scenarioRequirement) {
      const requiredInvestment = (order as any).scenarioRequirement
      if (!purchasedInvestments.has(requiredInvestment)) {
        return "You do not meet the minimum requirement to bid on this customer's order!"
      }
    }

    // Do not lock the input while players are typing a partial number.
    // Eligibility-based disabling should only check structural requirements,
    // not whether the in-progress typed amount is already >= min bid.
    const eligible = isBidEligible(order, Math.ceil(order.min_bid), {
      eco: ecoPoints,
      env: envPoints,
      soc: socPoints,
    })

    if (!eligible) {
      return "You do not meet the minimum requirement to bid on this customer's order!"
    }

    return null
  }

  useEffect(() => {
    if (typeof window === "undefined" || !teamId || isDemoMode || isBankrupt || roundEnded || isRoundZeroSandbox) return

    const session = localStorage.getItem("sessionName") || "default-session"
    const loanTakenKey = getLoanStorageKey("taken", teamId, session)
    const loanAlreadyTaken = localStorage.getItem(loanTakenKey) === "1"
    if (loanAlreadyTaken) return

    const hasAnyBid = Object.keys(submittedBids).length > 0
    if (hasAnyBid || credits >= 5) return

    const hasEligibleAffordableOrder = currentRoundOrders.some((order) => {
      if (greenwashingBlocked && order.id.endsWith("D")) return false
      if ((order as any).scenarioRequirement && !purchasedInvestments.has((order as any).scenarioRequirement)) {
        return false
      }
      const minBid = Math.ceil(order.min_bid)
      if (credits < minBid) return false
      return isBidEligible(order, minBid, {
        eco: ecoPoints,
        env: envPoints,
        soc: socPoints,
      })
    })

    if (hasEligibleAffordableOrder) return

    const loanTerms = getLoanTerms(gameDifficulty)
    const newCredits = credits + loanTerms.creditTopUp

    setCredits(newCredits)
    setShowBankruptcy(true)
    localStorage.setItem(loanTakenKey, "1")

    updateTeamStats(teamId, { credits: newCredits }).catch((error) => {
      console.error("Failed to persist bankruptcy loan credits:", error)
    })
    setInfoMessage(
      `Emergency loan applied: +${loanTerms.creditTopUp} credits. End-game repayment is ${loanTerms.repayment} credits.`
    )
  }, [
    teamId,
    isDemoMode,
    isBankrupt,
    roundEnded,
    submittedBids,
    credits,
    currentRoundOrders,
    greenwashingBlocked,
    purchasedInvestments,
    ecoPoints,
    envPoints,
    socPoints,
    gameDifficulty,
    isRoundZeroSandbox,
  ])

  // Handle investment purchase confirmation
  const handlePurchaseInvestment = async (investment: Investment) => {
    if (showInfoMode) return
    if (!teamId) return

    if (isReady && !roundEnded) {
      showRoundLockedTemporaryMessage()
      return
    }

    if (isBankrupt) {
      setErrorMessage("You cannot make investments while bankrupt.")
      return
    }

    if (roundEnded) {
      setErrorMessage("You cannot purchase or remove investments after the round has ended.")
      return
    }

    // Check if trying to remove an investment after submitting a bid
    const isPurchased = purchasedInvestments.has(investment.id)
    if (isPurchased) {
      const hasBid = Object.keys(submittedBids).length > 0
      if (hasBid) {
        setErrorMessage("You cannot cancel investments after submitting a bid. Your investments are locked for this round.")
        return
      }
    }

    // Show confirmation modal
    setPendingInvestment(investment)
    setShowInvestmentConfirm(true)
  }

  // Actually perform the purchase/removal after confirmation
  const confirmPurchaseInvestment = async () => {
    if (!teamId || !pendingInvestment) return

    const investment = pendingInvestment
    const isPurchased = purchasedInvestments.has(investment.id)

    // If already purchased, remove it (undo purchase)
    if (isPurchased) {
      // Double-check: prevent removal if bid has been submitted
      const hasBid = Object.keys(submittedBids).length > 0
      if (hasBid) {
        setErrorMessage("You cannot cancel investments after submitting a bid. Your investments are locked for this round.")
        setShowInvestmentConfirm(false)
        setPendingInvestment(null)
        return
      }
      if (!cancellableInvestmentIds.has(investment.id)) {
        setErrorMessage("You can only cancel investments purchased in this round (before bidding).")
        setShowInvestmentConfirm(false)
        setPendingInvestment(null)
        return
      }
      if (!isDemoMode) {
        const success = await removeInvestment(teamId, investment.id)
        if (!success) {
          setErrorMessage("Error removing investment. Please try again.")
          setShowInvestmentConfirm(false)
          setPendingInvestment(null)
          return
        }
      }

      // Refund credits and remove stats
      const newCredits = credits + investment.cost
      const newEco = Math.max(0, ecoPoints - investment.eco_points)
      const newEnv = Math.max(0, envPoints - investment.env_points)
      const newSoc = Math.max(0, socPoints - investment.soc_points)

      setCredits(newCredits)
      setEcoPoints(newEco)
      setEnvPoints(newEnv)
      setSocPoints(newSoc)
      setPurchasedInvestments((prev) => {
        const newSet = new Set(prev)
        newSet.delete(investment.id)
        return newSet
      })
      setCancellableInvestmentIds((prev) => {
        const next = new Set(prev)
        next.delete(investment.id)
        return next
      })
      setInvestmentsPurchasedThisRound(prev => Math.max(0, prev - 1)) // Decrease counter

      // Update team stats in Supabase (skip in demo mode)
      if (!isDemoMode) {
        await updateTeamStats(teamId, {
          credits: newCredits,
          eco_points: newEco,
          env_points: newEnv,
          soc_points: newSoc,
        })
      }
      
      setShowInvestmentConfirm(false)
      setPendingInvestment(null)
      return
    }

    // If not purchased, check if they have enough credits
    if (credits < investment.cost) {
      setErrorMessage("Insufficient credits")
      setShowInvestmentConfirm(false)
      setPendingInvestment(null)
      return
    }

    // Purchase the investment
    if (!isDemoMode && !isRoundZeroSandbox) {
      const success = await purchaseInvestment(teamId, investment.id)
      if (!success) {
          setErrorMessage("Error purchasing investment. Please try again.")
        setShowInvestmentConfirm(false)
        setPendingInvestment(null)
        return
      }
    }

    // Update local state
    const newCredits = credits - investment.cost
    const newEco = ecoPoints + investment.eco_points
    const newEnv = envPoints + investment.env_points
    const newSoc = socPoints + investment.soc_points

    setCredits(newCredits)
    setEcoPoints(newEco)
    setEnvPoints(newEnv)
    setSocPoints(newSoc)
    setPurchasedInvestments((prev) => new Set(prev).add(investment.id))
    setCancellableInvestmentIds((prev) => new Set(prev).add(investment.id))
    setInvestmentsPurchasedThisRound(prev => prev + 1) // Track investments this round

    // Update team stats in Supabase - reset consecutive rounds without progress since they made progress
    if (!isDemoMode && !isRoundZeroSandbox) {
      await updateTeamStats(teamId, {
        credits: newCredits,
        eco_points: newEco,
        env_points: newEnv,
        soc_points: newSoc,
        consecutive_rounds_without_progress: 0, // Reset since they made progress
      })
    }
    
    setShowInvestmentConfirm(false)
    setPendingInvestment(null)
  }

  // Handle bid submission - validation and show confirmation
  const handleSubmitBid = async (orderId: string, minBid: number) => {
    if (showInfoMode) return
    if (!teamId) return

    if (isReady && !roundEnded) {
      showRoundLockedTemporaryMessage()
      return
    }

    if (isBankrupt) {
      setErrorMessage("You cannot submit bids while bankrupt.")
      return
    }

    // Check if player has already submitted a bid this round
    const submittedCount = Object.keys(submittedBids).length
    if (submittedCount >= MAX_BIDS_PER_ROUND) {
      setErrorMessage(`You can submit up to ${MAX_BIDS_PER_ROUND} bids per round. Please end the round to continue.`)
      return
    }

    if (submittedBids[orderId] !== undefined) {
      setErrorMessage("You already submitted a bid for this order.")
      return
    }

    const inputValue = bidInputs[orderId] || ""
    const bidAmount = parseFloat(inputValue)
    
    // Check minimum bid (must be at least equal to minimum, rounded up)
    const roundedBidAmount = Math.ceil(bidAmount)
    if (!inputValue || isNaN(bidAmount) || roundedBidAmount < minBid) {
      setErrorMessage(`Bid must be at least ${minBid} credits`)
      return
    }

    // Check eligibility: must meet requirements
    const order = currentRoundOrders.find(o => o.id === orderId)
    if (!order) {
      setErrorMessage("Order not found. Please try again.")
      return
    }

    // Check if team is blocked from D orders due to greenwashing penalty
    if (greenwashingBlocked && order.id.endsWith("D")) {
      setErrorMessage("You are blocked from bidding on Ethical Brands (D orders) this round due to greenwashing penalty.")
      setShowBidConfirm(false)
      setPendingBidOrder(null)
      return
    }
    
    // Check scenario requirements first
    if ((order as any).scenarioRequirement) {
      const requiredInvestment = (order as any).scenarioRequirement
      if (!purchasedInvestments.has(requiredInvestment)) {
        setErrorMessage(`This order requires the investment: ${requiredInvestment}. You must purchase this investment before bidding.`)
        return
      }
    }
    
    const eligible = isBidEligible(order, bidAmount, {
      eco: ecoPoints,
      env: envPoints,
      soc: socPoints,
    })
    
    if (!eligible) {
      const requirementReason = getBidEligibilityFailureReason(order, {
        eco: ecoPoints,
        env: envPoints,
        soc: socPoints,
      })
      setErrorMessage(`Bid not eligible. ${requirementReason ?? "Please meet the requirements first."}`)
      return
    }

    // All validations passed - show confirmation modal (use rounded amount)
    setPendingBidOrder(order)
    setPendingBidAmount(roundedBidAmount)
    setPendingMinBid(minBid)
    setShowBidConfirm(true)
  }

  // Actually submit the bid after confirmation
  const confirmSubmitBid = async () => {
    if (!teamId || !pendingBidOrder || pendingBidAmount === null) return

    const orderId = pendingBidOrder.id
    const bidAmount = pendingBidAmount

    // Save to Supabase (skip in demo mode)
    if (!isDemoMode && !isRoundZeroSandbox) {
      // Keep DB stats aligned with local state before bid submission so
      // winner eligibility uses the same points players see on screen.
      const synced = await updateTeamStats(teamId, {
        credits,
        eco_points: ecoPoints,
        env_points: envPoints,
        soc_points: socPoints,
      })
      if (!synced) {
        setErrorMessage("Error syncing team stats before bid. Please try again.")
        setShowBidConfirm(false)
        setPendingBidOrder(null)
        setPendingBidAmount(null)
        setPendingMinBid(0)
        return
      }

      const success = await submitBid(teamId, orderId, currentRound, bidAmount)
      if (!success) {
          setErrorMessage("Error submitting bid. Please try again.")
        setShowBidConfirm(false)
        setPendingBidOrder(null)
        setPendingBidAmount(null)
        setPendingMinBid(0)
        return
      }
    }

    // Update local state
    setSubmittedBids((prev) => ({ ...prev, [orderId]: bidAmount }))
    setBidInputs({})
    
    setShowBidConfirm(false)
    setPendingBidOrder(null)
    setPendingBidAmount(null)
    setPendingMinBid(0)
    
    const updatedBidCount = Object.keys(submittedBids).length + 1
    setInfoMessage(
      `Bid of ${bidAmount} credits submitted for this order (${updatedBidCount}/${MAX_BIDS_PER_ROUND}).`
    )
  }

  // Handle bid amount change (just store the input string, don't submit)
  const handleBidChange = (orderId: string, value: string) => {
    setBidInputs((prev) => ({ ...prev, [orderId]: value }))
  }

  // Handle marking team as ready
  const handleMarkReady = async () => {
    if (showInfoMode) return
    if (!teamId) return

    if (isRoundZeroSandbox) {
      setErrorMessage("Round 1 has not started yet. This is the practice stage (Round 0).")
      return
    }
    
    if (isBankrupt) {
      setErrorMessage("You cannot mark ready while bankrupt.")
      return
    }

    // Check for collective action scenario - must contribute first
    const activeCollectiveAction = activeScenarios.find(s => s.effects?.type === "collectiveAction")
    if (activeCollectiveAction && myContribution === null) {
      setErrorMessage("Please add your contribution to the Fund Farmer Training before marking ready.")
      setShowContributionPrompt(true)
      setCurrentScenario(activeCollectiveAction)
      return
    }

    // Check if team has done any investments or bidding this round
    const hasInvestments = purchasedInvestments.size > 0
    const hasBids = Object.keys(submittedBids).length > 0
    
    // If no investments and no bids, show confirmation
    if (!hasInvestments && !hasBids) {
      setShowReadyConfirmModal(true)
      return
    }

    // Proceed with marking ready
    await proceedMarkReady()
  }

  const proceedMarkReady = async () => {
    if (!teamId) return
    setShowReadyConfirmModal(false)
    
    if (isDemoMode) {
      setIsReady(true)
      setInfoMessage("Demo mode: actions are local only and are not logged.")
      return
    }

    const success = await markTeamReady(teamId, currentRound)
    if (success) {
      setIsReady(true)
      setInfoMessage("You have marked yourself as ready. Waiting for other teams...")
    } else {
      setErrorMessage("Error marking ready. Please try again.")
    }
  }

  // End round - calculate winners and allocate rewards
  const handleEndRound = async () => {
    if (!teamId) return

    if (roundEnded) {
      // Check if there's an active collective action scenario and team hasn't contributed
      const activeCollectiveAction = activeScenarios.find(s => s.effects?.type === "collectiveAction")
      if (activeCollectiveAction && myContribution === null) {
        setShowContributionPrompt(true)
        setCurrentScenario(activeCollectiveAction)
        return // Don't advance until contribution is made
      }

      // Advance to next round
      const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
      const gameLength = getGameLength(gameMode)
      if (currentRound < gameLength) {
        const nextRound = currentRound + 1
        
        // Check for contribution results from previous round
        if (activeCollectiveAction && getScenarioAffectedRounds(activeCollectiveAction, gameMode).includes(currentRound)) {
          // Check if target was reached
          const allContribs = await getAllContributions(activeCollectiveAction.id, currentRound)
          const total = allContribs.reduce((sum, c) => sum + c.contribution_amount, 0)
          const targetReached = total >= getScaledCollectiveTarget(activeCollectiveAction)
          
          // Check if bonus was awarded (by checking if soc_points increased)
          const teamData = await loadTeamData(teamId)
          const bonusAwarded = targetReached // Simplified - in reality, check if points increased
          
          setContributionResult({ targetReached, bonusAwarded })
          setShowContributionResult(true)
        }
        
        setCurrentRound(nextRound)
        setRoundEnded(false)
        setSubmittedBids({})
        setBidInputs({})
        setShowScenario(false) // Will be shown by scenario check
        setMyContribution(null) // Reset for next round
        
        const roundIncome = getRoundIncome(nextRound, gameMode, gameDifficulty)
        const newCredits = credits + roundIncome

        await updateTeamStats(teamId, {
          current_round: nextRound,
          credits: newCredits,
        })
        
        setCredits(newCredits)
        
        await updateGameState({
          current_round: nextRound,
          round_ended: false,
        }, getScopedSessionName() || undefined)
      } else {
        if (typeof window !== "undefined") {
          const activeSession = localStorage.getItem("sessionName") || "default-session"
          const loanTakenKey = getLoanStorageKey("taken", teamId, activeSession)
          const loanSettledKey = getLoanStorageKey("settled", teamId, activeSession)
          const loanTaken = localStorage.getItem(loanTakenKey) === "1"
          const alreadySettled = localStorage.getItem(loanSettledKey) === "1"

          if (loanTaken && !alreadySettled) {
            const loanTerms = getLoanTerms(gameDifficulty)
            const creditsAfterRepayment = credits - loanTerms.repayment
            const updates: any = {
              credits: creditsAfterRepayment,
              is_bankrupt: false,
            }

            let settlementMessage = `Loan repayment processed: -${loanTerms.repayment} credits.`

            if (creditsAfterRepayment < 0) {
              updates.is_bankrupt = true
              setIsBankrupt(true)

              if (loanTerms.penaltyType === "env_points") {
                const newEnv = Math.max(0, envPoints - loanTerms.penaltyPoints)
                updates.env_points = newEnv
                setEnvPoints(newEnv)
                settlementMessage += ` You could not repay fully, so -${loanTerms.penaltyPoints} ENV points were applied.`
              } else {
                const newEco = Math.max(0, ecoPoints - loanTerms.penaltyPoints)
                updates.eco_points = newEco
                setEcoPoints(newEco)
                settlementMessage += ` You could not repay fully, so -${loanTerms.penaltyPoints} ECO points were applied.`
              }
            }
            if (creditsAfterRepayment >= 0) {
              setIsBankrupt(false)
            }

            await updateTeamStats(teamId, updates)
            setCredits(creditsAfterRepayment)
            localStorage.setItem(loanSettledKey, "1")
            setInfoMessage(settlementMessage)
          }
        }

        alert(`Game complete! You've finished all ${gameLength} rounds.`)
      }
      return
    }

    // Calculate winners for each order (multiplayer logic)
    // Only winners receive payment - they get the bid amount they bid
    const newWonOrders = new Set<string>()
    const results: Array<{
      orderId: string
      orderName: string
      bidAmount: number
      won: boolean
    }> = []
    const creditsBefore = credits

    // Get all bids for this round from all teams (filter by universe)
    const gameMode = typeof window !== "undefined" ? (localStorage.getItem("gameMode") || "executive") : "executive"
    const universe = typeof window !== "undefined" ? (localStorage.getItem("universe") || "").trim() : ""
    let currentSessionName: string | null = null
    try {
      const gameState = await getGameState(getScopedSessionName() || undefined)
      currentSessionName = (gameState?.session_name && !gameState?.session_end_time) ? gameState.session_name : null
    } catch (error) {
      console.error("Error getting game state for winners:", error)
    }
    const scopedUniverse = isLargeCohortGame(gameMode) ? (universe || undefined) : undefined
    const allTeams = await getAllTeams(gameMode, scopedUniverse, currentSessionName)
    const teamIds = allTeams.map(t => t.id)
    const allBids = await getAllBidsForRound(currentRound, teamIds.length > 0 ? teamIds : undefined)

    const provisionalWinners: Array<{
      orderId: string
      teamId: string
      bidAmount: number
      revenue: number
      minBid: number
    }> = []
    const orderCandidatesById = new Map<string, Bid[]>()

    for (const order of currentRoundOrders) {
      // Get all bids for this order
      const orderBids = allBids.filter(b => b.order_id === order.id)
      
      // Check if our team bid on this order
      const ourBid = submittedBids[order.id]
      if (ourBid) {
        // Track this order in results
        results.push({
          orderId: order.id,
          orderName: `${order.id}. ${order.name}`,
          bidAmount: ourBid,
          won: false, // Will update if we win
        })
      }
      
      if (orderBids.length === 0) continue

      // Get team stats for each bidder
      const bidsWithStats: Bid[] = orderBids.map(bid => {
        const team = allTeams.find(t => t.id === bid.team_id)
        return {
          orderId: bid.order_id,
          bidAmount: bid.bid_amount,
          teamId: bid.team_id, // Include team ID for winner identification
          teamCredits: team?.credits || 0,
          teamStats: {
            eco: team?.eco_points || 0,
            env: team?.env_points || 0,
            soc: team?.soc_points || 0,
          },
        }
      })
      orderCandidatesById.set(order.id, bidsWithStats)

      // Calculate winner using the full protocol
      const winner = calculateOrderWinner(order, bidsWithStats)
      
      if (winner && winner.teamId) {
        provisionalWinners.push({
          orderId: order.id,
          teamId: winner.teamId,
          bidAmount: winner.bidAmount,
          revenue: order.revenue,
          minBid: order.min_bid,
        })
      }
    }

    // A team may bid on up to 2 orders, but can win only 1.
    // Keep only the highest-income win candidate per team.
    const selectedWinnerByTeam = new Map<string, { orderId: string; bidAmount: number; revenue: number; minBid: number }>()
    for (const candidate of [...provisionalWinners].sort((a, b) => b.bidAmount - a.bidAmount)) {
      if (!selectedWinnerByTeam.has(candidate.teamId)) {
        selectedWinnerByTeam.set(candidate.teamId, {
          orderId: candidate.orderId,
          bidAmount: candidate.bidAmount,
          revenue: candidate.revenue,
          minBid: candidate.minBid,
        })
      }
    }

    // Re-allocate displaced order winners to next eligible teams (if available).
    const selectedOrderIds = new Set(
      Array.from(selectedWinnerByTeam.values()).map((selection) => selection.orderId)
    )
    const selectedTeamIds = new Set(selectedWinnerByTeam.keys())
    for (const order of currentRoundOrders) {
      if (selectedOrderIds.has(order.id)) continue
      const orderCandidates = orderCandidatesById.get(order.id) || []
      if (orderCandidates.length === 0) continue
      const remainingCandidates = orderCandidates.filter(
        (candidate) => candidate.teamId && !selectedTeamIds.has(candidate.teamId)
      )
      if (remainingCandidates.length === 0) continue
      const fallbackWinner = calculateOrderWinner(order, remainingCandidates)
      if (fallbackWinner?.teamId) {
        selectedWinnerByTeam.set(fallbackWinner.teamId, {
          orderId: order.id,
          bidAmount: fallbackWinner.bidAmount,
          revenue: order.revenue,
          minBid: order.min_bid,
        })
        selectedTeamIds.add(fallbackWinner.teamId)
        selectedOrderIds.add(order.id)
      }
    }
    const selectedWinnerByOrder = new Map<string, { teamId: string; bidAmount: number; revenue: number; minBid: number }>()
    selectedWinnerByTeam.forEach((selection, teamId) => {
      selectedWinnerByOrder.set(selection.orderId, {
        teamId,
        bidAmount: selection.bidAmount,
        revenue: selection.revenue,
        minBid: selection.minBid,
      })
    })

    for (const [orderId, winnerInfo] of selectedWinnerByOrder.entries()) {
      await recordWonOrder(winnerInfo.teamId, orderId, currentRound, winnerInfo.revenue)
      const winningTeam = allTeams.find((team) => team.id === winnerInfo.teamId)
      if (winningTeam) {
        const payoutCredits = getOrderPayoutCredits(
          { revenue: winnerInfo.revenue, min_bid: winnerInfo.minBid },
          winnerInfo.bidAmount,
          gameDifficulty
        )
        const newCredits = winningTeam.credits + payoutCredits
        winningTeam.credits = newCredits
        await updateTeamStats(winnerInfo.teamId, { credits: newCredits })
      }

      if (winnerInfo.teamId === teamId && submittedBids[orderId]) {
        newWonOrders.add(orderId)
        const resultIndex = results.findIndex((result) => result.orderId === orderId)
        if (resultIndex !== -1) {
          results[resultIndex].won = true
        }
      }
    }

    setWonOrders(newWonOrders)
    
    // Calculate final credits (after all wins/losses)
    // Only winners receive payment - payout scales by difficulty profile.
    let finalCredits = creditsBefore
    for (const result of results) {
      if (result.won) {
        const wonOrder = currentRoundOrders.find((order) => order.id === result.orderId)
        if (wonOrder) {
          finalCredits = finalCredits + getOrderPayoutCredits(wonOrder, result.bidAmount, gameDifficulty)
        }
      }
      // Lost: no payment (credits remain the same)
    }
    
    // Update credits state once with the final amount
    setCredits(finalCredits)
    
    // Check if team made progress this round (won orders OR purchased investments)
    const madeProgress = newWonOrders.size > 0 || investmentsPurchasedThisRound > 0
    
    // Load current team data to get consecutive_rounds_without_progress
    const currentTeamData = await loadTeamData(teamId)
    const currentConsecutiveRounds = currentTeamData?.consecutive_rounds_without_progress || 0
    
    let newConsecutiveRounds = madeProgress ? 0 : currentConsecutiveRounds + 1
    
    // Update team stats in Supabase
    await updateTeamStats(teamId, { 
      credits: finalCredits,
      consecutive_rounds_without_progress: newConsecutiveRounds,
    })
    
    // Set results state and show modal
    setRoundResults(results)
    setResultsCreditsBefore(creditsBefore)
    setResultsCreditsAfter(finalCredits)
    setShowResults(true)
    
    // Reset investments counter for next round
    setInvestmentsPurchasedThisRound(0)
    
    // Mark round as ended
    setRoundEnded(true)
    await updateGameState({ round_ended: true }, getScopedSessionName() || undefined)
  }

  if (sessionEndedForPlayer) {
    return (
      <div
        className="bg-slate-50"
        style={{
          position: "fixed",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1rem",
          zIndex: 9999,
        }}
      >
        <Card style={{ width: "100%", maxWidth: "560px", border: "1px solid #e5e7eb", borderRadius: "0.9rem", boxShadow: "0 10px 25px -5px rgba(0,0,0,0.08)", backgroundColor: "#ffffff" }}>
          <CardHeader style={{ textAlign: "center", paddingBottom: "0.8rem", paddingLeft: "2rem", paddingRight: "2rem", paddingTop: "1.7rem" }}>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "0.65rem" }}>
              <Image
                src="/equilibrium-logo-small.png"
                alt="Equilibrium Game Logo"
                width={84}
                height={84}
                style={{ objectFit: "contain" }}
                priority
              />
            </div>
            <CardTitle style={{ fontSize: "1.75rem", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.02em" }}>
              Session Ended!
            </CardTitle>
            <CardDescription style={{ fontSize: "0.95rem", color: "#475569", marginTop: "0.25rem", letterSpacing: "-0.01em", lineHeight: 1.6 }}>
              Thank you for playing Equilibrium. Please contact us for feedback and further communication!
            </CardDescription>
          </CardHeader>
          <CardContent style={{ display: "flex", justifyContent: "center", paddingTop: "0.3rem", paddingBottom: "1.85rem", paddingLeft: "2rem", paddingRight: "2rem" }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.9rem' }}>
              {surveyOptedIn && (
                <>
                  <p style={{ margin: 0, color: '#334155', fontSize: '0.94rem', fontWeight: 600, textAlign: 'center' }}>
                    Please complete the survey with your post-game reflections!
                  </p>
                  <Button
                    type="button"
                    onClick={() => window.open(POST_SURVEY_LINK, "_blank", "noopener,noreferrer")}
                    style={{
                      backgroundColor: '#0f172a',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '0.55rem',
                      padding: '0.62rem 1.05rem',
                      fontSize: '0.89rem',
                      fontWeight: '600',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      minWidth: '170px',
                      justifyContent: 'center'
                    }}
                  >
                    <ClipboardList className="h-4 w-4" />
                    Post-Game Survey
                  </Button>
                </>
              )}
              <Button
                type="button"
                onClick={() => router.push("/contact?from=player-ended")}
                style={{
                  backgroundColor: '#0f172a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '0.55rem',
                  minWidth: '170px',
                  padding: '0.62rem 1.05rem',
                  fontSize: '0.89rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  justifyContent: 'center'
                }}
              >
                <Mail className="h-4 w-4" />
                Contact Us
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (loading) {
    console.log("Rendering loading screen, loading state:", loading)
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="h-8 w-8 animate-spin text-emerald-600 mx-auto mb-4" />
          <p className="text-slate-600">Loading game data...</p>
          <p className="text-xs text-slate-400 mt-2">If this persists, check the browser console</p>
        </div>
      </div>
    )
  }
  

  return (
    <div className="min-h-screen bg-slate-50" style={{ backgroundColor: '#f8fafc', minHeight: '100vh' }}>
      <style jsx global>{`
        .how-to-play-modal-steps {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.65rem;
          width: 100%;
        }

        .how-to-play-modal-step {
          width: min(100%, 560px);
          max-width: 100%;
          box-sizing: border-box;
        }

        .pre-round-info-box {
          width: fit-content;
          max-width: calc(100vw - 1.5rem);
        }

        .round-zero-info-box {
          width: min(96vw, 820px);
          max-width: min(96vw, 820px);
        }

        .pre-round-info-text {
          white-space: nowrap;
        }

        .scenario-env-table-scroll {
          max-height: min(46vh, 320px);
          overflow-y: auto;
          overflow-x: hidden;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          padding-right: 0.15rem;
        }

        .scenario-env-table-header {
          position: sticky;
          top: 0;
          z-index: 5;
        }

        .team-portfolio-modal {
          display: flex;
          flex-direction: column;
          max-height: 90vh;
          min-height: 0;
        }

        .team-portfolio-body {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          padding-right: 0.2rem;
        }

        @media (max-width: 768px) {
          .pre-round-info-box {
            width: calc(100vw - 1rem) !important;
            max-width: calc(100vw - 1rem) !important;
          }

          .round-zero-info-box {
            width: calc(100vw - 0.5rem) !important;
            max-width: calc(100vw - 0.5rem) !important;
          }

          .pre-round-info-text {
            white-space: normal !important;
          }

          .scenario-env-table-scroll {
            max-height: min(44vh, 290px);
          }

          .how-to-play-modal-steps {
            align-items: stretch !important;
          }

          .how-to-play-modal-step {
            width: 100% !important;
          }

          /* Mobile header adjustments */
          .dashboard-header {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 1.25rem !important;
            padding: 1rem !important;
          }
          
          /* Change grid to single column on mobile */
          .dashboard-header-grid {
            grid-template-columns: 1fr !important;
            gap: 0.75rem !important;
            display: flex !important;
            flex-direction: column !important;
          }
          
          /* Row 1: Logo/Team name on left, Credits on right */
          .dashboard-header-left {
            justify-content: space-between !important;
            width: 100% !important;
            gap: 0.75rem !important;
            flex-direction: row !important;
            align-items: center !important;
            flex-wrap: wrap !important;
            min-width: 0 !important;
          }

          .dashboard-header-left > div:first-child {
            min-width: 0 !important;
          }

          .team-name {
            max-width: 8.5rem !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
          }
          
          /* Hide divider on mobile */
          .dashboard-header-left .header-divider {
            display: none !important;
          }
          
          /* Keep credits visible in left section, align to right */
          .dashboard-header-left > div:last-child {
            margin-left: auto !important;
          }
          
          /* Hide mobile credits in center section */
          .mobile-credits {
            display: none !important;
          }
          
          /* Row 2: Metrics (Eco, Env, Soc) - horizontal row, centered */
          .dashboard-header-center {
            justify-content: center !important;
            width: 100% !important;
            gap: 0.5rem !important;
            flex-wrap: wrap !important;
            padding: 0 !important;
            flex-direction: row !important;
            align-items: center !important;
          }
          
          /* Row 3: Round info - horizontal row, centered */
          .dashboard-header-right {
            justify-content: center !important;
            width: 100% !important;
            flex-wrap: wrap !important;
            gap: 0.5rem !important;
            flex-direction: row !important;
            align-items: center !important;
          }
          
          /* Round info buttons - same size and corner radius */
          .dashboard-header-right > div:first-child,
          .dashboard-header-right > [class*="Badge"] {
            padding: 0.5rem 1rem !important;
            border-radius: 0.375rem !important;
            min-width: fit-content !important;
            width: auto !important;
            height: auto !important;
            font-size: 0.875rem !important;
            font-weight: 500 !important;
          }
          
          /* Mobile metrics - smaller */
          .metric-box {
            padding: 0.375rem 0.5rem !important;
            font-size: 0.75rem !important;
          }
          
          .metric-icon {
            width: 1rem !important;
            height: 1rem !important;
          }
          
          .metric-value {
            font-size: 0.875rem !important;
          }
          
          /* Mobile main content */
          .dashboard-main {
            padding: 1rem 0.75rem !important;
            max-width: 100% !important;
          }
          
          /* Mobile tabs */
          .dashboard-tabs-list {
            width: 100% !important;
            max-width: 100% !important;
            gap: 0.25rem !important;
            justify-content: center !important;
            display: flex !important;
          }
          
          /* Center cards and grids */
          .dashboard-main > div > div[class*="grid"] {
            display: grid !important;
            grid-template-columns: 1fr !important;
            width: 100% !important;
            max-width: 100% !important;
            justify-items: center !important;
            margin: 0 auto !important;
          }
          
          .dashboard-main > div > div[class*="grid"] > div,
          .dashboard-main > div > div[class*="grid"] > [class*="Card"],
          .dashboard-main > div > div[class*="grid"] > [class*="card"] {
            width: 100% !important;
            max-width: 100% !important;
            margin-left: auto !important;
            margin-right: auto !important;
          }
          
          /* Center investment and order cards - ensure equal padding on both sides */
          .dashboard-main {
            padding-left: 1rem !important;
            padding-right: 1rem !important;
          }
          
          .dashboard-main > div > div[class*="grid"] {
            padding-left: 0 !important;
            padding-right: 0 !important;
            margin-left: 0 !important;
            margin-right: 0 !important;
          }
          
          .investment-card, .order-card {
            margin-left: 0 !important;
            margin-right: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
          }
          
          /* Ensure grid container is centered with equal padding */
          .dashboard-main > div > div[class*="grid"] {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 auto !important;
            padding: 0 !important;
          }
          
          /* Order cards layout: 3-2 on desktop, single column on mobile */
          .order-grid-container {
            width: 100% !important;
            max-width: 100% !important;
          }
          
          .order-grid-container .order-grid-row {
            grid-template-columns: 1fr !important;
            gap: 1rem !important;
            max-width: 100% !important;
          }
          
          /* Ensure purchase buttons are inside investment cards */
          .investment-card .card-content,
          .investment-card [class*="CardContent"] {
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            justify-content: space-between !important;
          }
          
          .dashboard-tab-trigger {
            padding: 0.5rem 0.75rem !important;
            font-size: 0.875rem !important;
            word-break: break-word !important;
            overflow-wrap: break-word !important;
            hyphens: none !important;
            white-space: normal !important;
          }
          
          /* Prevent word breaking in tab names - wrap whole words, no hyphenation */
          [class*="TabsTrigger"],
          [class*="tabs-trigger"],
          button[role="tab"],
          .dashboard-tab-trigger {
            word-break: break-word !important;
            overflow-wrap: break-word !important;
            hyphens: none !important;
            white-space: normal !important;
            text-align: center !important;
            line-height: 1.4 !important;
          }
          
          /* Specifically target tab trigger text content */
          [class*="TabsTrigger"] span,
          [class*="TabsTrigger"] *,
          .dashboard-tab-trigger span,
          .dashboard-tab-trigger * {
            word-break: break-word !important;
            overflow-wrap: break-word !important;
            hyphens: none !important;
            white-space: normal !important;
          }
          
          /* Mobile cards */
          .investment-card, .order-card {
            width: 100% !important;
            max-width: 100% !important;
            margin-bottom: 1rem !important;
            box-sizing: border-box !important;
            overflow-x: hidden !important;
          }
          
          /* Fix grid to prevent overflow */
          .grid {
            grid-template-columns: 1fr !important;
            width: 100% !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
          }
          
          /* Ensure all text fits - prevent hyphenation, use word wrapping instead */
          h1, h2, h3, h4, h5, h6, p, span, div {
            word-wrap: break-word !important;
            overflow-wrap: break-word !important;
            word-break: break-word !important;
            hyphens: none !important;
            max-width: 100% !important;
          }
          
          /* Prevent hyphenation in investment/order card titles */
          .investment-card h3,
          .order-card h3,
          [class*="Card"] h3 {
            word-break: break-word !important;
            overflow-wrap: break-word !important;
            hyphens: none !important;
            white-space: normal !important;
          }
          
          /* Fix button text overflow */
          button {
            white-space: normal !important;
            word-wrap: break-word !important;
            max-width: 100% !important;
          }
          
          /* Fix badge overflow */
          [class*="Badge"], [class*="badge"] {
            white-space: normal !important;
            word-wrap: break-word !important;
            max-width: 100% !important;
          }
          
          /* Mobile pop-ups */
          .modal-overlay {
            padding: 1rem !important;
          }
          
          .modal-content {
            width: calc(100% - 2rem) !important;
            max-width: calc(100vw - 2rem) !important;
            margin: 0 !important;
            padding: 1rem !important;
            max-height: 90vh !important;
            overflow-y: auto !important;
            min-width: auto !important;
            box-sizing: border-box !important;
          }
          
          /* Prevent horizontal overflow on all containers */
          .dashboard-main, main, section, div {
            max-width: 100vw !important;
            overflow-x: hidden !important;
            box-sizing: border-box !important;
          }
          
          /* Ensure cards fit within viewport */
          .investment-card, .order-card, [class*="Card"] {
            max-width: 100% !important;
            width: 100% !important;
            box-sizing: border-box !important;
            overflow-x: hidden !important;
          }
          
          /* Fix header to prevent overflow */
          .dashboard-header {
            max-width: 100vw !important;
            box-sizing: border-box !important;
            overflow-x: hidden !important;
          }
          
          /* Fix tabs to prevent overflow */
          .dashboard-tabs-list {
            max-width: 100% !important;
            box-sizing: border-box !important;
          }
          
          .modal-title {
            font-size: 1.125rem !important;
            margin-bottom: 0.75rem !important;
          }
          
          .modal-text {
            font-size: 0.875rem !important;
            line-height: 1.5 !important;
          }
          
          /* Mobile buttons */
          .modal-button {
            width: 100% !important;
            margin-top: 0.5rem !important;
            padding: 0.75rem !important;
          }

          /* Keep bid button label on one line on mobile */
          .order-submit-bid-btn {
            white-space: nowrap !important;
            word-break: keep-all !important;
            overflow-wrap: normal !important;
            min-width: fit-content !important;
            font-size: 0.8rem !important;
            padding: 0.45rem 0.65rem !important;
            line-height: 1.1 !important;
          }
          
          /* Hide divider on mobile */
          .header-divider {
            display: none !important;
          }

          .dashboard-info-button {
            display: none !important;
          }
        }

        /* Mobile landscape: show two cards per row for easier scanning */
        @media (orientation: landscape) and (max-height: 500px) and (pointer: coarse) {
          .investment-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 0.75rem !important;
          }

          .order-grid-container .order-grid-row.order-grid-row-multi {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 0.75rem !important;
            max-width: 100% !important;
          }

          .order-grid-container .order-grid-row.order-grid-row-single {
            grid-template-columns: 1fr !important;
            max-width: min(92vw, 420px) !important;
            margin-left: auto !important;
            margin-right: auto !important;
          }

          .dashboard-info-button {
            display: none !important;
          }
        }
        
        @media (max-width: 640px) {
          .team-strategy-modal {
            width: min(96vw, 540px) !important;
            max-height: 92vh !important;
            padding: 1rem !important;
          }

          .team-strategy-header {
            padding-bottom: 0.75rem !important;
          }

          .team-strategy-title {
            font-size: 1.2rem !important;
            line-height: 1.25 !important;
            text-align: center !important;
            margin: 0 !important;
            white-space: normal !important;
          }

          .team-strategy-subtitle {
            text-align: center !important;
          }

          .team-strategy-question {
            font-size: 0.9rem !important;
            line-height: 1.4 !important;
          }

          .team-strategy-option {
            gap: 0.6rem !important;
            padding: 0.65rem !important;
          }

          .team-strategy-option input[type="radio"] {
            width: 1rem !important;
            height: 1rem !important;
            margin-top: 0.2rem !important;
            flex: 0 0 auto !important;
          }

          .team-strategy-option-text {
            font-size: 0.82rem !important;
            line-height: 1.35 !important;
          }

          .team-strategy-footer {
            padding-top: 0.25rem !important;
          }

          .team-strategy-continue {
            width: 100% !important;
            min-height: 2.5rem !important;
            font-size: 0.95rem !important;
          }
        }

        @media (max-width: 480px) {
          /* Extra small mobile */
          .dashboard-header {
            padding: 0.75rem !important;
          }
          
          .metric-box {
            padding: 0.25rem 0.375rem !important;
            font-size: 0.7rem !important;
          }
          
          .dashboard-tab-trigger {
            padding: 0.5rem !important;
            font-size: 0.8rem !important;
          }
          
          .team-name {
            font-size: 1rem !important;
          }
          
          .credits-text {
            font-size: 1.25rem !important;
          }
        }
      `}</style>
      {/* Countdown Overlay removed - it was blocking access to the screen. Beeping only in last 15 seconds. */}

      {/* Badge Path Opt-In Popup (Round 1) */}
      {showBadgePathOptIn && currentScenario && currentScenario.id === "3-badge" && (
        <div className="modal-overlay fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="modal-content team-strategy-modal max-h-[90vh] overflow-y-auto bg-white shadow-xl" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '1.5rem', boxSizing: 'border-box' }}>
            <CardHeader className="team-strategy-header" style={{ padding: '0 0 1rem 0' }}>
              <CardTitle className="modal-title team-strategy-title" style={{ fontSize: '1.5rem', fontWeight: '600', color: '#059669', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>
                Team Strategy
              </CardTitle>
              <CardDescription className="team-strategy-subtitle" style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                Round {currentRound} - Optional Path
              </CardDescription>
            </CardHeader>
            <CardContent style={{ padding: '0 0 1.5rem 0' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {gameDifficulty === "challenging" && (
                  <div style={{ backgroundColor: '#f1f5f9', padding: '1rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
                    <p style={{ fontSize: '0.875rem', color: '#334155', letterSpacing: '-0.02em', lineHeight: '1.75', whiteSpace: 'pre-line', margin: 0 }}>
                      {currentScenario.briefing}
                    </p>
                  </div>
                )}
                <p className="team-strategy-question" style={{ margin: 0, color: '#334155', fontSize: '0.95rem', lineHeight: '1.45', fontWeight: 500 }}>
                  What is the most suitable statement for your team?
                </p>
                {[
                  {
                    id: "eco" as const,
                    text: "Our team is ECO-dominant, we aim market leadership, we want to win the game and the gift.",
                  },
                  {
                    id: "sustainable" as const,
                    text: "Our team is sustainability-dominant, we prioritise green and humane practices in our business.",
                  },
                  {
                    id: "balanced" as const,
                    text: "We care for environmental and social practices in our business, however we will follow a balanced strategy and still win the game.",
                  },
                ].map((option) => (
                  <label
                    key={option.id}
                    className="team-strategy-option"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.65rem',
                      border: introStrategyChoice === option.id ? '1px solid #059669' : '1px solid #e2e8f0',
                      backgroundColor: introStrategyChoice === option.id ? '#ecfdf5' : '#f8fafc',
                      borderRadius: '0.5rem',
                      padding: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      name="introTeamStrategy"
                      checked={introStrategyChoice === option.id}
                      onChange={() => {
                        setIntroStrategyChoice(option.id)
                        setBadgePathOptedIn(option.id !== "eco")
                      }}
                      style={{ marginTop: '0.15rem' }}
                    />
                    <span className="team-strategy-option-text" style={{ fontSize: '0.875rem', color: '#334155', letterSpacing: '-0.02em', lineHeight: '1.45' }}>
                      {option.text}
                    </span>
                  </label>
                ))}
              </div>
            </CardContent>
            <CardFooter className="team-strategy-footer" style={{ padding: '0', display: 'flex', justifyContent: 'center' }}>
              <Button
                className="team-strategy-continue"
                onClick={async () => {
                  if (!introStrategyChoice) {
                    setErrorMessage("Please select one team strategy option to continue.")
                    return
                  }
                  if (teamId) {
                    const normalizedStrategy: "eco" | "sust" | "balanced" =
                      introStrategyChoice === "eco"
                        ? "eco"
                        : introStrategyChoice === "sustainable"
                          ? "sust"
                          : "balanced"
                    await setTeamStrategyProfile(teamId, normalizedStrategy)
                    setBadgePathOptedIn(normalizedStrategy !== "eco")
                  }
                  // Mark as shown even if user didn't opt in, so it doesn't reappear
                  setBadgePathOptInShownForRound(1)
                  setShowBadgePathOptIn(false)
                  setCurrentScenario(null)
                }}
                style={{ 
                  backgroundColor: '#0f172a', 
                  color: '#ffffff', 
                  border: 'none', 
                  borderRadius: '0.5rem', 
                  padding: '0.5rem 2rem', 
                  fontSize: '0.875rem', 
                  fontWeight: '500', 
                  cursor: 'pointer',
                  letterSpacing: '-0.02em',
                  minWidth: '120px'
                }}
              >
                Continue
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Scenario Popup */}
      {showScenario && currentScenario && (
        <div className="fixed inset-0 flex items-center justify-center modal-overlay" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="max-h-[90vh] overflow-y-auto bg-white shadow-xl relative modal-content" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: '100%', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px', boxSizing: 'border-box' }}>
            {/* Close Button */}
            <button
              onClick={() => setShowScenario(false)}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardHeader style={{ padding: '0 0 12px 0', paddingRight: '2.5rem' }}>
              <CardTitle className="text-2xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px' }}>
                {currentScenario.headline}
              </CardTitle>
              <CardDescription style={{ color: '#6b7280', fontSize: '0.875rem' }}>Round {currentRound} Scenario</CardDescription>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent className="space-y-4" style={{ padding: '0' }}>
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                <p className="text-slate-700 whitespace-pre-line leading-relaxed" style={{ fontSize: '0.875rem', color: '#374151', lineHeight: '1.75' }}>
                  {currentScenario.briefing}
                </p>
              </div>
              {currentScenario.effects && (
                <div className="bg-amber-50 p-4 rounded-lg border border-amber-200">
                  <p className="text-sm font-semibold text-amber-800 mb-2">Game Effect:</p>
                  <p className="text-sm text-amber-700">
                    {currentScenario.effects.requiredInvestment && Array.isArray(currentScenario.effects.orderTypes) ? (
                      <>For the next {currentScenario.effects.duration} rounds, all {currentScenario.effects.orderTypes.join(" & ")} orders require the investment: <strong>{currentScenario.effects.requiredInvestment}</strong></>
                    ) : currentScenario.effects.type === "collectiveAction" ? (
                      <>If all teams contribute a total of {getScaledCollectiveTarget(currentScenario)} credits, everyone receives +{scaleCollectiveBonusPoints(currentScenario.effects.bonusPoints, gameDifficulty)} {currentScenario.effects.bonusType === "soc_points" ? "Social" : currentScenario.effects.bonusType === "env_points" ? "Environmental" : "Economic"} Points. If the target is not met, all contributions are lost.</>
                    ) : currentScenario.effects.prioritizationType === "env_points" && Array.isArray(currentScenario.effects.orderTypes) ? (
                      <>For the next {currentScenario.effects.duration} rounds, all {currentScenario.effects.orderTypes.join(" & ")} orders will prioritize teams with higher environmental efficiency scores.</>
                    ) : (
                      <>Scenario effects are now active for this round.</>
                    )}
                  </p>
                </div>
              )}
              {currentScenario.effects?.type === "collectiveAction" && (
                <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                  <p className="text-sm font-semibold text-blue-800 mb-3">Fund Farmer Training - Contribution</p>
                  
                  {/* Contribution Button */}
                  {myContribution === null ? (
                    <Button
                      onClick={() => setShowContributionModal(true)}
                      className="w-full bg-blue-600 hover:bg-blue-700"
                    >
                      Add Contribution
                    </Button>
                  ) : (
                    <div className="bg-green-50 p-3 rounded-lg border border-green-300">
                      <p className="text-sm text-green-800 font-semibold">
                        ✓ You have contributed {myContribution} credits
                      </p>
                      <Button
                        onClick={() => setShowContributionModal(true)}
                        variant="outline"
                        size="sm"
                        className="mt-2"
                      >
                        Change Contribution
                      </Button>
                    </div>
                  )}
                </div>
              )}
              {currentScenario.effects?.showLeaderboard && (
                <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                  <p className="text-sm font-bold text-green-900 mb-3 text-center">
                    {isLargeCohortGame(gameMode)
                      ? "Environmental Order (Your Universe)"
                      : "Environmental Order"}
                  </p>
                  {environmentalLeaderboard.length > 0 ? (
                    <div className="space-y-2 scenario-env-table">
                      <div className="scenario-env-table-scroll">
                        <div
                          className="grid items-center px-3 py-2 rounded-lg border border-green-300 bg-green-100 scenario-env-table-header"
                          style={{ gridTemplateColumns: "56px minmax(0, 1fr) 90px" }}
                        >
                          <p className="text-xs font-bold text-green-900 text-center" style={{ margin: 0 }}>No.</p>
                          <p className="text-xs font-bold text-green-900" style={{ margin: 0 }}>Team Name</p>
                          <p className="text-xs font-bold text-green-900 text-right" style={{ margin: 0 }}>Env</p>
                        </div>
                        {environmentalLeaderboard.map((team, index) => (
                          <div
                            key={team.id}
                            className={`grid items-center p-3 rounded-lg ${
                              team.id === teamId
                                ? "bg-green-100 border-2 border-green-400"
                                : "bg-white border border-green-200"
                            }`}
                            style={{ gridTemplateColumns: "56px minmax(0, 1fr) 90px" }}
                          >
                            <p
                              className={`text-sm font-bold text-center ${
                                team.id === teamId ? "text-green-800" : "text-slate-700"
                              }`}
                              style={{ margin: 0 }}
                            >
                              {index + 1}
                            </p>
                            <p
                              className={`text-sm font-medium ${
                                team.id === teamId ? "text-green-800 font-bold" : "text-slate-800"
                              }`}
                              style={{ margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                              title={team.team_name}
                            >
                              {team.team_name}
                              {team.id === teamId && " (You)"}
                            </p>
                            <p
                              className={`text-sm font-bold text-right ${
                                team.id === teamId ? "text-green-700" : "text-slate-700"
                              }`}
                              style={{ margin: 0 }}
                            >
                              {team.env_points || 0}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-green-700">
                      No environmental order is available yet for your current scope.
                    </p>
                  )}
                </div>
              )}
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end' }}>
              <Button 
                onClick={() => setShowScenario(false)} 
                className="w-full" 
                size="lg"
                style={{ width: '100%', backgroundColor: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                I Understand
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Contribution Modal */}
      {showContributionModal && currentScenario && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}>
          <Card className="bg-white shadow-xl" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative' }}>
            <CardHeader>
              <CardTitle className="text-xl">Fund Farmer Training - Add Contribution</CardTitle>
              <CardDescription>Enter your contribution amount (0 to skip)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Contribution Amount</label>
                <Input
                  type="number"
                  min="0"
                  max={credits}
                  placeholder="Enter amount (0 to skip)"
                  value={contributionAmount}
                  onChange={(e) => setContributionAmount(e.target.value)}
                />
                <p className="text-xs text-slate-500 mt-1">
                  You have {credits} credits available. Enter 0 if you don't want to contribute.
                </p>
              </div>
            </CardContent>
            <CardFooter className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setShowContributionModal(false)
                  setContributionAmount("")
                }}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onClick={async () => {
                  const amount = parseInt(contributionAmount) || 0
                  if (amount < 0 || amount > credits) {
                    alert("Please enter a valid amount (0-" + credits + " credits)")
                    return
                  }
                  if (!teamId) return
                  
                  if (amount === 0) {
                    // Submit 0 contribution
                    const success = await submitContribution(teamId, currentScenario.id, currentRound, 0)
                    if (success) {
                      setMyContribution(0)
                      setShowContributionModal(false)
                      setContributionAmount("")
                    }
                  } else {
                    const success = await submitContribution(teamId, currentScenario.id, currentRound, amount)
                    if (success) {
                      // Deduct credits immediately
                      const newCredits = credits - amount
                      setCredits(newCredits)
                      await updateTeamStats(teamId, { credits: newCredits })
                      setMyContribution(amount)
                      setShowContributionModal(false)
                      setContributionAmount("")
                    } else {
                      alert("Failed to submit contribution. Please try again.")
                    }
                  }
                }}
                className="flex-1"
                disabled={contributionAmount === "" || parseInt(contributionAmount) < 0 || parseInt(contributionAmount) > credits}
              >
                Submit
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Investment Confirmation Modal */}
      {showInvestmentConfirm && pendingInvestment && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px', boxSizing: 'border-box' }}>
            {/* Close Button */}
            <button
              onClick={() => {
                setShowInvestmentConfirm(false)
                setPendingInvestment(null)
              }}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardHeader style={{ padding: '0 0 12px 0', paddingRight: '2.5rem' }}>
              <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px' }}>
                {purchasedInvestments.has(pendingInvestment.id) ? "Remove Investment?" : "Confirm Purchase?"}
              </CardTitle>
              <CardDescription style={{ color: '#6b7280', fontSize: '0.875rem' }}>
                {purchasedInvestments.has(pendingInvestment.id)
                  ? "Are you sure you want to remove this investment?"
                  : "Are you sure you want to purchase this investment?"}
              </CardDescription>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <h4 className="font-semibold text-slate-800 mb-3" style={{ fontWeight: '600', color: '#1e293b', fontSize: '0.875rem', marginBottom: '12px' }}>{pendingInvestment.id}. {pendingInvestment.name}</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.875rem', color: '#475569', marginBottom: '12px' }}>
                <p style={{ margin: 0, fontSize: '0.875rem' }}><span className="font-medium" style={{ fontWeight: '500' }}>Cost:</span> {pendingInvestment.cost} Credits</p>
                {pendingInvestment.eco_points > 0 && (
                  <p style={{ margin: 0, fontSize: '0.875rem' }}><span className="font-medium" style={{ fontWeight: '500' }}>+{pendingInvestment.eco_points} Points:</span> Eco</p>
                )}
                {pendingInvestment.env_points > 0 && (
                  <p style={{ margin: 0, fontSize: '0.875rem' }}><span className="font-medium" style={{ fontWeight: '500' }}>+{pendingInvestment.env_points} Points:</span> Env</p>
                )}
                {pendingInvestment.soc_points > 0 && (
                  <p style={{ margin: 0, fontSize: '0.875rem' }}><span className="font-medium" style={{ fontWeight: '500' }}>+{pendingInvestment.soc_points} Points:</span> Soc</p>
                )}
              </div>
            </CardContent>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <div style={{ padding: '0' }}>
              {!purchasedInvestments.has(pendingInvestment.id) && (
                <p style={{ fontSize: '0.75rem', color: '#475569', margin: 0 }}>
                  Your current credits: <span className="font-semibold" style={{ fontWeight: '600' }}>{credits} Cr</span>
                  {credits < pendingInvestment.cost && (
                    <span className="text-red-600 ml-2" style={{ color: '#dc2626', marginLeft: '0.5rem' }}>(Insufficient credits)</span>
                  )}
                </p>
              )}
              {purchasedInvestments.has(pendingInvestment.id) && (
                <p style={{ fontSize: '0.75rem', color: '#475569', margin: 0 }}>
                  You will receive a refund of <span className="font-semibold" style={{ fontWeight: '600' }}>{pendingInvestment.cost} Credits</span> and lose the associated points.
                </p>
              )}
            </div>
            <CardFooter className="flex gap-2 justify-end" style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.5rem' }}>
              <Button
                variant="outline"
                onClick={() => {
                  setShowInvestmentConfirm(false)
                  setPendingInvestment(null)
                }}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', border: '1px solid #d1d5db', backgroundColor: '#ffffff', color: '#374151' }}
              >
                Cancel
              </Button>
              <Button
                onClick={confirmPurchaseInvestment}
                disabled={!purchasedInvestments.has(pendingInvestment.id) && credits < pendingInvestment.cost}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
              >
                {purchasedInvestments.has(pendingInvestment.id) ? "Yes, Remove" : "Yes, Purchase"}
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Bid Confirmation Modal */}
      {showBidConfirm && pendingBidOrder && pendingBidAmount !== null && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px', boxSizing: 'border-box' }}>
            {/* Close Button */}
            <button
              onClick={() => {
                setShowBidConfirm(false)
                setPendingBidOrder(null)
                setPendingBidAmount(null)
                setPendingMinBid(0)
              }}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardHeader style={{ padding: '0 0 12px 0', paddingRight: '2.5rem' }}>
              <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px' }}>Confirm Bid Submission?</CardTitle>
              <CardDescription style={{ color: '#6b7280', fontSize: '0.875rem' }}>Are you sure you want to submit this bid?</CardDescription>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <h4 className="font-semibold text-slate-800 mb-3" style={{ fontWeight: '600', color: '#1e293b', fontSize: '0.875rem', marginBottom: '12px' }}>{pendingBidOrder.id}. {pendingBidOrder.name}</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.875rem', color: '#475569', marginBottom: '12px' }}>
                <p style={{ margin: 0, fontSize: '0.875rem' }}><span className="font-medium" style={{ fontWeight: '500' }}>Revenue:</span> {pendingBidOrder.revenue} Credits</p>
                <p style={{ margin: 0, fontSize: '0.875rem' }}><span className="font-medium" style={{ fontWeight: '500' }}>Your Bid:</span> {pendingBidAmount} Credits</p>
                <p style={{ margin: 0, fontSize: '0.875rem' }}><span className="font-medium" style={{ fontWeight: '500' }}>Minimum Bid:</span> {Math.ceil(pendingMinBid)} Credits</p>
                {pendingBidOrder.requirement_type && (
                  <p style={{ margin: 0, fontSize: '0.875rem' }}>
                    <span className="font-medium" style={{ fontWeight: '500' }}>Requirement:</span>{" "}
                    {getRequirementDisplay(pendingBidOrder)}
                  </p>
                )}
              </div>
            </CardContent>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <div style={{ padding: '0' }}>
              <div className="bg-blue-50 p-3 rounded-lg border border-blue-200" style={{ backgroundColor: '#eff6ff', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #bfdbfe' }}>
                <p style={{ fontSize: '0.75rem', color: '#1e40af', margin: 0 }}>
                  <span className="font-semibold" style={{ fontWeight: '600' }}>Note:</span> You can only submit one bid per round. 
                  If you win this order, you will receive {pendingBidAmount} credits as payment.
                </p>
              </div>
            </div>
            <CardFooter className="flex gap-2 justify-end" style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.5rem' }}>
              <Button
                variant="outline"
                onClick={() => {
                  setShowBidConfirm(false)
                  setPendingBidOrder(null)
                  setPendingBidAmount(null)
                  setPendingMinBid(0)
                }}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', border: '1px solid #d1d5db', backgroundColor: '#ffffff', color: '#374151' }}
              >
                Cancel
              </Button>
              <Button
                onClick={confirmSubmitBid}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
              >
                Yes, Submit Bid
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Reward Pool Result Popup (shown at start of round after reward distribution) */}
      {showRewardPoolResult && rewardPoolResult && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative' }}>
            <CardHeader>
              <CardTitle className="text-xl flex items-center gap-2">
                <Trophy className="h-6 w-6 text-yellow-500" /> Carbon Bonus Pool Results
              </CardTitle>
              <CardDescription>Reward Distribution</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-300">
                <p className="text-yellow-800 font-semibold mb-2 text-lg">
                  🎉 Congratulations! You ranked #{rewardPoolResult.rank}!
                </p>
                <p className="text-yellow-700 mb-2">
                  Your Environmental Score: <span className="font-bold">{rewardPoolResult.score} points</span>
                </p>
                <p className="text-yellow-700">
                  You have received <span className="font-bold text-yellow-900">{rewardPoolResult.credits} Credits</span> from the Carbon Bonus Pool!
                </p>
              </div>
            </CardContent>
            <CardFooter>
              <Button onClick={() => setShowRewardPoolResult(false)} className="w-full" style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem' }}>
                OK
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Contribution Result Popup (shown at start of next round) */}
      {showContributionResult && contributionResult && (
        <div className="fixed inset-0 flex items-center justify-center modal-overlay" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative modal-content" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: '100%', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '1.5rem', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
            <button
              onClick={() => setShowContributionResult(false)}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer', zIndex: 1 }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardHeader style={{ padding: '0 0 1rem 0', paddingRight: '2.5rem' }}>
              <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '0.5rem' }}>
                {contributionResult.targetReached ? "✓ Target Reached!" : "✗ Target Not Met"}
              </CardTitle>
              <CardDescription style={{ fontSize: '0.875rem', color: '#64748b' }}>Fund Farmer Training Results</CardDescription>
            </CardHeader>
            <CardContent style={{ padding: '0 0 1.5rem 0' }}>
              {contributionResult.targetReached ? (
                <div style={{ backgroundColor: '#ecfdf5', padding: '1rem', borderRadius: '0.5rem', border: '1px solid #86efac' }}>
                  <p style={{ color: '#166534', fontWeight: '600', marginBottom: '0.5rem', fontSize: '0.875rem', lineHeight: '1.5' }}>
                    Congratulations! The collective target of {getScaledCollectiveTarget(currentScenario)} credits was reached.
                  </p>
                  <p style={{ color: '#15803d', fontSize: '0.875rem', lineHeight: '1.5', margin: 0 }}>
                    All teams have received +10 Social Points as a bonus.
                  </p>
                </div>
              ) : (
                <div style={{ backgroundColor: '#fef2f2', padding: '1rem', borderRadius: '0.5rem', border: '1px solid #fca5a5' }}>
                  <p style={{ color: '#991b1b', fontWeight: '600', marginBottom: '0.5rem', fontSize: '0.875rem', lineHeight: '1.5' }}>
                    The collective target of {getScaledCollectiveTarget(currentScenario)} credits was not reached.
                  </p>
                  <p style={{ color: '#b91c1c', fontSize: '0.875rem', lineHeight: '1.5', margin: 0 }}>
                    All contributed credits have been lost. No bonus points were awarded.
                  </p>
                </div>
              )}
            </CardContent>
            <CardFooter style={{ padding: '0', display: 'flex', justifyContent: 'center' }}>
              <Button 
                onClick={() => setShowContributionResult(false)} 
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1.5rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none', width: '100%' }}
              >
                Continue
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Contribution Prompt (when trying to advance without contributing) */}
      {showContributionPrompt && currentScenario && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative' }}>
            <CardHeader>
              <CardTitle className="text-xl">Contribution Required</CardTitle>
              <CardDescription>Fund Farmer Training</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-slate-700 mb-4">
                Do you want to add any contribution to the "Fund Farmer Training"? If no, please state 0.
              </p>
              <div className="space-y-2">
                <label className="text-sm font-medium">Contribution Amount</label>
                <Input
                  type="number"
                  min="0"
                  max={credits}
                  placeholder="Enter amount (0 to skip)"
                  value={contributionAmount}
                  onChange={(e) => setContributionAmount(e.target.value)}
                />
              </div>
            </CardContent>
            <CardFooter className="flex gap-2">
              <Button
                variant="outline"
                onClick={async () => {
                  // Submit 0 if they click cancel
                  if (!teamId) return
                  await submitContribution(teamId, currentScenario.id, currentRound, 0)
                  setMyContribution(0)
                  setShowContributionPrompt(false)
                  setContributionAmount("")
                }}
                className="flex-1"
              >
                No Contribution (0)
              </Button>
              <Button
                onClick={async () => {
                  const amount = parseInt(contributionAmount) || 0
                  if (amount < 0 || amount > credits) {
                    alert("Please enter a valid amount (0-" + credits + " credits)")
                    return
                  }
                  if (!teamId) return
                  
                  const success = await submitContribution(teamId, currentScenario.id, currentRound, amount)
                  if (success) {
                    if (amount > 0) {
                      const newCredits = credits - amount
                      setCredits(newCredits)
                      await updateTeamStats(teamId, { credits: newCredits })
                    }
                    setMyContribution(amount)
                    setShowContributionPrompt(false)
                    setContributionAmount("")
                  } else {
                    alert("Failed to submit contribution. Please try again.")
                  }
                }}
                className="flex-1"
                disabled={contributionAmount === "" || parseInt(contributionAmount) < 0 || parseInt(contributionAmount) > credits}
              >
                Submit
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Team Portfolio Popup */}
      {showPortfolio && (
        <div className="fixed inset-0 flex items-center justify-center modal-overlay" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative modal-content team-portfolio-modal" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 560px)', maxWidth: '560px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            {/* Close Button */}
            <button
              onClick={() => setShowPortfolio(false)}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardHeader style={{ padding: '0 0 12px 0', paddingRight: '2.5rem' }}>
              <CardTitle className="text-2xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px' }}>
                Team Portfolio
              </CardTitle>
              <CardDescription style={{ color: '#6b7280', fontSize: '0.875rem' }}>Your strategic investments and won orders</CardDescription>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent className="space-y-6 team-portfolio-body" style={{ padding: '0' }}>
              {/* Investments Section */}
              <div>
                <h3 className="text-lg font-semibold text-slate-800 mb-3 flex items-center gap-2" style={{ fontWeight: '600', color: '#1e293b', fontSize: '0.875rem', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Leaf className="h-4 w-4 text-emerald-600" style={{ width: '1rem', height: '1rem', color: '#10b981' }} />
                  Strategic Investments ({portfolioInvestments.length})
                </h3>
                {portfolioInvestments.length === 0 ? (
                  <p className="text-slate-500 py-4" style={{ fontSize: '0.875rem', color: '#64748b', paddingTop: '1rem', paddingBottom: '1rem' }}>No investments purchased yet.</p>
                ) : (
                  <div className="space-y-2" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%' }}>
                    {portfolioInvestments.map((investment) => {
                      const investmentColor = (investment as any).color || '#e2e8f0'
                      const hasSubmittedBid = Object.keys(submittedBids).length > 0
                      const canCancelFromPortfolio = !roundEnded && !hasSubmittedBid && cancellableInvestmentIds.has(investment.id)
                      return (
                        <Card 
                          key={investment.id} 
                          className="border border-slate-200 bg-white shadow-sm relative"
                          onClick={() => {
                            if (canCancelFromPortfolio) {
                              setPendingInvestment(investment)
                              setShowInvestmentConfirm(true)
                              return
                            }
                            if (hasSubmittedBid) {
                              setInfoMessage("You cannot cancel investments after submitting a bid.")
                              return
                            }
                            setInfoMessage("Only investments purchased in this round can be cancelled before bidding.")
                          }}
                          style={{ 
                            border: `4px solid ${investmentColor}`, 
                            backgroundColor: '#ffffff', 
                            borderRadius: '0.5rem', 
                            boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
                            position: 'relative',
                            padding: '0.75rem',
                            width: '100%',
                            maxWidth: '100%',
                            boxSizing: 'border-box',
                            cursor: canCancelFromPortfolio ? 'pointer' : 'default'
                          }}
                        >
                          <Star 
                            className="absolute -top-2 -right-2 h-5 w-5 text-yellow-500 fill-yellow-400" 
                            style={{ 
                              position: 'absolute', 
                              top: '-0.5rem', 
                              right: '-0.5rem', 
                              width: '1.25rem', 
                              height: '1.25rem', 
                              color: '#f59e0b',
                              fill: '#fbbf24',
                              zIndex: 10
                            }} 
                          />
                          <CardContent style={{ padding: '0' }}>
                            <h4 className="font-semibold text-slate-800 mb-2" style={{ fontWeight: '600', color: '#1e293b', fontSize: '0.875rem', marginBottom: '0.5rem' }}>{investment.id}. {investment.name}</h4>
                            <div className="flex items-center gap-2 flex-wrap" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <Badge className="bg-emerald-600 text-white" style={{ backgroundColor: '#059669', color: '#ffffff', padding: '0.25rem 0.5rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500' }}>
                                {investment.cost} Cr
                              </Badge>
                              <Badge variant="secondary" className="bg-yellow-50 text-yellow-700" style={{ backgroundColor: '#fffbeb', color: '#a16207', padding: '0.25rem 0.5rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500' }}>
                                {formatPointDelta(investment.eco_points)} Eco
                              </Badge>
                              <Badge variant="secondary" className="bg-emerald-50 text-emerald-700" style={{ backgroundColor: '#ecfdf5', color: '#047857', padding: '0.25rem 0.5rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500' }}>
                                {formatPointDelta(investment.env_points)} Env
                              </Badge>
                              <Badge variant="secondary" className="bg-orange-50 text-orange-700" style={{ backgroundColor: '#fff7ed', color: '#c2410c', padding: '0.25rem 0.5rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500' }}>
                                {formatPointDelta(investment.soc_points)} Soc
                              </Badge>
                            </div>
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                )}
              </div>

              <div style={{ borderTop: '1px solid #e5e7eb', margin: '16px 0' }}></div>

              {/* Won Orders Section */}
              <div>
                <h3 className="text-lg font-semibold text-slate-800 mb-3 flex items-center gap-2" style={{ fontWeight: '600', color: '#1e293b', fontSize: '0.875rem', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" style={{ width: '1rem', height: '1rem', color: '#10b981' }} />
                  Won Orders ({portfolioWonOrders.length})
                </h3>
                {portfolioWonOrders.length === 0 ? (
                  <p className="text-slate-500 py-4" style={{ fontSize: '0.875rem', color: '#64748b', paddingTop: '1rem', paddingBottom: '1rem' }}>No orders won yet.</p>
                ) : (
                  <div className="space-y-2" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%' }}>
                    {portfolioWonOrders.map(({ order, round, revenue }) => {
                      const isPremium = order.id.startsWith("P")
                      let backgroundStyle: React.CSSProperties = {}
                      if (isPremium) {
                        backgroundStyle.background = 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 25%, #fde68a 50%, #fef3c7 75%, #fffbeb 100%)'
                        backgroundStyle.backgroundSize = '200% 200%'
                        backgroundStyle.animation = 'shimmer 3s ease-in-out infinite'
                      } else {
                        backgroundStyle.backgroundColor = '#ffffff'
                      }
                      return (
                        <Card 
                          key={`${order.id}-${round}`} 
                          className="border-emerald-200 bg-emerald-50 relative"
                          style={{ 
                            border: '1px solid #10b981', 
                            ...backgroundStyle,
                            borderRadius: '0.5rem', 
                            boxShadow: isPremium ? '0 2px 4px 0 rgba(245, 158, 11, 0.2), 0 1px 2px 0 rgba(0, 0, 0, 0.1)' : '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
                            position: 'relative',
                            padding: '0.75rem',
                            width: '100%',
                            maxWidth: '100%',
                            boxSizing: 'border-box'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                            <h4 className="font-semibold text-slate-800" style={{ fontWeight: '600', color: '#1e293b', fontSize: '0.875rem' }}>{order.id}. {order.name}</h4>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                              <Badge variant="secondary" className="bg-slate-100 text-slate-700" style={{ backgroundColor: '#f1f5f9', color: '#475569', padding: '0.125rem 0.375rem', borderRadius: '9999px', fontSize: '0.625rem', fontWeight: '500' }}>
                                Round {round}
                              </Badge>
                              <Star 
                                className="h-4 w-4 text-yellow-500 fill-yellow-400" 
                                style={{ 
                                  width: '1rem', 
                                  height: '1rem', 
                                  color: '#f59e0b',
                                  fill: '#fbbf24',
                                  marginLeft: '0.25rem'
                                }} 
                              />
                            </div>
                          </div>
                          <p className="text-xs text-slate-600 mb-2" style={{ fontSize: '0.75rem', color: '#475569', marginBottom: '0.5rem' }}>{order.description}</p>
                          <div className="flex items-center gap-2 flex-wrap" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <Badge className="bg-emerald-600 text-white" style={{ backgroundColor: '#059669', color: '#ffffff', padding: '0.25rem 0.5rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500' }}>
                              {revenue} Cr
                            </Badge>
                            <Badge variant="outline" className="border-slate-300 text-slate-600" style={{ border: '1px solid #cbd5e1', color: '#475569', padding: '0.25rem 0.5rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500', backgroundColor: 'transparent' }}>
                              {getRequirementDisplay(order)}
                            </Badge>
                          </div>
                        </Card>
                      )
                    })}
                  </div>
                )}
              </div>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end' }}>
              <Button 
                onClick={() => setShowPortfolio(false)} 
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
              >
                Close
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Bankruptcy Popup */}
      {showBankruptcy && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}>
          <Card className="bg-white shadow-xl" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 560px)', maxWidth: '560px', border: '2px solid #f59e0b', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative' }}>
            <button
              onClick={() => setShowBankruptcy(false)}
              aria-label="Close bankruptcy notice"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', border: 'none', backgroundColor: 'transparent', color: '#6b7280', fontSize: '1.25rem', lineHeight: 1, cursor: 'pointer' }}
            >
              x
            </button>
            <CardHeader className="bg-amber-50" style={{ paddingRight: '2.25rem' }}>
              <CardTitle className="text-2xl text-amber-800 flex items-center gap-2">
                <AlertCircle className="h-6 w-6" />
                Bankruptcy Warning
              </CardTitle>
              <CardDescription className="text-amber-700">
                Your team is getting low on credits.
              </CardDescription>
            </CardHeader>
            <CardContent className="py-6">
              <div className="space-y-4">
                <p className="text-slate-700">
                  To help you avoid bankruptcy, the bank has given your team an automatic emergency loan of <strong>{getLoanTerms(gameDifficulty).creditTopUp} credits</strong>.
                </p>
                <p className="text-slate-600 text-sm">
                  Loan terms for this session:
                </p>
                <ul className="list-disc list-inside text-slate-600 text-sm space-y-1 ml-4">
                  <li>
                    End-game repayment: <strong>{getLoanTerms(gameDifficulty).repayment} credits</strong>
                  </li>
                  <li>
                    If repayment drives you below 0 credits, penalty:{" "}
                    <strong>
                      -{getLoanTerms(gameDifficulty).penaltyPoints} {getLoanTerms(gameDifficulty).penaltyType === "env_points" ? "ENV" : "ECO"}
                    </strong>{" "}
                    points
                  </li>
                </ul>
                <p className="text-slate-700 font-semibold mt-4">
                  Current credits: <span className="text-amber-700">{credits.toFixed(1)} Cr</span>
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Round Results Popup */}
      {showResults && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}>
          <Card className="max-h-[90vh] overflow-y-auto bg-white shadow-xl" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: '70%', maxWidth: '700px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative' }}>
            <CardHeader>
              <CardTitle className="text-2xl">Round {currentRound} Results</CardTitle>
              <CardDescription>Here are the results of your bids</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {roundResults.length === 0 ? (
                <div className="text-center py-4">
                  <p className="text-slate-600 mb-4">
                    You did not submit any bids this round.
                  </p>
                  <div className="pt-4 border-t border-slate-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-slate-600">Your credits:</span>
                      <span className="font-semibold text-slate-800">{resultsCreditsBefore.toFixed(1)} Cr</span>
                    </div>
                    <p className="text-sm text-slate-500 mt-2">
                      (No change - you didn't bid on any orders)
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {roundResults.map((result) => (
                    <div
                      key={result.orderId}
                      className={`p-4 rounded-lg border-2 ${
                        result.won
                          ? "bg-emerald-50 border-emerald-500"
                          : "bg-red-50 border-red-500"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-start gap-3 flex-1">
                          {result.won ? (
                            <CheckCircle2 className="h-6 w-6 text-emerald-600 mt-0.5 flex-shrink-0" />
                          ) : (
                            <XCircle className="h-6 w-6 text-red-600 mt-0.5 flex-shrink-0" />
                          )}
                          <div className="flex-1">
                            <h3 className="font-semibold text-slate-800 mb-1">
                              {result.orderName}
                            </h3>
                            <div className="space-y-1">
                              <p className="text-sm text-slate-600">
                                Your bid: <span className="font-medium">{result.bidAmount} Cr</span>
                              </p>
                              {result.won ? (
                                <p className="text-sm font-medium text-emerald-700">
                                  ✓ Won! You received: <span className="font-bold">+{result.bidAmount} Cr</span> (your bid amount)
                                </p>
                              ) : (
                                <p className="text-sm font-medium text-red-700">
                                  ✗ Lost - Another team won this order. No payment received.
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                  
                  <div className="mt-6 pt-4 border-t border-slate-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-slate-600">Credits before round:</span>
                      <span className="font-semibold text-slate-800">{resultsCreditsBefore.toFixed(1)} Cr</span>
                    </div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-slate-600">Net change:</span>
                      <span className={`font-semibold ${
                        resultsCreditsAfter - resultsCreditsBefore >= 0
                          ? "text-emerald-600"
                          : "text-red-600"
                      }`}>
                        {resultsCreditsAfter - resultsCreditsBefore >= 0 ? "+" : ""}
                        {(resultsCreditsAfter - resultsCreditsBefore).toFixed(1)} Cr
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                      <span className="text-lg font-semibold text-slate-800">New credits:</span>
                      <span className="text-2xl font-bold text-emerald-600">
                        {resultsCreditsAfter.toFixed(1)} Cr
                      </span>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
            <CardFooter>
              <Button 
                onClick={() => setShowResults(false)} 
                className="w-full bg-emerald-600 hover:bg-emerald-700"
              >
                Continue
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Header - Grid Layout */}
      <header className="sticky top-0 z-40 bg-white py-4 px-6 border-b border-gray-200 dashboard-header" style={{ backgroundColor: '#ffffff', paddingTop: '1rem', paddingBottom: '1rem', paddingLeft: '1.5rem', paddingRight: '1.5rem', borderBottom: '1px solid #e5e7eb', position: 'sticky', top: 0, zIndex: 40 }}>
        <div className="grid grid-cols-3 items-center w-full dashboard-header-grid" style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', width: '100%' }}>
          {/* Left: Branding & Currency */}
          <div className="flex items-center gap-6 dashboard-header-left" style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
            {/* Brand */}
            <div className="flex items-center gap-3" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <button
                onClick={openPortfolio}
                style={{ 
                  height: '2.5rem', 
                  width: '2.5rem', 
                  borderRadius: '0.5rem', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  flexShrink: 0,
                  border: 'none',
                  cursor: showInfoMode ? 'not-allowed' : 'pointer',
                  backgroundColor: 'transparent',
                  padding: 0
                }}
              >
                <Image
                  src="/equilibrium-logo-small.png"
                  alt="Equilibrium Logo"
                  width={40}
                  height={40}
                  style={{ objectFit: 'contain' }}
                  priority
                />
              </button>
              <span className="team-name font-bold text-gray-900 text-lg whitespace-nowrap" style={{ fontWeight: 'bold', color: '#111827', fontSize: '1.125rem', whiteSpace: 'nowrap' }}>{teamName}</span>
            </div>
            
            {/* Divider */}
            <div className="header-divider h-10 w-px bg-gray-200 flex-shrink-0" style={{ height: '2.5rem', width: '1px', backgroundColor: '#e5e7eb', flexShrink: 0 }} />
            
            {/* Credits */}
            <div className="flex items-center gap-3 flex-shrink-0" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexShrink: 0 }}>
              <div className="p-1.5 bg-orange-100 rounded-full flex-shrink-0" style={{ padding: '0.375rem', backgroundColor: '#ffedd5', borderRadius: '9999px', flexShrink: 0 }}>
                <Coins className="w-6 h-6 text-orange-500" style={{ width: '1.5rem', height: '1.5rem', color: '#f97316' }} />
              </div>
              <div className="flex flex-col flex-shrink-0" style={{ display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wide whitespace-nowrap" style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>Credits:</span>
                <span className={`credits-text text-2xl font-bold leading-none whitespace-nowrap ${isBankrupt ? 'text-red-600' : 'text-gray-900'}`} style={{ fontSize: '1.5rem', fontWeight: 'bold', lineHeight: '1', whiteSpace: 'nowrap', color: isBankrupt ? '#dc2626' : '#111827' }}>
                  {Math.round(credits)}
                </span>
              </div>
            </div>
          </div>

          {/* Centre: Game Metrics */}
          <div className="dashboard-header-center flex items-center justify-center gap-8" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
            {/* Credits (shown on mobile in this section) */}
            <div className="mobile-credits flex items-center gap-3 flex-shrink-0" style={{ display: 'none', alignItems: 'center', gap: '0.75rem', flexShrink: 0 }}>
              <div className="p-1.5 bg-orange-100 rounded-full flex-shrink-0" style={{ padding: '0.375rem', backgroundColor: '#ffedd5', borderRadius: '9999px', flexShrink: 0 }}>
                <Coins className="w-6 h-6 text-orange-500" style={{ width: '1.5rem', height: '1.5rem', color: '#f97316' }} />
              </div>
              <div className="flex flex-col flex-shrink-0" style={{ display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wide whitespace-nowrap" style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>Credits:</span>
                <span className={`credits-text text-2xl font-bold leading-none whitespace-nowrap ${isBankrupt ? 'text-red-600' : 'text-gray-900'}`} style={{ fontSize: '1.5rem', fontWeight: 'bold', lineHeight: '1', whiteSpace: 'nowrap', color: isBankrupt ? '#dc2626' : '#111827' }}>
                  {Math.round(credits)}
                </span>
              </div>
            </div>
            
            {/* Eco */}
            <div className="metric-box flex items-center gap-2 whitespace-nowrap" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap', padding: '0.5rem 0.75rem', backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 2px 4px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)' }}>
              <DollarSign className="metric-icon w-6 h-6 text-yellow-500 flex-shrink-0" style={{ width: '1.5rem', height: '1.5rem', color: '#eab308', flexShrink: 0, strokeWidth: 2.5 }} />
              <span className="text-gray-600 font-medium" style={{ color: '#4b5563', fontWeight: '500' }}>Eco:</span>
              <span className="metric-value text-yellow-500 font-bold text-lg" style={{ color: '#eab308', fontWeight: 'bold', fontSize: '1.125rem' }}>{ecoPoints}</span>
            </div>

            {/* Env */}
            <div className="metric-box flex items-center gap-2 whitespace-nowrap" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap', padding: '0.5rem 0.75rem', backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 2px 4px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)' }}>
              <Leaf className="metric-icon w-6 h-6 text-emerald-500 flex-shrink-0" style={{ width: '1.5rem', height: '1.5rem', color: '#10b981', flexShrink: 0, strokeWidth: 2.5 }} />
              <span className="text-gray-600 font-medium" style={{ color: '#4b5563', fontWeight: '500' }}>Env:</span>
              <span className="metric-value text-emerald-500 font-bold text-lg" style={{ color: '#10b981', fontWeight: 'bold', fontSize: '1.125rem' }}>{envPoints}</span>
            </div>

            {/* Soc */}
            <div className="metric-box flex items-center gap-2 whitespace-nowrap" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap', padding: '0.5rem 0.75rem', backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 2px 4px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)' }}>
              <Users className="metric-icon w-6 h-6 text-orange-500 flex-shrink-0" style={{ width: '1.5rem', height: '1.5rem', color: '#f97316', flexShrink: 0, strokeWidth: 2.5 }} />
              <span className="text-gray-600 font-medium" style={{ color: '#4b5563', fontWeight: '500' }}>Soc:</span>
              <span className="metric-value text-orange-500 font-bold text-lg" style={{ color: '#f97316', fontWeight: 'bold', fontSize: '1.125rem' }}>{socPoints}</span>
            </div>
          </div>

          {/* Right: Game State & Actions */}
          <div className="dashboard-header-right flex items-center justify-end gap-4" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
            {/* Round Info */}
            <div className="px-4 py-2 bg-gray-100 rounded-md whitespace-nowrap flex-shrink-0" style={{ paddingLeft: '1rem', paddingRight: '1rem', paddingTop: '0.5rem', paddingBottom: '0.5rem', backgroundColor: '#f3f4f6', borderRadius: '0.375rem', whiteSpace: 'nowrap', flexShrink: 0 }}>
              <span className="text-sm font-medium text-gray-700" style={{ fontSize: '0.875rem', fontWeight: '500', color: '#374151' }}>
                {isRoundZeroSandbox
                  ? "Round 0 (Practice)"
                  : `Round ${currentRound} of ${getGameLength(gameMode)}`}
              </span>
            </div>

            {/* I'm Ready Button */}
            {!roundEnded && !isReady && (
              <Button
                onClick={handleMarkReady}
                className="bg-green-600 hover:bg-green-700 text-white flex items-center gap-2 flex-shrink-0 whitespace-nowrap"
                disabled={isBankrupt || showInfoMode}
                style={{ backgroundColor: '#16a34a', color: '#ffffff', display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0, whiteSpace: 'nowrap', padding: '0.5rem 1rem', borderRadius: '0.375rem', border: 'none', cursor: (isBankrupt || showInfoMode) ? 'not-allowed' : 'pointer', opacity: (isBankrupt || showInfoMode) ? 0.5 : 1 }}
              >
                <CheckCircle2 className="h-4 w-4" style={{ width: '1rem', height: '1rem' }} />
                I'm Ready
              </Button>
            )}
            {isReady && !roundEnded && (
              <Badge className="bg-green-100 text-green-800 px-3 py-1.5 text-sm font-medium whitespace-nowrap flex-shrink-0" style={{ backgroundColor: '#dcfce7', color: '#166534', paddingLeft: '0.75rem', paddingRight: '0.75rem', paddingTop: '0.375rem', paddingBottom: '0.375rem', fontSize: '0.875rem', fontWeight: '500', whiteSpace: 'nowrap', flexShrink: 0, borderRadius: '0.375rem' }}>
                ✓ Ready
              </Badge>
            )}
            {roundEnded && (
              <Badge className="bg-red-100 text-red-700 px-4 py-2 text-sm font-medium whitespace-nowrap flex-shrink-0" style={{ backgroundColor: '#fee2e2', color: '#b91c1c', paddingLeft: '1rem', paddingRight: '1rem', paddingTop: '0.5rem', paddingBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '500', whiteSpace: 'nowrap', flexShrink: 0, borderRadius: '0.375rem' }}>
                Round Ended
              </Badge>
            )}
            {lastMinuteCountdown !== null && !roundEnded && (
              <Badge
                className="px-4 py-2 text-sm font-semibold whitespace-nowrap flex-shrink-0"
                style={{
                  backgroundColor: '#dbeafe',
                  color: '#1d4ed8',
                  paddingLeft: '1rem',
                  paddingRight: '1rem',
                  paddingTop: '0.5rem',
                  paddingBottom: '0.5rem',
                  fontSize: '0.875rem',
                  fontWeight: '600',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  borderRadius: '0.375rem',
                  border: '1px solid #93c5fd',
                }}
              >
                Last 1 minute: {`${Math.floor(lastMinuteCountdown / 60)}:${(lastMinuteCountdown % 60).toString().padStart(2, "0")}`}
              </Badge>
            )}
            <Button
              onClick={handleToggleInfoMode}
              className="dashboard-info-button"
              variant="outline"
              title={showInfoMode ? "Close game info" : "Open game info"}
              style={{
                backgroundColor: '#2f95df',
                color: '#ffffff',
                border: 'none',
                borderRadius: '9999px',
                padding: 0,
                minWidth: '2.55rem',
                width: '2.55rem',
                height: '2.55rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: showInfoMode ? '0 0 0 3px rgba(47, 149, 223, 0.35)' : '0 1px 3px rgba(15, 23, 42, 0.22)'
              }}
            >
              <span
                style={{
                  fontSize: '1.7rem',
                  fontWeight: 800,
                  lineHeight: 1,
                  marginTop: '-0.05rem',
                  color: '#ffffff'
                }}
              >
                i
              </span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="dashboard-main mx-auto max-w-7xl px-6 py-8" style={{ margin: '0 auto', maxWidth: '80rem', paddingLeft: '1.5rem', paddingRight: '1.5rem', paddingTop: '2rem', paddingBottom: '2rem' }}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          {isReady && !roundEnded && (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.75rem' }}>
              <div style={{
                backgroundColor: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                borderRadius: '0.5rem',
                padding: '0.5rem 0.85rem',
                fontSize: '0.82rem',
                fontWeight: '600',
                letterSpacing: '-0.01em'
              }}>
                You are ready. Waiting for the other teams to complete this round.
              </div>
            </div>
          )}
          {lastMinuteCountdown !== null && !roundEnded && (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.75rem' }}>
              <div
                style={{
                  backgroundColor: '#dbeafe',
                  border: '1px solid #93c5fd',
                  color: '#1e3a8a',
                  borderRadius: '0.5rem',
                  padding: '0.5rem 0.85rem',
                  fontSize: '0.82rem',
                  fontWeight: '600',
                  letterSpacing: '-0.01em'
                }}
              >
                Final countdown is running. Round ends automatically at {`${Math.floor(lastMinuteCountdown / 60)}:${(lastMinuteCountdown % 60).toString().padStart(2, "0")}`}.
              </div>
            </div>
          )}
          {isRoundZeroSandbox && (!surveyOptedIn || showRoundZeroSurveyBox) && (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.8rem' }}>
              <div
                style={{
                  width: '100%',
                  maxWidth: '820px',
                  backgroundColor: '#0f172a',
                  color: '#ffffff',
                  border: '1px solid #334155',
                  borderRadius: '0.65rem',
                  padding: '0.6rem 0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.55rem',
                  boxShadow: '0 8px 18px rgba(15, 23, 42, 0.24)',
                  boxSizing: 'border-box'
                }}
              >
                <span style={{ fontSize: '0.84rem', fontWeight: 500, letterSpacing: '-0.01em', lineHeight: 1.4, textAlign: 'center' }}>
                  Till game starts, you can practice with the game in Round 0. Click on info button to remember How to Play!
                </span>
                {surveyOptedIn && (
                  <Button
                    type="button"
                    onClick={() => {
                      setShowRoundZeroSurveyBox(false)
                      window.open(PRE_SURVEY_LINK, "_blank", "noopener,noreferrer")
                    }}
                    style={{
                      backgroundColor: '#ffffff',
                      color: '#0f172a',
                      border: 'none',
                      borderRadius: '0.5rem',
                      width: '100%',
                      maxWidth: '240px',
                      minHeight: '40px',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      lineHeight: 1.2
                    }}
                  >
                    Pre-Game Survey
                  </Button>
                )}
              </div>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
            <TabsList className="dashboard-tabs-list mb-6 grid w-full max-w-md grid-cols-2 h-auto bg-transparent p-0 rounded-none" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', width: '100%', maxWidth: '28rem', height: 'auto', backgroundColor: 'transparent', padding: 0, borderRadius: 0, gap: '0.5rem' }}>
              <TabsTrigger 
                value="investments"
                className="dashboard-tab-trigger rounded-none border-b-2 border-transparent data-[state=active]:border-slate-900 data-[state=active]:bg-transparent data-[state=active]:shadow-none bg-transparent"
                style={{ 
                  borderRadius: '0.5rem', 
                  border: activeTab === 'investments' ? '1px solid #e2e8f0' : 'none', 
                  backgroundColor: activeTab === 'investments' ? '#ffffff' : 'transparent', 
                  padding: '0.75rem 1.5rem', 
                  cursor: 'pointer', 
                  color: activeTab === 'investments' ? '#111827' : '#9ca3af', 
                  fontWeight: activeTab === 'investments' ? '600' : '400',
                  boxShadow: activeTab === 'investments' ? '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)' : 'none',
                  transition: 'all 0.2s ease-in-out',
                  whiteSpace: 'normal',
                  wordBreak: 'break-word',
                  overflowWrap: 'break-word',
                  hyphens: 'none',
                  textAlign: 'center',
                  lineHeight: '1.4'
                }}
              >
                Strategic Investments
              </TabsTrigger>
              <TabsTrigger 
                value="opportunities"
                className="dashboard-tab-trigger rounded-none border-b-2 border-transparent data-[state=active]:border-slate-900 data-[state=active]:bg-transparent data-[state=active]:shadow-none bg-transparent"
                style={{ 
                  borderRadius: '0.5rem', 
                  border: activeTab === 'opportunities' ? '1px solid #e2e8f0' : 'none', 
                  backgroundColor: activeTab === 'opportunities' ? '#ffffff' : 'transparent', 
                  padding: '0.75rem 1.5rem', 
                  cursor: 'pointer', 
                  color: activeTab === 'opportunities' ? '#111827' : '#9ca3af', 
                  fontWeight: activeTab === 'opportunities' ? '600' : '400',
                  boxShadow: activeTab === 'opportunities' ? '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)' : 'none',
                  transition: 'all 0.2s ease-in-out',
                  whiteSpace: 'normal',
                  wordBreak: 'break-word',
                  overflowWrap: 'break-word',
                  hyphens: 'none',
                  textAlign: 'center',
                  lineHeight: '1.4'
                }}
              >
                Market Opportunities
              </TabsTrigger>
            </TabsList>
          </div>

          {showInfoMode && (
            <div
              className="fixed inset-0 flex items-center justify-center modal-overlay"
              style={{
                zIndex: 9999,
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'rgba(17, 24, 39, 0.5)',
                backdropFilter: 'blur(4px)',
                WebkitBackdropFilter: 'blur(4px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem'
              }}
              onClick={() => setShowInfoMode(false)}
            >
              <Card
                className="bg-white shadow-xl relative modal-content"
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '0.75rem',
                  width: '100%',
                  maxWidth: '760px',
                  border: '1px solid #e5e7eb',
                  boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                  zIndex: 10000,
                  position: 'relative',
                  padding: '1rem',
                  maxHeight: '90vh',
                  overflowY: 'auto',
                  boxSizing: 'border-box'
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => setShowInfoMode(false)}
                  className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
                  style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
                  title="Close how to play"
                >
                  <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
                </button>
                <CardHeader style={{ padding: '0.25rem 0 0.75rem 0', paddingRight: '2.5rem', textAlign: 'center' }}>
                  <CardTitle style={{ fontWeight: '700', color: '#111827', fontSize: '1.5rem', letterSpacing: '-0.02em' }}>
                    <span style={{ backgroundColor: '#fde047', padding: '0.1rem 0.35rem', borderRadius: '0.2rem' }}>How to Play!</span>
                  </CardTitle>
                  <CardDescription style={{ color: '#475569', marginTop: '0.25rem', fontSize: '0.9rem', textAlign: 'center' }}>
                    Follow these steps each round to build a stronger and more sustainable portfolio.
                  </CardDescription>
                </CardHeader>
                <CardContent style={{ padding: 0 }}>
                  <div className="how-to-play-modal-steps">
                    {[
                      "Check all orders and investments and set a strategy for your team.",
                      "Choose your investment and purchase it.",
                      "Choose up to two customers orders and bid on them! If you outbid other teams, you can win one customer order at each round.",
                      "Click 'I'm Ready!' and wait for the round to end.",
                      "Click on the Equilibrium icon to see your team's portfolio.",
                    ].map((step, index) => (
                      <div
                        key={step}
                        className="how-to-play-modal-step"
                        style={{
                          border: '1px solid #e2e8f0',
                          borderRadius: '0.5rem',
                          padding: '0.75rem',
                          backgroundColor: '#f8fafc',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '0.5rem',
                        }}
                      >
                        <div
                          style={{
                            minWidth: '1.5rem',
                            width: '1.5rem',
                            height: '1.5rem',
                            borderRadius: '9999px',
                            backgroundColor: '#10b981',
                            color: '#052e16',
                            fontWeight: 700,
                            fontSize: '0.75rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginTop: '0.05rem'
                          }}
                        >
                          {index + 1}
                        </div>
                        <p style={{ margin: 0, color: '#0f172a', fontSize: '0.875rem', lineHeight: 1.45, letterSpacing: '-0.01em' }}>
                          {step}
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Info Box - Appears in both tabs when bid is submitted */}
          {Object.keys(submittedBids).length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
              <div 
                style={{ 
                  backgroundColor: isReady ? '#6b7280' : '#ffffff',
                  borderRadius: '0.5rem',
                  padding: '0.75rem calc(1.5rem + 12px)',
                  boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
                  border: isReady ? 'none' : '1px solid #e5e7eb',
                  textAlign: 'center',
                  width: 'auto',
                  display: 'inline-block'
                }}
              >
                {isReady ? (
                  <p style={{ 
                    color: '#ffffff', 
                    fontWeight: 'bold', 
                    fontSize: '0.875rem', 
                    margin: 0,
                    lineHeight: '1.5',
                    whiteSpace: 'nowrap'
                  }}>
                    Waiting for other teams!
                  </p>
                ) : (
                  <p style={{ 
                    color: '#475569', 
                    fontSize: '0.875rem', 
                    margin: 0,
                    lineHeight: '1.5'
                  }}>
                    You have submitted a bid for this round. You can only bid on one order per round. Click on 'I'm Ready!' button and wait for the admin to end the round.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Tab 1: Strategic Investments */}
          <TabsContent value="investments">
            {availableInvestments.length === 0 ? (
              <div className="text-center py-12">
                <Leaf className="h-12 w-12 text-slate-300 mx-auto mb-4" />
                <p className="text-slate-600 text-lg mb-2">No investments available</p>
                <p className="text-slate-500 text-sm">
                  View your purchased investments in the{" "}
                  <Button
                    variant="link"
                    className="p-0 h-auto text-emerald-600 underline"
                    onClick={openPortfolio}
                    disabled={showInfoMode}
                  >
                    Team Portfolio
                  </Button>
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 investment-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '1.5rem', width: '100%', maxWidth: '100%', boxSizing: 'border-box', justifyContent: 'center' }}>
                {availableInvestments.map((investment) => {
                  const investmentDisabledMessage = getInvestmentDisabledMessage(investment)
                  const investmentActionBlocked =
                    showInfoMode ||
                    (isReady && !roundEnded) ||
                    isBankrupt ||
                    roundEnded ||
                    (!purchasedInvestments.has(investment.id) && credits < investment.cost) ||
                    (purchasedInvestments.has(investment.id) && Object.keys(submittedBids).length > 0)
                  return (
                    <Card 
                      key={investment.id} 
                      className="border border-slate-200 bg-white shadow-sm investment-card"
                      style={{ 
                        border: `4px solid ${(investment as any).color || '#e2e8f0'}`, 
                        backgroundColor: '#ffffff', 
                        borderRadius: '0.5rem', 
                        boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
                        width: '100%',
                        maxWidth: '100%',
                        boxSizing: 'border-box',
                        height: '100%'
                      }}
                    >
                      <CardContent className="py-5" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', paddingTop: '1.25rem', paddingBottom: '1.25rem', paddingLeft: '1.5rem', paddingRight: '1.5rem', height: '100%' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: 0, width: '100%', alignItems: 'center' }}>
                          <h3 className="font-semibold text-slate-800" style={{ fontWeight: '600', color: '#1e293b', overflowWrap: 'anywhere', lineHeight: '1.35', margin: 0, width: '100%', textAlign: 'center', minHeight: '4.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {investment.id}. {investment.name}
                          </h3>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'center', width: '100%' }}>
                            <span className="text-sm font-medium text-slate-500" style={{ fontSize: '0.875rem', fontWeight: '500', color: '#64748b', textAlign: 'center' }}>{investment.cost} Cr</span>
                            <div className="flex gap-2" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', maxWidth: '100%', justifyContent: 'center', alignItems: 'center', minHeight: '1.75rem' }}>
                              <Badge variant="secondary" className="bg-yellow-50 text-yellow-700" style={{ backgroundColor: '#fef9c3', color: '#a16207', padding: '0.25rem 0.5rem', borderRadius: '0.375rem', fontSize: '0.75rem', fontWeight: '500', whiteSpace: 'nowrap' }}>
                                {formatPointDelta(investment.eco_points)} Eco
                              </Badge>
                              <Badge variant="secondary" className="bg-emerald-50 text-emerald-700" style={{ backgroundColor: '#ecfdf5', color: '#047857', padding: '0.25rem 0.5rem', borderRadius: '0.375rem', fontSize: '0.75rem', fontWeight: '500', whiteSpace: 'nowrap' }}>
                                {formatPointDelta(investment.env_points)} Env
                              </Badge>
                              <Badge variant="secondary" className="bg-orange-50 text-orange-700" style={{ backgroundColor: '#fff7ed', color: '#c2410c', padding: '0.25rem 0.5rem', borderRadius: '0.375rem', fontSize: '0.75rem', fontWeight: '500', whiteSpace: 'nowrap' }}>
                                {formatPointDelta(investment.soc_points)} Soc
                              </Badge>
                            </div>
                          </div>
                        </div>
                        <Button
                          variant={purchasedInvestments.has(investment.id) ? "default" : "outline"}
                          className={
                            purchasedInvestments.has(investment.id)
                              ? "bg-emerald-600 text-white hover:bg-emerald-700"
                              : "border-emerald-600 text-emerald-600 hover:bg-emerald-50 bg-transparent"
                          }
                          onMouseEnter={() => {
                            if (investmentDisabledMessage) {
                              setHoverHintMessage(investmentDisabledMessage)
                            }
                          }}
                          onMouseLeave={() => setHoverHintMessage(null)}
                          onClick={() => {
                            if (investmentActionBlocked) {
                              if (isReady && !roundEnded) {
                                showRoundLockedTemporaryMessage()
                                return
                              }
                              if (investmentDisabledMessage) {
                                setErrorMessage(investmentDisabledMessage)
                              }
                              return
                            }
                            handlePurchaseInvestment(investment)
                          }}
                          style={{
                            backgroundColor: purchasedInvestments.has(investment.id) 
                              ? '#059669' 
                              : investmentActionBlocked
                              ? '#f3f4f6'
                              : '#ffffff',
                            color: purchasedInvestments.has(investment.id) 
                              ? '#ffffff' 
                              : investmentActionBlocked
                              ? '#4b5563'
                              : '#059669',
                            border: purchasedInvestments.has(investment.id) 
                              ? 'none' 
                              : investmentActionBlocked
                              ? 'none'
                              : '1px solid #059669',
                            padding: '0.5rem 1rem',
                            borderRadius: '0.375rem',
                            fontSize: '0.875rem',
                            fontWeight: '500',
                            cursor: investmentActionBlocked ? 'not-allowed' : 'pointer',
                            alignSelf: 'center',
                            marginTop: 'auto',
                            minWidth: '94px'
                          }}
                        >
                          {isBankrupt 
                            ? "Bankrupt" 
                            : roundEnded
                            ? "Round Ended"
                              : (isReady && !roundEnded)
                              ? "Ready (Locked)"
                            : purchasedInvestments.has(investment.id) && Object.keys(submittedBids).length > 0
                            ? "Locked (Bid Submitted)"
                            : purchasedInvestments.has(investment.id) 
                            ? "Purchased" 
                            : "Purchase"}
                        </Button>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}
          </TabsContent>

          {/* Tab 2: Market Opportunities */}
          <TabsContent value="opportunities">
            <div className="order-grid-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%', maxWidth: '100%', boxSizing: 'border-box', alignItems: 'center' }}>
              {opportunityRows.map((ordersRow, rowIndex) => (
                ordersRow.length > 0 && (
                  <div
                    key={`opportunities-row-${rowIndex}`}
                    className={`order-grid-row ${rowIndex === 0 ? "order-grid-row-primary" : "order-grid-row-secondary"} ${ordersRow.length === 1 ? "order-grid-row-single" : "order-grid-row-multi"}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isMobileLandscape
                        ? `repeat(${Math.min(2, Math.max(1, ordersRow.length))}, minmax(min(100%, 240px), 1fr))`
                        : rowIndex === 0
                        ? 'repeat(3, minmax(min(100%, 240px), 1fr))'
                        : `repeat(${ordersRow.length}, minmax(min(100%, 240px), 1fr))`,
                      gap: '1.5rem',
                      width: '100%',
                      maxWidth: isMobileLandscape
                        ? (ordersRow.length === 1 ? '420px' : '900px')
                        : (rowIndex === 0 ? '1200px' : '800px'),
                      justifyContent: 'center'
                    }}
                  >
                {ordersRow.map((order) => {
                const hasBid = submittedBids[order.id] !== undefined
                const hasWon = wonOrders.has(order.id)
                const submittedBidCount = Object.keys(submittedBids).length
                const hasAnyBid = submittedBidCount > 0
                const reachedBidCap = submittedBidCount >= MAX_BIDS_PER_ROUND
                const bidDisabledMessage = getBidDisabledMessage(order, hasBid, hasAnyBid, hasWon)
                const isDisabled = showInfoMode || reachedBidCap || hasWon || roundEnded || isBankrupt || (isReady && !roundEnded) || !!bidDisabledMessage
                const isPremium = order.id.startsWith("P")
                // Determine background: premium orders get shiny golden gradient, won/bid states override
                let backgroundStyle: React.CSSProperties = {}
                if (hasWon) {
                  backgroundStyle.backgroundColor = '#ecfdf5'
                } else if (hasBid) {
                  backgroundStyle.backgroundColor = '#eff6ff'
                } else if (isPremium) {
                  // Shiny golden gradient for premium orders (lighter shades)
                  backgroundStyle.background = 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 25%, #fde68a 50%, #fef3c7 75%, #fffbeb 100%)'
                  backgroundStyle.backgroundSize = '200% 200%'
                  backgroundStyle.animation = 'shimmer 3s ease-in-out infinite'
                } else {
                  backgroundStyle.backgroundColor = '#ffffff'
                }
                return (
                  <Card 
                    key={order.id} 
                    className={`border border-slate-200 bg-white shadow-sm order-card ${
                      hasWon ? 'border-emerald-500 bg-emerald-50' : 
                      hasBid ? 'border-blue-500 bg-blue-50' : 
                      reachedBidCap && !hasBid ? 'opacity-60' : ''
                    }`}
                    style={{ 
                      border: hasWon ? '1px solid #10b981' : hasBid ? '1px solid #3b82f6' : isPremium ? '1px solid #f59e0b' : '1px solid #e2e8f0', 
                      ...backgroundStyle,
                      borderRadius: '0.5rem', 
                      boxShadow: isPremium ? '0 2px 4px 0 rgba(245, 158, 11, 0.2), 0 1px 2px 0 rgba(0, 0, 0, 0.1)' : '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
                      opacity: reachedBidCap && !hasBid ? 0.6 : 1,
                      display: 'flex',
                      flexDirection: 'column',
                      height: '100%',
                      width: '100%',
                      minWidth: '0',
                      maxWidth: '100%'
                    }}
                  >
                    <CardHeader className="pb-3" style={{ paddingBottom: '0.75rem', paddingTop: '1.5rem', paddingLeft: '1.5rem', paddingRight: '1.5rem' }}>
                      <div className="flex items-start justify-between" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                        <CardTitle className="text-lg text-slate-800" style={{ fontSize: '1.125rem', fontWeight: '600', color: '#1e293b', lineHeight: '1.5' }}>{order.id}. {order.name}</CardTitle>
                        <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100" style={{ backgroundColor: '#d1fae5', color: '#047857', padding: '0.375rem 0.75rem', borderRadius: '0.375rem', fontSize: '0.875rem', fontWeight: '500', whiteSpace: 'nowrap' }}>
                          {order.revenue} Cr
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4" style={{ paddingLeft: '1.5rem', paddingRight: '1.5rem', paddingBottom: '1.5rem', flex: 1, display: 'flex', flexDirection: 'column' }}>
                      <CardDescription className="text-slate-600" style={{ color: '#475569', fontSize: '0.8rem', lineHeight: '1.4', marginBottom: '1rem' }}>{order.description}</CardDescription>
                      <div className="space-y-2" style={{ marginBottom: '1rem' }}>
                        <span className="text-sm font-medium text-slate-700" style={{ fontSize: '0.875rem', fontWeight: '500', color: '#334155', display: 'block', marginBottom: '0.5rem' }}>Requirements</span>
                        <div className="flex flex-wrap gap-2" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <Badge variant="outline" className="border-slate-300 text-slate-600" style={{ border: '1px solid #cbd5e1', color: '#475569', padding: '0.25rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500', backgroundColor: 'transparent' }}>
                            {getRequirementDisplay(order)}
                          </Badge>
                          {(order as any).scenarioRequirement && (
                            <Badge className="bg-red-600 text-white ml-2" style={{ backgroundColor: '#dc2626', color: '#ffffff', padding: '0.25rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: '500', marginLeft: '0.5rem' }}>
                              ⚠ Requires: {(order as any).scenarioRequirement}
                            </Badge>
                          )}
                        </div>
                      </div>
                      {hasBid && (
                        <Badge className="bg-blue-600 text-white" style={{ backgroundColor: '#2563eb', color: '#ffffff', padding: '0.375rem 0.75rem', borderRadius: '0.375rem', fontSize: '0.875rem', fontWeight: '500', display: 'inline-block', marginBottom: '0.5rem' }}>
                          ✓ Bid Submitted: {submittedBids[order.id]} Cr
                        </Badge>
                      )}
                      {hasWon && (
                        <Badge className="bg-emerald-600 text-white" style={{ backgroundColor: '#059669', color: '#ffffff', padding: '0.375rem 0.75rem', borderRadius: '0.375rem', fontSize: '0.875rem', fontWeight: '500', display: 'inline-block', marginBottom: '0.5rem' }}>
                          ✓ Won this order
                        </Badge>
                      )}
                      {roundEnded && hasBid && (
                        <Badge
                          style={{
                            backgroundColor: hasWon ? (isPremium ? '#b45309' : '#059669') : '#dc2626',
                            color: '#ffffff',
                            padding: '0.4rem 0.75rem',
                            borderRadius: '0.375rem',
                            fontSize: '0.875rem',
                            fontWeight: '600',
                            display: 'inline-block',
                            marginBottom: '0.5rem'
                          }}
                        >
                          {hasWon ? "Order Result: You won this order" : "Order Result: You did not win this order"}
                        </Badge>
                      )}
                      {reachedBidCap && !hasBid && (
                        <Badge variant="outline" className="border-slate-300 text-slate-500" style={{ border: '1px solid #cbd5e1', color: '#64748b', padding: '0.375rem 0.75rem', borderRadius: '0.375rem', fontSize: '0.875rem', fontWeight: '500', display: 'inline-block', marginBottom: '0.5rem', backgroundColor: 'transparent' }}>
                          You already submitted two bids this round
                        </Badge>
                      )}
                    </CardContent>
                    <CardFooter className="flex items-center gap-4 border-t border-slate-100 pt-4" style={{ display: 'flex', alignItems: 'center', gap: '1rem', borderTop: '1px solid #f1f5f9', paddingTop: '1rem', paddingBottom: '1.5rem', paddingLeft: '1.5rem', paddingRight: '1.5rem', marginTop: 'auto' }}>
                      <span className="text-sm text-slate-500" style={{ fontSize: '0.875rem', color: '#64748b' }}>Min Bid: {Math.ceil(order.min_bid)} Cr</span>
                      <div className="flex flex-1 items-center gap-2" style={{ display: 'flex', flex: 1, alignItems: 'center', gap: '0.5rem' }}>
                        <Input
                          type="number"
                          placeholder="Bid amount"
                          className="h-9 w-24"
                          value={bidInputs[order.id] || ""}
                          onChange={(e) => handleBidChange(order.id, e.target.value)}
                          disabled={isDisabled}
                          style={{ height: '2.25rem', width: '6rem', padding: '0.5rem 0.75rem', border: '1px solid #e2e8f0', borderRadius: '0.375rem', fontSize: '0.875rem', backgroundColor: isDisabled ? '#f9fafb' : '#ffffff', color: isDisabled ? '#9ca3af' : '#111827' }}
                        />
                        <Button 
                          size="sm" 
                          className="bg-emerald-600 hover:bg-emerald-700 order-submit-bid-btn"
                          onMouseEnter={() => {
                            if (bidDisabledMessage) {
                              setHoverHintMessage(bidDisabledMessage)
                            }
                          }}
                          onMouseLeave={() => setHoverHintMessage(null)}
                          onClick={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            if (isDisabled) {
                              if (isReady && !roundEnded) {
                                showRoundLockedTemporaryMessage()
                                return
                              }
                              if (bidDisabledMessage) {
                                setErrorMessage(bidDisabledMessage)
                              }
                              return
                            }
                            handleSubmitBid(order.id, order.min_bid)
                          }}
                          style={{ backgroundColor: isDisabled ? '#9ca3af' : '#059669', color: '#ffffff', padding: '0.5rem 1rem', borderRadius: '0.375rem', fontSize: '0.875rem', fontWeight: '500', border: 'none', cursor: isDisabled ? 'not-allowed' : 'pointer', opacity: isDisabled ? 0.6 : 1 }}
                        >
                          {hasBid ? "Bid Submitted" : isBankrupt ? "Bankrupt" : "Submit Bid"}
                        </Button>
                      </div>
                    </CardFooter>
                  </Card>
                )
              })}
                  </div>
                )
              ))}
          </div>
          </TabsContent>
        </Tabs>
      </main>

      {/* Immediate hover hint / temporary lock message for blocked actions */}
      {(temporaryActionMessage || hoverHintMessage) && !errorMessage && (
        <div
          className="pre-round-info-box round-zero-info-box"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: '1.25rem',
            transform: 'translateX(-50%)',
            zIndex: 1200,
            maxWidth: 'min(92vw, 680px)',
            backgroundColor: '#0f172a',
            color: '#ffffff',
            borderRadius: '0.5rem',
            padding: '0.6rem 0.85rem',
            fontSize: '0.82rem',
            lineHeight: 1.5,
            letterSpacing: '-0.01em',
            boxShadow: '0 10px 20px rgba(15, 23, 42, 0.25)',
            pointerEvents: 'none'
          }}
        >
          {temporaryActionMessage || hoverHintMessage}
        </div>
      )}

      {showSessionStartingPopup && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: '100%', maxWidth: '520px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', padding: '1.25rem' }}>
            <CardHeader style={{ padding: '0 0 0.75rem 0' }}>
              <CardTitle style={{ fontWeight: 700, color: '#0f172a', fontSize: '1.15rem', textAlign: 'center', letterSpacing: '-0.01em' }}>
                Session Starting
              </CardTitle>
            </CardHeader>
            <CardContent style={{ padding: 0 }}>
              <p style={{ margin: 0, textAlign: 'center', fontSize: '0.92rem', color: '#334155', lineHeight: 1.6 }}>
                Your screen is resetting to default values.
                <br />
                The session is starting now.
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {isDemoMode && (
        <div style={{ position: "fixed", left: "1rem", bottom: "1rem", zIndex: 40 }}>
          <Button
            onClick={() => router.push("/admin")}
            style={{
              backgroundColor: "#0f172a",
              color: "#ffffff",
              border: "none",
              borderRadius: "0.5rem",
              display: "flex",
              alignItems: "center",
              gap: "0.45rem",
              padding: "0.5rem 0.85rem",
            }}
          >
            <XCircle className="h-4 w-4" style={{ width: "1rem", height: "1rem" }} />
            Back to Main Screen
          </Button>
        </div>
      )}

      {/* Ready Confirm Modal */}
      {showReadyConfirmModal && (
        <div className="fixed inset-0 flex items-center justify-center modal-overlay" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative modal-content" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: '100%', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '1.5rem', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
            <button
              onClick={() => setShowReadyConfirmModal(false)}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer', zIndex: 1 }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardHeader style={{ padding: '0 0 1rem 0', paddingRight: '2.5rem' }}>
              <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '0.5rem' }}>
                Confirm Ready Status
              </CardTitle>
            </CardHeader>
            <CardContent style={{ padding: '0 0 1.5rem 0' }}>
              <p style={{ fontSize: '0.875rem', color: '#374151', lineHeight: '1.5', margin: 0 }}>
                You haven't made any investments or submitted any bids this round. Are you sure you want to mark yourself as ready?
              </p>
            </CardContent>
            <CardFooter style={{ padding: '0', display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
              <Button
                variant="outline"
                onClick={() => setShowReadyConfirmModal(false)}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1.5rem', border: '1px solid #d1d5db', backgroundColor: '#ffffff', color: '#374151' }}
              >
                Cancel
              </Button>
              <Button
                onClick={proceedMarkReady}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1.5rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
              >
                Yes, Mark Ready
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Error Message Modal */}
      {errorMessage && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'min(92vw, 500px)', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px', boxSizing: 'border-box' }}>
            <button
              onClick={() => setErrorMessage(null)}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardHeader style={{ padding: '0 0 12px 0', paddingRight: '2.5rem' }}>
              <CardTitle className="text-xl text-red-600" style={{ fontWeight: '600', color: '#dc2626', fontSize: '1.25rem' }}>Error</CardTitle>
            </CardHeader>
            <CardContent style={{ padding: '0' }}>
              <p className="text-slate-700" style={{ fontSize: '0.875rem', color: '#475569', margin: 0 }}>{errorMessage}</p>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                onClick={() => setErrorMessage(null)}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
              >
                OK
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Info Message Modal */}
      {infoMessage && (
        <div className="fixed inset-0 flex items-center justify-center modal-overlay" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative modal-content" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: '100%', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '1.5rem', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
            <button
              onClick={() => setInfoMessage(null)}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 rounded-full transition-colors"
              style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.25rem', borderRadius: '9999px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            >
              <XCircle className="h-5 w-5 text-gray-500 hover:text-gray-700" style={{ width: '1.25rem', height: '1.25rem', color: '#6b7280' }} />
            </button>
            <CardHeader style={{ padding: '0 0 12px 0', paddingRight: '2.5rem' }}>
              <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem' }}>Information</CardTitle>
            </CardHeader>
            <CardContent style={{ padding: '0' }}>
              <p className="text-slate-700" style={{ fontSize: '0.875rem', color: '#475569', margin: 0 }}>{infoMessage}</p>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                onClick={() => setInfoMessage(null)}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
              >
                OK
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Ready Confirm Modal */}
      {showReadyConfirmModal && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: '90%', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '1.5rem' }}>
            <CardHeader style={{ padding: '0 0 1rem 0' }}>
              <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', textAlign: 'center' }}>Confirm Ready</CardTitle>
            </CardHeader>
            <CardContent style={{ padding: '0 0 1.5rem 0' }}>
              <p className="text-slate-700" style={{ fontSize: '0.875rem', color: '#475569', margin: 0, textAlign: 'center', lineHeight: '1.5' }}>
                You haven't made any investments or submitted any bids this round.
                <br /><br />
                Are you sure you want to mark yourself as ready?
              </p>
            </CardContent>
            <CardFooter style={{ padding: '0', display: 'flex', justifyContent: 'center', gap: '0.75rem' }}>
              <Button
                onClick={() => setShowReadyConfirmModal(false)}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1.5rem', backgroundColor: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db' }}
              >
                Cancel
              </Button>
              <Button
                onClick={proceedMarkReady}
                style={{ borderRadius: '0.375rem', padding: '0.5rem 1.5rem', backgroundColor: '#1e293b', color: '#ffffff', border: 'none' }}
              >
                Yes, Mark Ready
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

    </div>
  )
}
