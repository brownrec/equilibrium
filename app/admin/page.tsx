"use client"

import { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Trophy, RefreshCw, Eye, EyeOff, Play, Clock, CheckCircle, Settings, BarChart3, X, LineChart } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams, getGameState, updateGameState, getAllBidsForRound, areAllTeamsReady, getAllWonOrders, detectGreenwashingTeams, applyGreenwashingPenalty, checkBadgePathResults, getAllTeamsReadyStatus } from "@/lib/team-operations"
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
  const [timeRemaining, setTimeRemaining] = useState(240) // 4 minutes in seconds
  const [calculatingWinners, setCalculatingWinners] = useState(false)
  const [showWinners, setShowWinners] = useState(false)
  const [winnersData, setWinnersData] = useState<Array<{
    orderName: string
    winnerTeam: string
    bidAmount: number
    universe?: string | null
  }>>([])
  const [allTeamsReady, setAllTeamsReady] = useState(false)
  const [showAllReadyNotification, setShowAllReadyNotification] = useState(false)
  const [roundStartTime, setRoundStartTime] = useState<number | null>(null)
  const [roundDuration, setRoundDuration] = useState(240)
  const [allWonOrders, setAllWonOrders] = useState<Set<string>>(new Set()) // Track all won orders across all teams (for premium orders)
  const [showGreenwashingPopup, setShowGreenwashingPopup] = useState(false)
  const [greenwashingTeams, setGreenwashingTeams] = useState<Array<{ team_id: string; team_name: string }>>([])
  const [pendingNextRound, setPendingNextRound] = useState<number | null>(null) // Store next round number when showing popup
  const [sessionName, setSessionName] = useState<string | null>(null)
  const [teamsReadyStatus, setTeamsReadyStatus] = useState<Array<{ team_id: string; team_name: string; is_ready: boolean }>>([])
  const [leaderboardSortField, setLeaderboardSortField] = useState<"eco" | "env" | "soc" | "credits">("eco")
  const [leaderboardSortDirection, setLeaderboardSortDirection] = useState<"asc" | "desc">("desc")
  const [winnersCalculatedForRound, setWinnersCalculatedForRound] = useState<number | null>(null)

  // Get current round orders (including premium orders P1, P2, and P3 for long games, but exclude if already won)
  // Note: Admin page manages all game modes, so we need to get game mode from teams or make it configurable
  // For now, we'll use a default or get it from the first team's game_mode
  const [adminGameMode, setAdminGameMode] = useState<string>("executive")
  const [selectedUniverse, setSelectedUniverse] = useState<string | "all">("all") // "all" for viewing all universes, or a specific letter (A, B, C, etc.)
  const [availableUniverses, setAvailableUniverses] = useState<string[]>([])
  
  const currentRoundOrders = useMemo(() => {
    return (ordersData as Order[])
      .filter((order) => {
        // Regular orders: show if they match the current round
        if (!order.id.startsWith("P")) {
          return order.round === currentRound
        }
        // Premium orders: use game mode utility to determine visibility
        // But only show if they haven't been won yet
        if (shouldShowPremiumOrder(order.id, currentRound, adminGameMode)) {
          return !allWonOrders.has(order.id) // Don't show if already won
        }
        return false
      })
      .slice(0, 5)
  }, [currentRound, allWonOrders, adminGameMode])

  // Load data (only on mount and manual refresh)
  const loadData = async () => {
    setLoading(true)
    try {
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
        
        // Calculate time remaining if round is active
        if (gameState.round_start_time && !gameState.round_ended) {
          const startTime = new Date(gameState.round_start_time).getTime()
          const now = Date.now()
          const elapsed = Math.floor((now - startTime) / 1000)
          const duration = gameState.round_duration_seconds || 240
          const remaining = Math.max(0, duration - elapsed)
          setTimeRemaining(remaining)
          setRoundStarted(remaining > 0 && !gameState.round_ended)
          setRoundStartTime(startTime)
          setRoundDuration(duration)
        } else {
          setRoundStarted(false)
          setTimeRemaining(240)
          setRoundStartTime(null)
        }
      }
    } catch (error) {
      console.error("Error loading admin data:", error)
    } finally {
      setLoading(false)
    }
  }

  // Start round timer
  const handleStartRound = async () => {
    const now = new Date().toISOString()
    const nowTimestamp = Date.now()
    await updateGameState({
      round_start_time: now,
      round_ended: false,
      round_duration_seconds: 240, // 4 minutes
    })
    setRoundStarted(true)
    setRoundEnded(false)
    setTimeRemaining(240)
    setRoundStartTime(nowTimestamp)
    setRoundDuration(240)
    setAllTeamsReady(false)
    setShowAllReadyNotification(false)
  }

  // Calculate winners and update leaderboard
  const handleCalculateWinners = async () => {
    setCalculatingWinners(true)
    const winners: Array<{ orderName: string; winnerTeam: string; bidAmount: number; universe?: string | null }> = []
    
    try {
      // For large cohort games, calculate winners per universe
      if (isLargeCohortGame(adminGameMode) && selectedUniverse === "all") {
        // Calculate winners for each universe separately
        for (const universeLetter of availableUniverses) {
          const universeTeams = await getAllTeams(adminGameMode, universeLetter, sessionName)
          const teamIds = universeTeams.map(t => t.id)
          const universeBids = await getAllBidsForRound(currentRound, teamIds)
          
          for (const order of currentRoundOrders) {
            const orderBids = universeBids.filter(b => b.order_id === order.id)
            if (orderBids.length === 0) {
              winners.push({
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
              const winningTeam = universeTeams.find(t => t.id === winner.teamId)
              
              winners.push({
                orderName: `${order.id}. ${order.name}`,
                winnerTeam: winningTeam?.team_name || "Unknown",
                bidAmount: winner.bidAmount,
                universe: universeLetter,
              })

              await recordWonOrder(winner.teamId, order.id, currentRound, order.revenue)

              if (winningTeam) {
                const newCredits = winningTeam.credits + winner.bidAmount
                await updateTeamStats(winner.teamId, { credits: newCredits })
              }
            } else {
              winners.push({
                orderName: `${order.id}. ${order.name}`,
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

        for (const order of currentRoundOrders) {
          const orderBids = filteredBids.filter(b => b.order_id === order.id)
          if (orderBids.length === 0) {
            winners.push({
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
            const winningTeam = allTeams.find(t => t.id === winner.teamId)
            
            // Store winner info
            winners.push({
              orderName: `${order.id}. ${order.name}`,
              winnerTeam: winningTeam?.team_name || "Unknown",
              bidAmount: winner.bidAmount,
            })

            // Record win
            await recordWonOrder(winner.teamId, order.id, currentRound, order.revenue)

            // Update winning team's credits
            if (winningTeam) {
              const newCredits = winningTeam.credits + winner.bidAmount
              await updateTeamStats(winner.teamId, { credits: newCredits })
            }
          } else {
            winners.push({
              orderName: `${order.id}. ${order.name}`,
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
        await processCollectiveAction(
          scenario.id,
          currentRound,
          scenario.effects.targetCredits,
          scenario.effects.bonusPoints,
          scenario.effects.bonusType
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
        const results = await processRewardPool(
          scenario.id,
          currentRound,
          scenario.effects.scoreType,
          scenario.effects.rewards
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

      // Show winners screen
      setWinnersData(winners)
      setShowWinners(true)

      // Reload data to update leaderboard and refresh won orders
      await loadData()
      
      // Refresh won orders to ensure premium orders disappear if won
      const wonOrdersData = await getAllWonOrders()
      const wonOrderIds = new Set(wonOrdersData.map(w => w.order_id))
      setAllWonOrders(wonOrderIds)
      
      // Set winners data to display under orders
      setWinnersData(winners)
      setWinnersCalculatedForRound(currentRound)
      // Also show winners modal
      setShowWinners(true)
    } catch (error) {
      console.error("Error calculating winners:", error)
      alert("Error calculating winners. Please try again.")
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
      const readyStatus = await getAllTeamsReadyStatus(currentRound, adminGameMode)
      const allTeamsData = await getAllTeams(undefined, undefined, sessionName)
      
      // Map ready status to team names, only include teams from current session
      const statusMap = new Map(readyStatus.map(r => [r.team_id, r.is_ready]))
      const teamsWithStatus = allTeamsData
        .filter(team => team.session_name === sessionName)
        .map(team => ({
          team_id: team.id,
          team_name: team.team_name,
          is_ready: statusMap.get(team.id) || false
        }))
      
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
  const handleEndRoundEarly = async () => {
    if (confirm("Are you sure you want to end the round early? All teams should have finished their decisions.")) {
      await updateGameState({ round_ended: true })
      setRoundEnded(true)
      setRoundStarted(false)
      setTimeRemaining(0)
      setRoundStartTime(null)
    }
  }

  // End current session
  const handleEndSession = async () => {
    if (!sessionName) {
      alert("No active session to end.")
      return
    }

    const currentSessionName = sessionName // Store before clearing
    const confirmEnd = confirm(
      `Are you sure you want to end the session "${currentSessionName}"?\n\n` +
      "This will mark the session as ended. Teams from this session will no longer appear in the leaderboard. You can start a new session from the admin lobby."
    )

    if (!confirmEnd) {
      return
    }

    try {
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

      // Redirect to admin lobby
      router.push("/admin/lobby")
    } catch (error) {
      console.error("Error ending session:", error)
      alert("Error ending session. Please try again.")
    }
  }

  // Advance to next round
  const handleNextRound = async () => {
    const gameLength = getGameLength(adminGameMode)
    if (currentRound < gameLength) {
      const nextRound = currentRound + 1
      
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
    } else {
      // Round 8 - check badge path results before ending
      await checkBadgePathResults()
      alert("Game complete! All 8 rounds finished. Badge path results have been processed.")
    }
  }

  // Actually advance to the next round (called after greenwashing popup is closed)
  const actuallyAdvanceRound = async (nextRound: number) => {
    try {
      // Update game state in database first
      const success = await updateGameState({
        current_round: nextRound,
        round_ended: false,
        round_start_time: undefined,
      })
        
      if (success) {
        // Update local state immediately
        setCurrentRound(nextRound)
        setRoundEnded(false)
        setRoundStarted(false)
        setTimeRemaining(240)
        setRoundStartTime(null)
        setShowWinners(false)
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
        alert("Error advancing to next round. Please check the browser console (F12) for details and try again.")
      }
    } catch (error) {
      console.error("Error in actuallyAdvanceRound:", error)
      alert(`Error advancing to next round: ${error instanceof Error ? error.message : 'Unknown error'}. Please check the browser console (F12) for details.`)
    }
  }

  // Timer countdown effect - updates every second
  useEffect(() => {
    if (!roundStarted || roundEnded || !roundStartTime) return

    const interval = setInterval(() => {
      const now = Date.now()
      const elapsed = Math.floor((now - roundStartTime) / 1000)
      const remaining = Math.max(0, roundDuration - elapsed)
      setTimeRemaining(remaining)

      if (remaining === 0) {
        setRoundStarted(false)
        updateGameState({ round_ended: true })
        setRoundEnded(true)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [roundStarted, roundEnded, roundStartTime, roundDuration])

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
        const gameMode = "executive" // Default, can be made dynamic
        const allReady = await areAllTeamsReady(currentRound, gameMode)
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
  }, [roundStarted, roundEnded, currentRound, allTeamsReady])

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

  const minutes = Math.floor(timeRemaining / 60)
  const seconds = timeRemaining % 60
  const timeString = `${minutes}:${seconds.toString().padStart(2, "0")}`

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      {/* All Teams Ready Notification */}
      {showAllReadyNotification && allTeamsReady && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="w-full max-w-md">
            <CardHeader className="bg-green-50">
              <CardTitle className="text-xl text-green-800 flex items-center gap-2">
                <CheckCircle className="h-5 w-5" />
                All Teams Ready
              </CardTitle>
            </CardHeader>
            <CardContent className="py-6">
              <p className="text-slate-700 text-center">
                All teams have finished their investments and bidding decisions. You can end the round early.
              </p>
            </CardContent>
            <CardFooter className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setShowAllReadyNotification(false)}
              >
                Dismiss
              </Button>
              <Button
                onClick={() => {
                  setShowAllReadyNotification(false)
                  handleEndRoundEarly()
                }}
                className="bg-emerald-600 hover:bg-emerald-700"
              >
                End Round Now
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Greenwashing Penalty Popup (Before Round 6) */}
      {showGreenwashingPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <CardTitle className="text-2xl text-red-600">
                Flash News! Investigative Report Audits Supplier Sustainability Claims!
              </CardTitle>
              <CardDescription>Round 6 - Greenwashing Penalties</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                <p className="text-slate-700 whitespace-pre-line leading-relaxed mb-4">
                  An independent media group is running a surprise audit on the apparel industry, comparing suppliers' public sustainability investments with their operational practices to expose 'greenwashing'.
                </p>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed font-semibold">
                  As a result of the audits, following firms are suspected for 'greenwashing' due to their contradicting activities like investing in "Provide Fair Wages" while they also do "Aggressive Cost-Cutting". These firms are penalised with -10 Social Score and are blocked from bidding on orders from "Ethical Brands" (Ds) for the next round.
                </p>
              </div>
              {greenwashingTeams.length > 0 ? (
                <div className="bg-red-50 p-4 rounded-lg border border-red-200">
                  <h3 className="font-semibold text-red-800 mb-3">Penalized Teams:</h3>
                  <ul className="space-y-2">
                    {greenwashingTeams.map((team) => (
                      <li key={team.team_id} className="text-red-700">
                        • {team.team_name} (-10 Social Score, blocked from D orders)
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                  <p className="text-green-700">No teams were found with contradictory investments. No penalties will be applied.</p>
                </div>
              )}
            </CardContent>
            <CardFooter className="flex justify-end gap-2">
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
              >
                Apply Penalties & Start Round 6
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Winners Screen */}
      {showWinners && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <CardTitle className="text-2xl flex items-center gap-2">
                <Trophy className="h-6 w-6 text-amber-500" />
                Round {currentRound} Winners
              </CardTitle>
              <CardDescription>Results for all orders this round</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {winnersData.length === 0 ? (
                <div className="text-center py-12">
                  <Trophy className="h-12 w-12 text-slate-300 mx-auto mb-4" />
                  <p className="text-slate-600 text-lg mb-2">No winners to display</p>
                  <p className="text-slate-500 text-sm">
                    No bids were submitted for any orders in this round.
                  </p>
                </div>
              ) : (
                winnersData.map((winner, index) => (
                  <div key={index} className="space-y-2">
                    {isLargeCohortGame(adminGameMode) && winner.universe && (
                      <div className="mb-1">
                        <Badge variant="outline" className="text-xs font-semibold">
                          Universe {winner.universe}
                        </Badge>
                      </div>
                    )}
                    <Card
                      className={`border-2 ${
                        winner.winnerTeam !== "No bids" && winner.winnerTeam !== "No eligible winner"
                          ? "border-emerald-200 bg-emerald-50"
                          : "border-slate-200 bg-slate-50"
                      }`}
                    >
                      <CardContent className="py-4">
                        <div className="flex items-center justify-between">
                          <div className="flex-1">
                            <h3 className="font-semibold text-slate-800 text-lg mb-2">{winner.orderName}</h3>
                            {winner.winnerTeam !== "No bids" && winner.winnerTeam !== "No eligible winner" ? (
                              <div className="flex items-center gap-4">
                                <Badge className="bg-emerald-600 text-white">
                                  Winner: {winner.winnerTeam}
                                </Badge>
                                <Badge variant="secondary" className="bg-amber-100 text-amber-700">
                                  Bid Amount: {winner.bidAmount.toFixed(1)} Cr
                                </Badge>
                              </div>
                            ) : (
                              <Badge variant="outline" className="border-slate-300 text-slate-500">
                                {winner.winnerTeam}
                              </Badge>
                            )}
                          </div>
                          {winner.winnerTeam !== "No bids" && winner.winnerTeam !== "No eligible winner" && (
                            <CheckCircle className="h-6 w-6 text-emerald-600" />
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                ))
              )}
            </CardContent>
            <CardFooter className="flex justify-end gap-2">
              <Button
                onClick={() => setShowWinners(false)}
                variant="outline"
              >
                Close
              </Button>
              <Button
                onClick={() => {
                  setShowWinners(false)
                  handleNextRound()
                }}
                className="bg-emerald-600 hover:bg-emerald-700"
              >
                Next Round
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Header - Only Logo, Game Name, Round Info */}
      <header style={{ backgroundColor: '#ffffff', padding: '1rem 2rem', borderBottom: '1px solid #e2e8f0' }}>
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
            {roundStarted && !roundEnded && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                paddingLeft: '1rem',
                paddingRight: '1rem',
                paddingTop: '0.5rem',
                paddingBottom: '0.5rem',
                backgroundColor: timeRemaining <= 30 ? '#fee2e2' : timeRemaining <= 60 ? '#fef3c7' : '#dbeafe',
                border: `1px solid ${timeRemaining <= 30 ? '#fecaca' : timeRemaining <= 60 ? '#fde68a' : '#bfdbfe'}`,
                borderRadius: '0.5rem'
              }}>
                <Clock className={`h-4 w-4 ${timeRemaining <= 30 ? 'text-red-600' : timeRemaining <= 60 ? 'text-yellow-600' : 'text-blue-600'}`} />
                <span style={{
                  fontSize: '0.875rem',
                  fontWeight: '700',
                  color: timeRemaining <= 30 ? '#dc2626' : timeRemaining <= 60 ? '#d97706' : '#2563eb',
                  letterSpacing: '-0.02em'
                }}>
                  {timeString}
                </span>
              </div>
            )}
          </div>
        </div>
      </header>

      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '2rem', backgroundColor: '#f8fafc', minHeight: 'calc(100vh - 200px)' }}>
        {/* Leaderboard and Debrief Buttons - Below Header */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', marginBottom: '2rem' }}>
          <Button
            onClick={() => setShowLeaderboard(!showLeaderboard)}
            style={{
              backgroundColor: '#fbbf24',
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
            <Trophy className="h-4 w-4" />
            {showLeaderboard ? 'Hide Leaderboard' : 'Show Leaderboard'}
          </Button>
          <Button
            onClick={() => router.push("/admin/debrief")}
            style={{
              backgroundColor: '#6b7280',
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
            <BarChart3 className="h-4 w-4" />
            Debrief
          </Button>
        </div>

        {showLeaderboard ? (
          /* Leaderboard View - Matching Debrief Page Quality */
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)', border: '1px solid #e2e8f0', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                <div>
                  <CardTitle style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>
                    Leaderboard
                  </CardTitle>
                  <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                    Sortable by Eco, Env, Soc, and Credits.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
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
                        backgroundColor: leaderboardSortField === field ? '#0f172a' : '#ffffff',
                        color: leaderboardSortField === field ? '#ffffff' : '#374151',
                        border: '1px solid #d1d5db',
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
                      <LineChart className="h-4 w-4" />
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
                    const isTop3 = index < 3
                    return (
                      <div
                        key={team.id}
                        style={{
                          backgroundColor: isTop3 ? (index === 0 ? '#fef3c7' : index === 1 ? '#f3f4f6' : '#fed7aa') : '#f9fafb',
                          border: isTop3 ? (index === 0 ? '1px solid #fbbf24' : index === 1 ? '1px solid #9ca3af' : '1px solid #fb923c') : '1px solid #e5e7eb',
                          borderRadius: '0.5rem',
                          padding: '1rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minWidth: '2.5rem',
                              height: '2rem',
                              padding: '0 0.75rem',
                              borderRadius: '0.375rem',
                              backgroundColor: '#0f172a',
                              color: '#ffffff',
                              fontWeight: '700',
                              fontSize: '0.875rem',
                              letterSpacing: '-0.02em',
                              flexShrink: 0
                            }}>
                              #{index + 1}
                            </div>
                            <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', margin: 0 }}>
                              {team.team_name}
                            </h3>
                          </div>
                          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginLeft: 'calc(2.5rem + 0.75rem)' }}>
                            <Badge style={{ backgroundColor: '#fef3c7', color: '#92400e', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                              Eco: {team.eco_points}
                            </Badge>
                            <Badge style={{ backgroundColor: '#b6e4d6', color: '#075985', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                              Env: {team.env_points}
                            </Badge>
                            <Badge style={{ backgroundColor: '#fce7f3', color: '#991b1b', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                              Soc: {team.soc_points}
                            </Badge>
                            <Badge style={{ backgroundColor: '#0f172a', color: '#ffffff', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem' }}>
                              {team.credits.toFixed(1)} Cr
                            </Badge>
                          </div>
                        </div>
                        {isTop3 && (
                          <Trophy className={`h-6 w-6 ${index === 0 ? 'text-yellow-500' : index === 1 ? 'text-gray-400' : 'text-orange-400'}`} />
                        )}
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Order Cards - 5 in One Line, No Scroll */}
            <div style={{ 
              display: 'flex', 
              flexWrap: 'nowrap', 
              gap: '0.75rem', 
              justifyContent: 'center',
              alignItems: 'flex-start',
              width: '100%',
              padding: '0 1rem',
              boxSizing: 'border-box'
            }}>
              {currentRoundOrders.map((order, index) => {
                const isP1 = order.id === 'P1'
                return (
                  <Card 
                    key={order.id} 
                    style={{ 
                      width: 'calc((100% - 3rem) / 5)',
                      minWidth: '0',
                      flexShrink: 0,
                      height: '380px',
                      backgroundColor: isP1 ? '#ffffff' : '#ffffff',
                      border: isP1 ? '2px solid #fbbf24' : '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      boxShadow: isP1 ? '0 4px 6px -1px rgba(0, 0, 0, 0.1)' : '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
                      background: isP1 ? 'linear-gradient(135deg, #fef3c7 0%, #fde68a 50%, #fcd34d 100%)' : undefined,
                      display: 'flex',
                      flexDirection: 'column'
                    }}
                  >
                    <CardHeader style={{ padding: '1rem', paddingBottom: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.5rem', gap: '0.5rem' }}>
                        <CardTitle style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', flex: 1 }}>
                          {order.id}. {order.name}
                        </CardTitle>
                        <Badge style={{ backgroundColor: '#4ade80', color: '#ffffff', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em', borderRadius: '0.375rem', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', flexShrink: 0, alignSelf: 'flex-start' }}>
                          {order.revenue} Cr
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent style={{ padding: '0 1rem 1rem 1rem', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', flex: 1 }}>
                        <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', lineHeight: '1.5' }}>
                          {order.description}
                        </CardDescription>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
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
                      {/* Winner Display - Show when round ends */}
                      {roundEnded && winnersData.length > 0 && (() => {
                        const winner = winnersData.find(w => w.orderName === order.id)
                        if (winner && winner.winnerTeam !== "No bids" && winner.winnerTeam !== "No eligible winner") {
                          return (
                            <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid #e5e7eb' }}>
                              <Badge style={{ backgroundColor: '#00798c', color: '#ffffff', padding: '0.25rem 0.5rem', fontSize: '0.75rem', letterSpacing: '-0.02em' }}>
                                Winner: {winner.winnerTeam}
                              </Badge>
                            </div>
                          )
                        }
                        return null
                      })()}
                    </CardContent>
                  </Card>
                )
              })}
            </div>

            {/* Team Status Box - Two Columns, Double Width of Order Card */}
            {teamsReadyStatus.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1.5rem' }}>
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
                              color: team.is_ready ? '#00798c' : '#6b7280',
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
                              color: team.is_ready ? '#00798c' : '#6b7280',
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
            )}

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

      {/* Footer - 4 Buttons: Refresh, End Session, Start Round, Instructions Guide */}
      <footer style={{ backgroundColor: '#ffffff', padding: '1rem 2rem', borderTop: '1px solid #e2e8f0', position: 'sticky', bottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', maxWidth: '1200px', margin: '0 auto', flexWrap: 'wrap' }}>
          <Button
            onClick={loadData}
            style={{
              backgroundColor: '#f3f4f6',
              color: '#374151',
              border: '1px solid #d1d5db',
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
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          {sessionName && (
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
          )}
          {!roundStarted && !roundEnded && (
            <Button
              onClick={handleStartRound}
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
              Start Round {currentRound}
            </Button>
          )}
          {roundEnded && !showWinners && (
            <Button
              onClick={handleCalculateWinners}
              disabled={calculatingWinners}
              style={{
                backgroundColor: calculatingWinners ? '#9ca3af' : '#16a34a',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.5rem',
                padding: '0.5rem 1.5rem',
                fontSize: '0.875rem',
                fontWeight: '500',
                cursor: calculatingWinners ? 'not-allowed' : 'pointer',
                letterSpacing: '-0.02em',
                opacity: calculatingWinners ? 0.5 : 1,
                width: '180px',
                height: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <Trophy className="h-4 w-4" />
              {calculatingWinners ? "Calculating..." : "Calculate Winners"}
            </Button>
          )}
          <Button
            onClick={() => router.push("/admin/instructions?from=admin")}
            style={{
              backgroundColor: '#0f172a',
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
            Instructor Guidance
          </Button>
        </div>
      </footer>
    </div>
  )
}

