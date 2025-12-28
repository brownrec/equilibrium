"use client"

import { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import { Trophy, RefreshCw, Eye, EyeOff, Play, Clock, CheckCircle, Settings, BarChart3, X } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAllTeams, getGameState, updateGameState, getAllBidsForRound, areAllTeamsReady, getAllWonOrders, detectGreenwashingTeams, applyGreenwashingPenalty, checkBadgePathResults } from "@/lib/team-operations"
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
    } catch (error) {
      console.error("Error calculating winners:", error)
      alert("Error calculating winners. Please try again.")
    } finally {
      setCalculatingWinners(false)
    }
  }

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
    <div className="min-h-screen bg-slate-50">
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

      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto max-w-7xl px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Admin Control Room</h1>
              <div className="flex items-center gap-3 mt-1">
                <p className="text-sm text-slate-600">Round {currentRound} of {getGameLength(adminGameMode)}</p>
                {sessionName && (
                  <>
                    <span className="text-slate-400">•</span>
                    <Badge variant="outline" className="text-xs border-purple-300 text-purple-700">
                      {sessionName}
                    </Badge>
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-4">
              <Button
                onClick={() => router.push("/admin/instructions?from=admin")}
                variant="outline"
                className="border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                Instructor Guidance
              </Button>
              <Button
                onClick={() => router.push("/admin/debrief")}
                variant="outline"
                className="border-purple-500 text-purple-600 hover:bg-purple-50"
              >
                <BarChart3 className="h-4 w-4 mr-2" />
                Debrief
              </Button>
              {sessionName ? (
                <Button
                  onClick={handleEndSession}
                  variant="outline"
                  className="border-red-500 text-red-600 hover:bg-red-50 hover:text-red-700"
                >
                  <X className="h-4 w-4 mr-2" />
                  End Session
                </Button>
              ) : (
                <Button
                  onClick={() => router.push("/admin/lobby")}
                  variant="outline"
                  className="border-slate-300 text-slate-600 hover:bg-slate-50"
                >
                  <Settings className="h-4 w-4 mr-2" />
                  Start Session
                </Button>
              )}
              {roundStarted && !roundEnded && (
                <div className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${
                  timeRemaining <= 30 
                    ? "bg-red-50 border-red-200" 
                    : timeRemaining <= 60
                    ? "bg-yellow-50 border-yellow-200"
                    : "bg-blue-50 border-blue-200"
                }`}>
                  <Clock className={`h-5 w-5 ${
                    timeRemaining <= 30 
                      ? "text-red-600" 
                      : timeRemaining <= 60
                      ? "text-yellow-600"
                      : "text-blue-600"
                  }`} />
                  <span className={`text-lg font-bold ${
                    timeRemaining <= 30 
                      ? "text-red-600" 
                      : timeRemaining <= 60
                      ? "text-yellow-600"
                      : "text-blue-600"
                  }`}>
                    {timeString}
                  </span>
                </div>
              )}
              {roundStarted && !roundEnded && (
                <Button
                  onClick={handleEndRoundEarly}
                  variant="outline"
                  className="border-orange-500 text-orange-600 hover:bg-orange-50"
                >
                  End Round Early
                </Button>
              )}
              {!roundStarted && !roundEnded && (
                <Button
                  onClick={handleStartRound}
                  className="bg-emerald-600 hover:bg-emerald-700"
                >
                  <Play className="h-4 w-4 mr-2" />
                  Start Round {currentRound}
                </Button>
              )}
              {roundEnded && !showWinners && (
                <Button
                  onClick={handleCalculateWinners}
                  disabled={calculatingWinners}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  <Trophy className="h-4 w-4 mr-2" />
                  {calculatingWinners ? "Calculating..." : "Calculate Winners"}
                </Button>
              )}
              {showWinners && (
                <Button
                  onClick={() => {
                    setShowWinners(false)
                    handleNextRound()
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700"
                >
                  Next Round
                </Button>
              )}
              <Button
                onClick={() => setShowLeaderboard(!showLeaderboard)}
                variant="outline"
              >
                {showLeaderboard ? (
                  <>
                    <EyeOff className="h-4 w-4 mr-2" />
                    Hide Leaderboard
                  </>
                ) : (
                  <>
                    <Trophy className="h-4 w-4 mr-2" />
                    Show Leaderboard
                  </>
                )}
              </Button>
              <Button
                onClick={loadData}
                variant="outline"
                className="gap-2"
              >
                <RefreshCw className="h-4 w-4" />
                Refresh
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        {showLeaderboard ? (
          /* Leaderboard View */
          <div className="space-y-4">
            <div className="flex items-center gap-2 mb-6">
              <Trophy className="h-6 w-6 text-amber-500" />
              <h2 className="text-2xl font-bold text-slate-900">Leaderboard</h2>
            </div>
            <div className="grid gap-4">
              {teams.map((team, index) => (
                <Card
                  key={team.id}
                  className={`border-2 ${
                    index === 0
                      ? "border-amber-400 bg-amber-50"
                      : index === 1
                      ? "border-slate-300 bg-slate-50"
                      : index === 2
                      ? "border-orange-300 bg-orange-50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <CardContent className="py-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div
                          className={`flex h-12 w-12 items-center justify-center rounded-full font-bold text-lg ${
                            index === 0
                              ? "bg-amber-400 text-white"
                              : index === 1
                              ? "bg-slate-300 text-white"
                              : index === 2
                              ? "bg-orange-300 text-white"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {index + 1}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-semibold text-slate-800">{team.team_name}</h3>
                            {isLargeCohortGame(adminGameMode) && team.universe && (
                              <Badge variant="outline" className="text-xs">
                                {getUniverseDisplay(team.universe)}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-4 mt-1">
                            <Badge variant="secondary" className="bg-amber-100 text-amber-700">
                              {team.credits.toFixed(1)} Cr
                            </Badge>
                            <div className="flex items-center gap-3 text-sm">
                              <span className="text-emerald-600 font-medium">
                                Eco: {team.eco_points}
                              </span>
                              <span className="text-sky-600 font-medium">
                                Env: {team.env_points}
                              </span>
                              <span className="text-violet-600 font-medium">
                                Soc: {team.soc_points}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                      {index < 3 && (
                        <Trophy
                          className={`h-8 w-8 ${
                            index === 0
                              ? "text-amber-500"
                              : index === 1
                              ? "text-slate-400"
                              : "text-orange-400"
                          }`}
                        />
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
              {teams.length === 0 && (
                <Card>
                  <CardContent className="py-12 text-center">
                    <p className="text-slate-500">No teams registered yet.</p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        ) : (
          /* Current Round Orders View */
          <div className="space-y-6">
            <div className="flex items-center gap-2 mb-6">
              <h2 className="text-2xl font-bold text-slate-900">Round {currentRound} Orders</h2>
              <Badge variant="secondary" className="bg-slate-100">
                {currentRoundOrders.length} orders
              </Badge>
            </div>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {currentRoundOrders.map((order) => (
                <Card key={order.id} className="border-slate-200 bg-white">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between">
                      <CardTitle className="text-lg text-slate-800">{order.id}. {order.name}</CardTitle>
                      <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                        {order.revenue} Cr
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <CardDescription className="text-slate-600">{order.description}</CardDescription>
                    <div className="space-y-2">
                      <span className="text-sm font-medium text-slate-700">Requirements</span>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline" className="border-slate-300 text-slate-600">
                          {getRequirementDisplay(order)}
                        </Badge>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100">
                      <span className="text-sm text-slate-500">Min Bid: </span>
                      <span className="text-sm font-semibold text-slate-700">{order.min_bid} Cr</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
            {currentRoundOrders.length === 0 && (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-slate-500">No orders available for this round.</p>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
