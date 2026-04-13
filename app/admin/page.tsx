"use client"

import { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Trophy, RefreshCw, Eye, EyeOff, Play, Clock, CheckCircle, Settings, BarChart3, X, TrendingUp, XCircle, AlertCircle, Gamepad2, ArrowLeft, Menu, Mail } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams, getGameState, updateGameState, getAllBidsForRound, areAllTeamsReady, getAllWonOrders, detectGreenwashingTeams, applyGreenwashingPenalty, checkBadgePathResults, getAllTeamsReadyStatus, resetSessionTeamsForRoundStart, getSurveyPreferences, markSurveySessionEnded } from "@/lib/team-operations"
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
  getCollectiveActionTargetCredits,
  getRewardPoolConfigForTeamCount,
  isLongGame,
} from "@/lib/game-mode-utils"
import { getUniversesForGameMode } from "@/lib/team-operations"
import { recordWonOrder, updateTeamStats, getTeamWonOrders, processCollectiveAction, processRewardPool } from "@/lib/team-operations"
import { recordRoundStats } from "@/lib/debrief-operations"

export default function AdminPage() {
  const router = useRouter()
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
  const [greenwashingTeams, setGreenwashingTeams] = useState<Array<{ team_id: string; team_name: string }>>([])
  const [pendingNextRound, setPendingNextRound] = useState<number | null>(null) // Store next round number when showing popup
  const [showRoundNewsFlash, setShowRoundNewsFlash] = useState(false)
  const [pendingRoundNewsFlash, setPendingRoundNewsFlash] = useState<number | null>(null)
  const [roundNewsFlashConfig, setRoundNewsFlashConfig] = useState<{ title: string; message: string; iconType: "warning" | "flash" } | null>(null)
  const [sessionName, setSessionName] = useState<string | null>(null)
  const [teamsReadyStatus, setTeamsReadyStatus] = useState<Array<{ team_id: string; team_name: string; is_ready: boolean; universe?: string | null }>>([])
  const [leaderboardSortField, setLeaderboardSortField] = useState<"eco" | "env" | "soc" | "credits">("credits")
  const [leaderboardSortDirection, setLeaderboardSortDirection] = useState<"asc" | "desc">("desc")
  const [winnersCalculatedForRound, setWinnersCalculatedForRound] = useState<number | null>(null)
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

  // Get current round orders (including premium orders P1, P2, and P3 for long games, but exclude if already won)
  // Note: Admin page manages all game modes, so we need to get game mode from teams or make it configurable
  // For now, we'll use a default or get it from the first team's game_mode
  const [adminGameMode, setAdminGameMode] = useState<string>("executive")
  const [selectedUniverse, setSelectedUniverse] = useState<string | "all">("all") // "all" for viewing all universes, or a specific letter (A, B, C, etc.)
  const [availableUniverses, setAvailableUniverses] = useState<string[]>([])
  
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

    return (ordersData as Order[])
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
          return !allWonOrders.has(order.id) // Don't show if already won
        }
        return false
      })
      .slice(0, 5)
  }, [currentRound, allWonOrders, adminGameMode, teams, selectedUniverse])

  const compactLayout = !isLargeCohortGame(adminGameMode)
  const headerPadding = compactLayout ? "0.75rem 1.5rem" : "1rem 2rem"
  const mainPadding = compactLayout ? "1rem 1.25rem" : "2rem"
  const orderCardHeight = compactLayout ? (roundEnded ? "352px" : "320px") : (roundEnded ? "410px" : "380px")
  const orderSectionGap = compactLayout ? "1rem" : "1.5rem"
  const orderCardsGap = compactLayout ? "0.6rem" : "0.75rem"
  const teamStatusMarginTop = compactLayout ? "1rem" : "1.5rem"
  const footerPadding = compactLayout ? "0.65rem 1.5rem" : "1rem 2rem"
  const isRoundOneStartAction = currentRound === 1 && !roundStarted && !roundEnded
  const isFinalRoundEnded = roundEnded && currentRound === getGameLength(adminGameMode)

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
      const surveyPreferences = await getSurveyPreferences()
      setSurveyOptIn(surveyPreferences.optedIn)
      setSurveyEmail(surveyPreferences.email)

      // Get current ACTIVE session name from game state (has name and hasn't ended)
      const gameState = await getGameState()
      const currentSessionName = (gameState?.session_name && !gameState?.session_end_time) 
        ? gameState.session_name 
        : null
      
      // Debug: Log session name for troubleshooting
      if (currentSessionName) {
        console.log("Filtering teams by active session:", currentSessionName)
      } else {
        console.log("No active session - showing empty team list")
      }
      
      const [teamsData, wonOrdersData] = await Promise.all([
        getAllTeams(undefined, undefined, currentSessionName), // Filter by current active session
        getAllWonOrders(),
      ])
      
      // Debug: Log how many teams were found
      console.log(`Found ${teamsData.length} teams for active session: ${currentSessionName || 'none'}`)

      // Track all won orders to filter out won premium orders
      const wonOrderIds = new Set(wonOrdersData.map(w => w.order_id))
      setAllWonOrders(wonOrderIds)

      // Sort teams by credits (descending)
      const sortedTeams = teamsData.sort((a, b) => b.credits - a.credits)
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
    if (currentRound === 1 && sessionName) {
      try {
        const resetSuccess = await resetSessionTeamsForRoundStart(adminGameMode, sessionName, adminDifficulty)
        if (!resetSuccess) {
          console.warn("Round 1 reset could not fully complete. Starting round anyway.")
        }
      } catch (error) {
        console.warn("Round 1 reset threw an error. Starting round anyway.", error)
      }
    }

    const now = new Date().toISOString()
    await updateGameState({
      round_start_time: now,
      round_ended: false,
    })
    setRoundStarted(true)
    setRoundEnded(false)
    setAllTeamsReady(false)
    setShowAllReadyNotification(false)
  }

  // Calculate winners and update leaderboard
  const handleCalculateWinners = async () => {
    setCalculatingWinners(true)
    const winners: Array<{ orderId: string; orderName: string; winnerTeam: string; bidAmount: number; universe?: string | null }> = []
    
    try {
      // For large cohort games, calculate winners per universe
      if (isLargeCohortGame(adminGameMode) && selectedUniverse === "all") {
        // Calculate winners for each universe separately
        for (const universeLetter of availableUniverses) {
          const universeTeams = await getAllTeams(adminGameMode, universeLetter, sessionName)
          const teamIds = universeTeams.map(t => t.id)
          const universeBids = await getAllBidsForRound(currentRound, teamIds)
          const provisionalUniverseWinners: Array<{
            order: typeof currentRoundOrders[number]
            teamId: string
            bidAmount: number
          }> = []
          
          for (const order of currentRoundOrders) {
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

            const bidsWithStats: Bid[] = orderBids.map(bid => {
              const team = universeTeams.find(t => t.id === bid.team_id)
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

            const orderType = order.id.slice(-1)
            let prioritizationType: "env_points" | undefined = undefined
            
            const scenariosData = await import("@/data/scenarios.json").then(m => m.default)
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
          const selectedUniverseWinnerByTeam = new Map<string, { order: typeof currentRoundOrders[number]; bidAmount: number }>()
          for (const candidate of [...provisionalUniverseWinners].sort((a, b) => b.bidAmount - a.bidAmount)) {
            if (!selectedUniverseWinnerByTeam.has(candidate.teamId)) {
              selectedUniverseWinnerByTeam.set(candidate.teamId, {
                order: candidate.order,
                bidAmount: candidate.bidAmount,
              })
            }
          }

          for (const [teamId, selection] of selectedUniverseWinnerByTeam.entries()) {
            const winningTeam = universeTeams.find((team) => team.id === teamId)
            winners.push({
              orderId: selection.order.id,
              orderName: `${selection.order.id}. ${selection.order.name}`,
              winnerTeam: winningTeam?.team_name || "Unknown",
              bidAmount: selection.bidAmount,
              universe: universeLetter,
            })
            await recordWonOrder(teamId, selection.order.id, currentRound, selection.order.revenue)
            if (winningTeam) {
              const newCredits = winningTeam.credits + selection.bidAmount
              winningTeam.credits = newCredits
              await updateTeamStats(teamId, { credits: newCredits })
            }
          }

          const selectedUniverseOrderIds = new Set(
            Array.from(selectedUniverseWinnerByTeam.values()).map((selection) => selection.order.id)
          )
          for (const candidate of provisionalUniverseWinners) {
            if (!selectedUniverseOrderIds.has(candidate.order.id)) {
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
          }
        }
      } else {
        // Single universe or small cohort game - calculate normally
        const universeFilter = selectedUniverse !== "all" ? selectedUniverse : undefined
        const allBids = await getAllBidsForRound(currentRound)
        const allTeams = await getAllTeams(adminGameMode, universeFilter, sessionName)
        const teamIds = allTeams.map(t => t.id)
        const filteredBids = teamIds.length > 0 ? allBids.filter(b => teamIds.includes(b.team_id)) : allBids
        const provisionalWinners: Array<{
          order: typeof currentRoundOrders[number]
          teamId: string
          bidAmount: number
        }> = []

        for (const order of currentRoundOrders) {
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

          // Check if scenario 1b (Mimetic Pressure) is active for this round
          // This prioritizes teams with higher env_points for C & D orders
          const orderType = order.id.slice(-1) // Get last character (C, D, etc.)
          let prioritizationType: "env_points" | undefined = undefined
          
          // Import scenarios data
          const scenariosData = await import("@/data/scenarios.json").then(m => m.default)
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
        const selectedWinnerByTeam = new Map<string, { order: typeof currentRoundOrders[number]; bidAmount: number }>()
        for (const candidate of [...provisionalWinners].sort((a, b) => b.bidAmount - a.bidAmount)) {
          if (!selectedWinnerByTeam.has(candidate.teamId)) {
            selectedWinnerByTeam.set(candidate.teamId, {
              order: candidate.order,
              bidAmount: candidate.bidAmount,
            })
          }
        }

        for (const [teamId, selection] of selectedWinnerByTeam.entries()) {
          const winningTeam = allTeams.find((team) => team.id === teamId)
          winners.push({
            orderId: selection.order.id,
            orderName: `${selection.order.id}. ${selection.order.name}`,
            winnerTeam: winningTeam?.team_name || "Unknown",
            bidAmount: selection.bidAmount,
          })
          await recordWonOrder(teamId, selection.order.id, currentRound, selection.order.revenue)
          if (winningTeam) {
            const newCredits = winningTeam.credits + selection.bidAmount
            winningTeam.credits = newCredits
            await updateTeamStats(teamId, { credits: newCredits })
          }
        }

        const selectedOrderIds = new Set(
          Array.from(selectedWinnerByTeam.values()).map((selection) => selection.order.id)
        )
        for (const candidate of provisionalWinners) {
          if (!selectedOrderIds.has(candidate.order.id)) {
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

      // Process collective action scenarios (e.g., Scenario 2a)
      const scenariosData = await import("@/data/scenarios.json").then(m => m.default)
      const activeCollectiveActions = (scenariosData as any[]).filter((scenario: any) => {
        if (scenario.effects?.type === "collectiveAction") {
          const affectedRounds = getScenarioAffectedRounds(scenario, adminGameMode)
          return affectedRounds.includes(currentRound)
        }
        return false
      })
      
      for (const scenario of activeCollectiveActions) {
        const scopedTeams = await getAllTeams(
          adminGameMode,
          selectedUniverse !== "all" ? selectedUniverse : undefined,
          sessionName
        )
        const teamCountForScenario = Math.max(1, scopedTeams.length)
        await processCollectiveAction(
          scenario.id,
          currentRound,
          getCollectiveActionTargetCredits(teamCountForScenario),
          scenario.effects.bonusPoints,
          scenario.effects.bonusType,
          scopedTeams.map((team) => team.id)
        )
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
          sessionName
        )
        const teamCountForScenario = Math.max(1, scopedTeams.length)
        const rewardPoolConfig = getRewardPoolConfigForTeamCount(teamCountForScenario)
        const results = await processRewardPool(
          scenario.id,
          currentRound,
          scenario.effects.scoreType,
          rewardPoolConfig.rewards,
          scopedTeams.map((team) => team.id)
        )
        console.log(`Reward Pool ${scenario.id} processed:`, results)
      }

      // Check badge path results at end of final round
      const gameLength = getGameLength(adminGameMode)
      if (currentRound === gameLength) {
        await checkBadgePathResults()
      }

      // Mark round as ended
      await updateGameState({ round_ended: true })
      setRoundEnded(true)
      setRoundStarted(false)

      // Set winners data to display under order cards
      setWinnersData(winners)
      setWinnersCalculatedForRound(currentRound)

      // Reload data to update leaderboard and refresh won orders
      await loadData()
      
      // Refresh won orders to ensure premium orders disappear if won
      const wonOrdersData = await getAllWonOrders()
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
      return
    }
    
    try {
      const readyStatus = await getAllTeamsReadyStatus(currentRound, adminGameMode, sessionName)
      const allTeamsData = await getAllTeams(undefined, undefined, sessionName)
      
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
            universe: team.universe || null
          }
        })
      
      // Debug logging
      console.log("Ready status for round", currentRound, ":", readyStatus)
      console.log("Teams with status:", teamsWithStatus.map(t => ({ name: t.team_name, ready: t.is_ready })))
      
      setTeamsReadyStatus(teamsWithStatus)
    } catch (error) {
      console.error("Error loading teams ready status:", error)
      setTeamsReadyStatus([])
    }
  }

  // Load teams ready status when round starts or data refreshes
  useEffect(() => {
    if (sessionName) {
      loadTeamsReadyStatus()
      const interval = setInterval(loadTeamsReadyStatus, 2000)
      return () => clearInterval(interval)
    } else {
      setTeamsReadyStatus([])
    }
  }, [sessionName, currentRound, adminGameMode, roundStarted, roundEnded])

  // Automatically calculate winners when round ends
  useEffect(() => {
    if (roundEnded && !calculatingWinners && sessionName && winnersCalculatedForRound !== currentRound) {
      handleCalculateWinners()
    }
  }, [roundEnded, calculatingWinners, sessionName, winnersCalculatedForRound, currentRound])

  // Manually end the round early
  const handleEndRoundEarly = () => {
    setConfirmModalConfig({
      title: "End Round Early",
      message: "Are you sure you want to end the round early? This will calculate winners for all orders in this round.",
      middleActionLabel: "Last 1 minute!",
      onMiddleAction: () => {
        setShowConfirmModal(false)
        setConfirmModalConfig(null)
        setLastMinuteCountdown(60)
      },
      onConfirm: async () => {
        await updateGameState({ round_ended: true })
        setRoundEnded(true)
        setRoundStarted(false)
        setLastMinuteCountdown(null)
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
          await markSurveySessionEnded(currentSessionName, {
            optedIn: surveyOptIn,
            email: surveyEmail.trim(),
          })
          if (typeof window !== "undefined") {
            const subject = encodeURIComponent(`Equilibrium session finished: ${currentSessionName}`)
            const body = encodeURIComponent(
              `Session: ${currentSessionName}\nSurvey opted-in: ${surveyOptIn ? "Yes" : "No"}\nSurvey email: ${surveyEmail.trim() || "Not provided"}\n`
            )
            window.open(`mailto:aoagca89@gmail.com?subject=${subject}&body=${body}`, "_blank")
          }

          // Mark session as ended by setting session_end_time
          const now = new Date().toISOString()
          await updateGameState({
            session_end_time: now,
          })

          // Clear session name and times to allow new session
          await updateGameState({
            session_name: null,
            session_started_at: null,
            session_end_time: null,
          })

          const queryParams = new URLSearchParams()
          if (surveyOptIn) {
            queryParams.set("survey", "1")
            if (surveyEmail.trim()) {
              queryParams.set("email", surveyEmail.trim())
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
        const penalizedTeams = await detectGreenwashingTeams("A4", "N1") // "Provide Fair Wages" and "Aggressive Cost-Cutting"
        setGreenwashingTeams(penalizedTeams)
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

    // Otherwise, advance to next round
    const gameLength = getGameLength(adminGameMode)
    if (currentRound < gameLength) {
      const nextRound = currentRound + 1
      await advanceWithPreChecks(nextRound)
    } else {
      // Round 8 - check badge path results before ending
      await checkBadgePathResults()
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
      const now = new Date().toISOString()
      // Update game state in database first
      const success = await updateGameState({
        current_round: nextRound,
        round_ended: false,
        round_start_time: now,
      })
        
      if (success) {
        // Update local state immediately
        setCurrentRound(nextRound)
        setRoundEnded(false)
        setRoundStarted(true)
        setLastMinuteCountdown(null)
        setWinnersData([])
        setWinnersCalculatedForRound(null)
        setAllTeamsReady(false)
        setShowAllReadyNotification(false)
        
        // Reload teams data (but preserve the currentRound we just set)
        try {
          const teamsData = await getAllTeams(undefined, undefined, sessionName)
          const sortedTeams = teamsData.sort((a, b) => b.credits - a.credits)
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

  // Poll for all teams ready status when round is active
  useEffect(() => {
    if (!roundStarted || roundEnded) {
      setAllTeamsReady(false)
      setShowAllReadyNotification(false)
      return
    }

    const interval = setInterval(async () => {
      try {
        const allReady = await areAllTeamsReady(currentRound, adminGameMode, sessionName)
        if (allReady && !allTeamsReady) {
          setAllTeamsReady(true)
          setShowAllReadyNotification(true)
        } else if (!allReady && allTeamsReady) {
          setAllTeamsReady(false)
          setShowAllReadyNotification(false)
        }
      } catch (error) {
        console.error("Error checking teams ready status:", error)
      }
    }, 2000) // Check every 2 seconds

    return () => clearInterval(interval)
  }, [roundStarted, roundEnded, currentRound, allTeamsReady, adminGameMode, sessionName])

  // Optional final-minute countdown shown only when manually triggered from End Round modal.
  useEffect(() => {
    if (!roundStarted || roundEnded) {
      setLastMinuteCountdown(null)
      return
    }
    if (lastMinuteCountdown === null || lastMinuteCountdown <= 0) return

    const timer = setInterval(() => {
      setLastMinuteCountdown((prev) => {
        if (prev === null) return null
        if (prev <= 1) return null
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [lastMinuteCountdown, roundStarted, roundEnded])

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
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'fit-content', minWidth: '420px', maxWidth: '520px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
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
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#dcfce7', borderRadius: '0.5rem', width: 'fit-content', minWidth: '420px', maxWidth: '560px', border: '2px solid #166534', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.12), 0 10px 10px -5px rgba(0, 0, 0, 0.06)', zIndex: 10000, position: 'relative', padding: '16px' }}>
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
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="max-h-[90vh] overflow-y-auto bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'fit-content', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            {/* Close Button */}
            <button
              onClick={async () => {
                if (greenwashingTeams.length > 0) {
                  const teamIds = greenwashingTeams.map(t => t.team_id)
                  await applyGreenwashingPenalty(teamIds, -10)
                }
                setShowGreenwashingPopup(false)
                setGreenwashingTeams([])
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
            <CardHeader style={{ padding: '0 0 12px 0', paddingRight: '2.5rem', textAlign: 'center' }}>
              <div style={{ marginBottom: '0.5rem' }}>
                <CardTitle className="text-2xl" style={{ fontWeight: '700', color: '#dc2626', fontSize: '1.5rem', marginBottom: '0.5rem', textAlign: 'center' }}>
                  Flash News!
                </CardTitle>
                <CardTitle className="text-xl" style={{ fontWeight: '600', color: '#111827', fontSize: '1rem', textAlign: 'center' }}>
                  Investigative Report Audits Supplier Sustainability Claims!
                </CardTitle>
              </div>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent className="space-y-4" style={{ padding: '0' }}>
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                <p className="text-slate-700 whitespace-pre-line leading-relaxed mb-4" style={{ fontSize: '0.875rem', color: '#374151', lineHeight: '1.75' }}>
                  An independent media group is running a surprise audit on the apparel industry, comparing suppliers' public sustainability investments with their operational practices to expose 'greenwashing'.
                </p>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed font-semibold" style={{ fontSize: '0.875rem', color: '#374151', lineHeight: '1.75', fontWeight: '600' }}>
                  As a result of the audits, following firms are suspected for 'greenwashing' due to their contradicting activities like investing in "Provide Fair Wages" while they also do "Aggressive Cost-Cutting". These firms are penalised with -10 Social Score and are blocked from bidding on orders from "Ethical Brands" (Ds) for the next round.
                </p>
              </div>
              {greenwashingTeams.length > 0 ? (
                <div className="bg-red-50 p-4 rounded-lg border border-red-200">
                  <h3 className="font-semibold text-red-800 mb-3" style={{ fontWeight: '600', color: '#991b1b', marginBottom: '0.75rem', fontSize: '0.875rem' }}>Penalized Teams:</h3>
                  <ul className="space-y-2" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {greenwashingTeams.map((team) => (
                      <li key={team.team_id} className="text-red-700" style={{ fontSize: '0.875rem', color: '#b91c1c' }}>
                        • {team.team_name} (-10 Social Score, blocked from D orders)
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                  <p className="text-green-700" style={{ fontSize: '0.875rem', color: '#15803d' }}>No teams were found with contradictory investments. No penalties will be applied.</p>
                </div>
              )}
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
              <Button
                onClick={async () => {
                  if (greenwashingTeams.length > 0) {
                    const teamIds = greenwashingTeams.map(t => t.team_id)
                    await applyGreenwashingPenalty(teamIds, -10)
                  }
                  setShowGreenwashingPopup(false)
                  setGreenwashingTeams([])
                  // Now actually advance to round 6
                  if (pendingNextRound) {
                    await actuallyAdvanceRound(pendingNextRound)
                    setPendingNextRound(null)
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-700"
                style={{ backgroundColor: '#059669', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                Apply Penalties & Start Round 6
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
              Round {currentRound} of {getGameLength(adminGameMode)}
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
          /* Leaderboard View - Matching Debrief Page Quality */
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0', maxWidth: '560px', margin: '0 auto', width: '70%' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                <CardTitle style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.02em', textAlign: 'center' }}>
                  Leaderboard
                </CardTitle>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                  {(['eco', 'env', 'soc', 'credits'] as const).map((field) => (
                <Button
                      key={field}
                  onClick={() => {
                        if (leaderboardSortField === field) {
                          setLeaderboardSortDirection(leaderboardSortDirection === 'desc' ? 'asc' : 'desc')
                        } else {
                          setLeaderboardSortField(field)
                          setLeaderboardSortDirection('desc')
                        }
                      }}
                      style={{
                        backgroundColor: leaderboardSortField === field
                          ? '#0f172a'
                          : field === 'credits'
                            ? '#fef3c7'
                            : '#ffffff',
                        color: leaderboardSortField === field
                          ? '#ffffff'
                          : field === 'credits'
                            ? '#92400e'
                            : '#374151',
                        border: field === 'credits' ? '1px solid #fcd34d' : '1px solid #d1d5db',
                        borderRadius: '0.5rem',
                        padding: '0.5rem 1rem',
                        fontSize: '0.875rem',
                        fontWeight: '500',
                        cursor: 'pointer',
                        letterSpacing: '-0.02em',
                        textTransform: 'capitalize',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem'
                      }}
                    >
                      <TrendingUp className="h-4 w-4" />
                      {field}
                </Button>
                  ))}
            </div>
          </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {(() => {
                  const sorted = [...teams].sort((a, b) => {
                    let aVal = 0, bVal = 0
                    if (leaderboardSortField === 'eco') {
                      aVal = a.eco_points
                      bVal = b.eco_points
                    } else if (leaderboardSortField === 'env') {
                      aVal = a.env_points
                      bVal = b.env_points
                    } else if (leaderboardSortField === 'soc') {
                      aVal = a.soc_points
                      bVal = b.soc_points
                    } else {
                      aVal = a.credits
                      bVal = b.credits
                    }
                    
                    if (leaderboardSortField === 'eco') {
                      // Primary sort by Eco, secondary by Env
                      if (a.eco_points !== b.eco_points) {
                        return leaderboardSortDirection === 'desc' ? b.eco_points - a.eco_points : a.eco_points - b.eco_points
                      }
                      return leaderboardSortDirection === 'desc' ? b.env_points - a.env_points : a.env_points - b.env_points
                    }
                    
                    return leaderboardSortDirection === 'desc' ? bVal - aVal : aVal - bVal
                  })

                  return sorted.map((team, index) => {
                    const podiumColor =
                      isFinalRoundEnded && index === 0
                        ? "#d4af37"
                        : isFinalRoundEnded && index === 1
                          ? "#9ca3af"
                          : isFinalRoundEnded && index === 2
                            ? "#cd7f32"
                            : null
                    return (
                      <div
                  key={team.id}
                        style={{
                          backgroundColor: '#f1f5f9',
                          border: '1px solid #e2e8f0',
                          borderRadius: '0.5rem',
                          padding: '1rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '1rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1 }}>
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minWidth: '3rem',
                            height: '2.5rem',
                            padding: '0 0.75rem',
                            borderRadius: '0.375rem',
                            backgroundColor: '#000000',
                            color: '#ffffff',
                            fontWeight: '700',
                            fontSize: '1rem',
                            letterSpacing: '-0.02em',
                            flexShrink: 0
                          }}>
                            #{index + 1}
                        </div>
                          <h3 style={{
                            fontSize: '1rem',
                            fontWeight: podiumColor ? '800' : '600',
                            color: podiumColor || (team.is_bankrupt ? '#dc2626' : '#0f172a'),
                            letterSpacing: '-0.02em',
                            margin: 0
                          }}>
                            {team.team_name}
                          </h3>
                          </div>
                        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'nowrap' }}>
                          <Badge style={{ backgroundColor: '#fef3c7', color: '#edae49', padding: '0.375rem 0.75rem', fontSize: '0.875rem', letterSpacing: '-0.02em', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
                                Eco: {team.eco_points}
                          </Badge>
                          <Badge style={{ backgroundColor: '#b6e4d6', color: '#00798c', padding: '0.375rem 0.75rem', fontSize: '0.875rem', letterSpacing: '-0.02em', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
                                Env: {team.env_points}
                          </Badge>
                          <Badge style={{ backgroundColor: '#fce7f3', color: '#d1495b', padding: '0.375rem 0.75rem', fontSize: '0.875rem', letterSpacing: '-0.02em', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
                                Soc: {team.soc_points}
                          </Badge>
                          <Badge style={{ backgroundColor: '#0f172a', color: '#ffffff', padding: '0.375rem 0.75rem', fontSize: '0.875rem', letterSpacing: '-0.02em', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
                            {team.credits.toFixed(1)} Cr
                          </Badge>
                            </div>
                          </div>
                    )
                  })
                })()}
                {teams.length === 0 && (
                  <div style={{ padding: '3rem', textAlign: 'center' }}>
                    <p style={{ color: '#64748b', letterSpacing: '-0.02em' }}>No teams registered yet.</p>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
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
                    <CardHeader style={{ padding: '1rem', paddingBottom: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.5rem', gap: '0.5rem', width: '100%', minWidth: 0 }}>
                        <CardTitle style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', flex: 1, minWidth: 0 }}>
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
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: 'auto', minHeight: '3.5rem' }}>
                          <span style={{ fontSize: '0.875rem', fontWeight: '500', color: '#374151', letterSpacing: '-0.02em' }}>Requirements</span>
                          <Badge variant="outline" style={{ borderColor: '#d1d5db', color: '#6b7280', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', width: 'fit-content', borderRadius: '0.375rem' }}>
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
                        const universeRows = availableUniverses.length > 0
                          ? [...availableUniverses].sort((a, b) => a.localeCompare(b))
                          : [...new Set(
                              winnersForOrder
                                .map((winner) => winner.universe)
                                .filter((universe): universe is string => !!universe)
                            )].sort((a, b) => a.localeCompare(b))
                        const winnerByUniverse = new Map(
                          winnersForOrder
                            .filter((winner) => !!winner.universe)
                            .map((winner) => [winner.universe as string, winner])
                        )

                        return (
                          <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid #e5e7eb' }}>
                            {isUniverseGame && selectedUniverse === "all" ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                {universeRows.length > 0 ? (
                                  universeRows.map((universeLetter) => {
                                    const winnerRow = winnerByUniverse.get(universeLetter)
                                    const hasValidWinner =
                                      !!winnerRow &&
                                      winnerRow.winnerTeam !== "No bids" &&
                                      winnerRow.winnerTeam !== "No eligible winner"
                                    const shortUniverseLabel = universeLetter.trim().charAt(0).toUpperCase()
                                    return (
                                      <div
                                        key={`${order.id}-${universeLetter}`}
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          position: 'relative',
                                          paddingLeft: '0.25rem',
                                          minHeight: '1.6rem'
                                        }}
                                      >
                                        <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#334155', letterSpacing: '-0.02em', position: 'absolute', left: '-1rem' }}>
                                          {shortUniverseLabel}
                                        </span>
                                        <Badge
                                          style={{
                                            backgroundColor: hasValidWinner ? '#00798c' : '#6b7280',
                                            color: '#ffffff',
                                            padding: '0.25rem 0.5rem',
                                            fontSize: '0.75rem',
                                            letterSpacing: '-0.02em',
                                            width: 'fit-content',
                                            maxWidth: '100%',
                                            display: 'inline-flex'
                                          }}
                                        >
                                          {hasValidWinner ? winnerRow!.winnerTeam : 'No Winner'}
                                        </Badge>
                                      </div>
                                    )
                                  })
                                ) : (
                                  <div
                                    style={{
                                      display: 'grid',
                                      gridTemplateColumns: '6.5rem 1fr',
                                      gap: '0.5rem',
                                      alignItems: 'center'
                                    }}
                                  >
                                    <span style={{ fontSize: '0.75rem', fontWeight: '600', color: '#475569', letterSpacing: '-0.02em' }}>
                                      Universe
                                    </span>
                                    <Badge
                                      style={{
                                        backgroundColor: '#6b7280',
                                        color: '#ffffff',
                                        padding: '0.25rem 0.5rem',
                                        fontSize: '0.75rem',
                                        letterSpacing: '-0.02em',
                                        width: 'fit-content',
                                        display: 'inline-flex'
                                      }}
                                    >
                                      No Winner
                                    </Badge>
                                  </div>
                                )}
                              </div>
                            ) : (
                              (() => {
                                const winner = winnersForOrder[0]
                                const hasValidWinner =
                                  winner &&
                                  winner.winnerTeam !== "No bids" &&
                                  winner.winnerTeam !== "No eligible winner"

                                return (
                                  <div style={{ display: 'flex', justifyContent: 'center' }}>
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
                                  <div key={team.team_id} style={{ fontSize: '0.875rem', letterSpacing: '-0.02em', textAlign: 'center', width: '100%' }}>
                                    <span style={{
                                      color: team.is_ready ? '#16a34a' : '#6b7280',
                                      fontWeight: team.is_ready ? '700' : '400'
                                    }}>
                                      {index + 1}. {team.team_name}
                                    </span>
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
                                  color: team.is_ready ? '#16a34a' : '#6b7280',
                                  fontWeight: team.is_ready ? '700' : '400'
                                }}>
                                  {index + 1}. {team.team_name}
                                </span>
                              </div>
                            ))}
                          </div>
                          {/* Second Half - Right Column */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: '1', alignItems: 'center' }}>
                            {teamsReadyStatus.slice(Math.ceil(teamsReadyStatus.length / 2)).map((team, index) => (
                              <div key={team.team_id} style={{ fontSize: '0.875rem', letterSpacing: '-0.02em', textAlign: 'center', width: '100%' }}>
                                <span style={{
                                  color: team.is_ready ? '#16a34a' : '#6b7280',
                                  fontWeight: team.is_ready ? '700' : '400'
                                }}>
                                  {Math.ceil(teamsReadyStatus.length / 2) + index + 1}. {team.team_name}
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
          {roundStarted && !roundEnded && (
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
          {((!roundStarted && !roundEnded) || (roundEnded && winnersData.length > 0)) && (
            <Button
              onClick={handleNextRound}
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
              {isRoundOneStartAction ? "Start Round 1" : "Next Round"}
            </Button>
          )}
        </div>
      </footer>

      {/* Confirmation Modal */}
      {showConfirmModal && confirmModalConfig && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'fit-content', minWidth: '400px', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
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
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'fit-content', minWidth: '400px', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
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


