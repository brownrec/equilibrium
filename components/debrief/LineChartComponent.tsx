"use client"

import React, { useEffect, useRef, useState } from "react"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea } from "recharts"
import { formatAxisTick, formatRoundTick } from "./chart-format"

interface LineChartData {
  round: number
  [key: string]: number | string
}

type StrategyProfile = "eco" | "sust" | "balanced"

type RoleNameGroup = {
  label: string
  teams: Array<{ name: string; strategy: StrategyProfile }>
}

interface LineChartComponentProps {
  data: LineChartData[]
  metric: "eco" | "env" | "soc"
  title: string
  colors?: string[]
  maxRounds?: number
  teamGroups?: {
    control?: string[]
    affected?: string[]
    other?: string[]
    controlNames?: string[]
    affectedNames?: string[]
    affectedLabel?: string
    roleNameGroups?: RoleNameGroup[]
  }
  thresholdRound?: number
  showThresholdGuides?: boolean
  showTooltip?: boolean
  controlThresholdRound?: number
  showControlRoundsColumn?: boolean
}

export default function LineChartComponent({ 
  data, 
  metric, 
  title, 
  colors = ["#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899", "#14b8a6", "#f97316", "#84cc16", "#6366f1"],
  maxRounds,
  teamGroups,
  thresholdRound,
  showThresholdGuides = true,
  showTooltip = true,
  controlThresholdRound,
  showControlRoundsColumn = false,
}: LineChartComponentProps) {
  const strategyTextColor = (strategy: StrategyProfile): string => {
    if (strategy === "eco") return "#edae49"
    if (strategy === "sust") return "#16a34a"
    return "#f97316"
  }

  const metricKey = `${metric}_points`
  const metricLabelBase = metric === "eco" ? "ECO Points" : metric === "env" ? "ENV Points" : "SOC Points"
  const metricLabel = `${metricLabelBase} (Average points per round)`
  const chartContainerRef = useRef<HTMLDivElement | null>(null)
  const [chartWidth, setChartWidth] = useState(800)

  // Filter data to max rounds if specified
  const filteredData = maxRounds ? data.filter(d => d.round <= maxRounds) : data

  // Debug: Log data to see what we're working with
  console.log("LineChartComponent - Received data:", filteredData.length, "points")
  if (filteredData.length > 0) {
    console.log("LineChartComponent - First data point keys:", Object.keys(filteredData[0]))
    console.log("LineChartComponent - First data point:", JSON.stringify(filteredData[0], null, 2))
    console.log("LineChartComponent - All data points:", JSON.stringify(filteredData, null, 2))
  }

  // Get all team keys (excluding 'round') and sort by team number
  // Check all data points, not just the first one, in case keys vary
  const allKeys = new Set<string>()
  filteredData.forEach(d => {
    Object.keys(d).forEach(k => {
      if (k !== "round" && !k.endsWith("__total")) {
        allKeys.add(k)
      }
    })
  })
  const teamKeys = Array.from(allKeys)
  
  // Calculate min and max values across all data points and all team keys
  let minValue = Infinity
  let maxValue = -Infinity
  filteredData.forEach(d => {
    teamKeys.forEach(key => {
      const value = typeof d[key] === 'number' ? d[key] : (typeof d[key] === 'string' ? parseFloat(d[key]) || 0 : 0)
      if (typeof value === 'number' && value < minValue) minValue = value
      if (typeof value === 'number' && value > maxValue) maxValue = value
    })
  })
  
  // Keep a visible vertical range even when all values are zero, starting from 0.
  const allValuesZero = minValue === 0 && maxValue === 0
  const yAxisDomain = allValuesZero
    ? [0, 4]
    : minValue === maxValue
      ? [Math.max(0, minValue - 1), maxValue + 1]
      : [Math.max(0, Math.floor(minValue * 0.9)), Math.ceil(maxValue * 1.1)] // Add 10% padding
  
  // Debug: Log team keys and values
  console.log("LineChartComponent - Extracted team keys:", teamKeys)
  console.log("LineChartComponent - Will render", teamKeys.length, "lines")
  console.log("LineChartComponent - Value range: min =", minValue, ", max =", maxValue)
  console.log("LineChartComponent - Y-axis domain:", yAxisDomain)
  
  // Debug: Log team keys to see what we're working with
  if (teamKeys.some(k => k.includes("Control Teams") || k.includes("Affected Teams"))) {
    console.log("LineChartComponent - Team keys with Control/Affected Teams:", teamKeys)
  }
  
  // Helper function to extract team number from key
  const getTeamNumber = (key: string): number => {
    // Try to extract number from formats like "1.a111 (Control)" or "Team 1 (Control)"
    const match = key.match(/^(\d+)/) || key.match(/Team\s+(\d+)/)
    return match ? parseInt(match[1], 10) : 999
  }
  
  // Sort team keys by team number, but group in pairs (1-2, 3-4, 5-6, etc.)
  const sortedTeamKeys = [...teamKeys].sort((a, b) => {
    const numA = getTeamNumber(a)
    const numB = getTeamNumber(b)
    // Group in pairs: 1-2, 3-4, 5-6, 7-8, 9-10
    const pairA = Math.floor((numA - 1) / 2)
    const pairB = Math.floor((numB - 1) / 2)
    if (pairA !== pairB) {
      return pairA - pairB
    }
    // Within same pair, sort by number
    return numA - numB
  })
  
  // Check if this is a Promise Check scenario (has keys like "Opt-in Teams (Avg)", "Non Opt-in Teams (Avg)", etc.)
  const isPromiseCheckScenario = teamKeys.some(key => 
    key.includes("Opt-in") || key.includes("Non Opt-in") || 
    key.includes("Penalized") || key.includes("Non-Penalized") ||
    key.includes("Threatened") || key.includes("Incentivized") ||
    key.includes("Opt-out") ||
    key.includes("ECO Teams") ||
    key.includes("SUST Teams") ||
    key.includes("BALANCED Teams")
  )
  
  // Team color mapping
  const getTeamColor = (key: string, index?: number): string => {
    const lowerKey = key.toLowerCase()

    // Altogether graph: keep every line clearly distinguishable.
    if (lowerKey.includes("eco teams (avg)")) return "#f59e0b"
    if (lowerKey.includes("sust penalized (avg)")) return "#000000"
    if (lowerKey.includes("sust threatened (avg)")) return "#2563eb"
    if (lowerKey.includes("sust incentivized (avg)")) return "#86efac"
    if (lowerKey.includes("balanced penalized (avg)")) return "#8b4513"
    if (lowerKey.includes("balanced threatened (avg)")) return "#dc2626"
    if (lowerKey.includes("balanced incentivized (avg)")) return "#fb923c"

    // Strategy-based scenario 3 palette
    if (lowerKey.includes("eco teams")) return "#edae49"
    if (lowerKey.includes("sust")) {
      // Check non-penalized first ("non-penalized" also contains "penalized").
      if (lowerKey.includes("non-penalized")) return "#86efac"
      if (lowerKey.includes("incentivized")) return "#86efac" // light green
      if (lowerKey.includes("penalized")) return "#065f46" // dark green
      if (lowerKey.includes("threatened")) return "#065f46" // match penalized SUST
      return "#00798c"
    }
    if (lowerKey.includes("balanced")) {
      // Check non-penalized first ("non-penalized" also contains "penalized").
      if (lowerKey.includes("non-penalized")) return "#fb923c"
      if (lowerKey.includes("incentivized")) return "#fb923c" // light orange
      if (lowerKey.includes("penalized")) return "#9a3412" // dark red-brown
      if (lowerKey.includes("threatened")) return "#9a3412" // match penalized BALANCED
      return "#d97706"
    }

    const strategyLetter = key.includes("(E)") ? "E" : key.includes("(S)") ? "S" : key.includes("(B)") ? "B" : null
    const strategyColorByGroup = (group: "control" | "coercive" | "mimetic" | "public" | "reward"): string => {
      if (group === "control") {
        return strategyLetter === "E" ? "#111827" : strategyLetter === "S" ? "#4b5563" : "#9ca3af"
      }
      if (group === "coercive") {
        return strategyLetter === "E" ? "#1d4ed8" : strategyLetter === "S" ? "#2563eb" : "#93c5fd"
      }
      if (group === "mimetic") {
        return strategyLetter === "E" ? "#166534" : strategyLetter === "S" ? "#16a34a" : "#86efac"
      }
      if (group === "public") {
        return strategyLetter === "E" ? "#b45309" : strategyLetter === "S" ? "#d97706" : "#fcd34d"
      }
      return strategyLetter === "E" ? "#7c3aed" : strategyLetter === "S" ? "#8b5cf6" : "#c4b5fd"
    }

    // Check if this is a universe-based game with group names
    if (key && typeof key === 'string') {
      if (key.includes("Control Teams") || key === "Control Teams") {
        return strategyColorByGroup("control")
      }
      if (key.includes("Coercive Teams") || key === "Coercive Teams") {
        return strategyColorByGroup("coercive")
      }
      if (key.includes("Mimetic Teams") || key === "Mimetic Teams") {
        return strategyColorByGroup("mimetic")
      }
      if (key.includes("Public Goods Teams") || key === "Public Goods Teams") {
        return strategyColorByGroup("public")
      }
      if (key.includes("Reward Pooling Teams") || key === "Reward Pooling Teams") {
        return strategyColorByGroup("reward")
      }
      // Legacy support for "Affected Teams"
      if (key.includes("Affected Teams") || key === "Affected Teams") {
        return "#1d4ed8" // blue
      }
    }
    
    // For Promise Check scenario, use specific colors based on number of groups
    if (isPromiseCheckScenario) {
      const promiseCheckColors = ["#3b82f6", "#ef4444", "#10b981", "#f59e0b"] // blue, red, green, yellow/orange
      // Get the index of this key in the sorted team keys
      const keyIndex = index !== undefined ? index : sortedTeamKeys.indexOf(key)
      return promiseCheckColors[keyIndex % promiseCheckColors.length]
    }
    
    // For other scenarios, use team number-based colors
    const teamNum = getTeamNumber(key)
    const teamColors: Record<number, string> = {
      1: "#000000", // black
      2: "#64748b",
      3: "#3f6212",
      4: "#65a30d",
      5: "#991b1b",
      6: "#ea580c",
      7: "#6d28d9",
      8: "#be185d",
      9: "#1d4ed8",
      10: "#0f766e"
    }
    return teamColors[teamNum] || colors[teamNum % colors.length]
  }

  const getDisplayName = (key: string): string => {
    if (!key || typeof key !== "string") return key || ""
    if (
      key === "Control Teams" ||
      key === "Coercive Teams" ||
      key === "Mimetic Teams" ||
      key === "Public Goods Teams" ||
      key === "Reward Pooling Teams" ||
      key === "Affected Teams"
    ) {
      return key
    }

    const withoutGroup = key
      .replace(/\s*\(Control\)\s*$/i, "")
      .replace(/\s*\(Mimetic\)\s*$/i, "")
      .replace(/\s*\(Coercive\)\s*$/i, "")
      .replace(/\s*\(Affected\)\s*$/i, "")
      .replace(/\s*\(Public Goods\)\s*$/i, "")
      .replace(/\s*\(Reward Pooling\)\s*$/i, "")
      .trim()

    const numberNameMatch = withoutGroup.match(/^(\d+)\.(.+)$/)
    if (numberNameMatch && numberNameMatch[1] && numberNameMatch[2]) {
      return numberNameMatch[2].trim()
    }
    return withoutGroup || key
  }

  // Check if this is a universe game (group names as keys)
  const isUniverseGame = teamKeys.some(k =>
    k.includes("Control Teams") || k.includes("Coercive Teams") || k.includes("Mimetic Teams") ||
    k.includes("Public Goods Teams") || k.includes("Reward Pooling Teams") || k.includes("Affected Teams")
  )

  const getGroupName = (key: string): string => {
    if (isUniverseGame) return ""
    if (key.includes("(Control)")) return "Control"
    if (key.includes("(Coercive)")) return "Coercive"
    if (key.includes("(Mimetic)")) return "Mimetic"
    if (key.includes("(Public Goods)")) return "Public Goods"
    if (key.includes("(Reward Pooling)")) return "Reward Pooling"
    if (key.includes("(Affected)")) return "Affected"
    if (key.includes("Opt-in Teams") || key.includes("Opt-in Penalized") || key.includes("Opt-in Threatened") || key.includes("Opt-in Incentivized")) return "Opt-in"
    if (key.includes("Non Opt-in") || key.includes("Opt-out")) return "Non Opt-in"
    if (key.includes("Non-Penalized")) return "Non-Penalized"
    if (key.includes("Penalized")) return "Penalized"
    if (key.includes("Threatened")) return "Threatened"
    if (key.includes("Incentivized")) return "Incentivized"
    return isPromiseCheckScenario ? "" : "Other"
  }

  const renderedTeamKeys = [...sortedTeamKeys]
  const displayedRounds = filteredData.map((row) => Number(row.round)).filter((round) => Number.isFinite(round))
  const minDisplayedRound = displayedRounds.length > 0 ? Math.min(...displayedRounds) : 1
  const maxDisplayedRound = displayedRounds.length > 0 ? Math.max(...displayedRounds) : 1
  const thresholdInRange =
    showThresholdGuides &&
    typeof thresholdRound === "number" &&
    thresholdRound >= minDisplayedRound &&
    thresholdRound <= maxDisplayedRound
  const controlThresholdInRange =
    showControlRoundsColumn &&
    typeof controlThresholdRound === "number" &&
    controlThresholdRound >= minDisplayedRound &&
    controlThresholdRound <= maxDisplayedRound

  const getAverageIncreaseForWindow = (window: "before" | "after", key: string): number => {
    if (filteredData.length < 2 || typeof thresholdRound !== "number") return 0

    const increases: number[] = []
    for (let i = 1; i < filteredData.length; i++) {
      const prevRound = Number(filteredData[i - 1].round)
      const nextRound = Number(filteredData[i].round)
      const includePair = window === "before" ? nextRound <= thresholdRound : prevRound >= thresholdRound
      if (!includePair) continue
      const prevValueRaw = filteredData[i - 1][key]
      const nextValueRaw = filteredData[i][key]
      const prevValue =
        typeof prevValueRaw === "number" ? prevValueRaw : typeof prevValueRaw === "string" ? parseFloat(prevValueRaw) : NaN
      const nextValue =
        typeof nextValueRaw === "number" ? nextValueRaw : typeof nextValueRaw === "string" ? parseFloat(nextValueRaw) : NaN
      if (Number.isFinite(prevValue) && Number.isFinite(nextValue)) {
        increases.push(nextValue - prevValue)
      }
    }

    if (increases.length === 0) return 0
    return increases.reduce((sum, value) => sum + value, 0) / increases.length
  }

  const tooltipRows = renderedTeamKeys.map((key, index) => ({
    key,
    label: getDisplayName(key),
    color: getTeamColor(key, index),
    before: getAverageIncreaseForWindow("before", key),
    after: getAverageIncreaseForWindow("after", key),
  }))

  const getRoundsForWindow = (window: "before" | "after"): number[] => {
    if (typeof thresholdRound !== "number") return []
    if (window === "before") {
      if (showControlRoundsColumn && typeof controlThresholdRound === "number") {
        return displayedRounds.filter((round) => round > controlThresholdRound && round <= thresholdRound)
      }
      return displayedRounds.filter((round) => round <= thresholdRound)
    }
    return displayedRounds.filter((round) => round > thresholdRound)
  }
  const getControlRounds = (): number[] => {
    if (!(showControlRoundsColumn && typeof controlThresholdRound === "number")) return []
    return displayedRounds.filter((round) => round <= controlThresholdRound)
  }

  const getWindowAverage = (key: string, rounds: number[]): number => {
    if (!rounds.length) return 0
    const values = rounds.map((round) => {
      const row = filteredData.find((item) => Number(item.round) === round)
      if (!row) return NaN
      const raw = row[key]
      return typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN
    }).filter((value) => Number.isFinite(value)) as number[]
    if (!values.length) return 0
    return values.reduce((sum, value) => sum + value, 0) / values.length
  }

  const getWindowAverageTotal = (rounds: number[]): number => {
    if (!rounds.length || !renderedTeamKeys.length) return 0
    const totals = rounds.map((round) => {
      const row = filteredData.find((item) => Number(item.round) === round)
      if (!row) return NaN
      let total = 0
      for (const key of renderedTeamKeys) {
        const raw = row[key]
        const value = typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN
        if (!Number.isFinite(value)) return NaN
        total += value
      }
      return total
    }).filter((value) => Number.isFinite(value)) as number[]
    if (!totals.length) return 0
    return totals.reduce((sum, value) => sum + value, 0) / totals.length
  }

  const getWindowAverageTotalForKey = (key: string, rounds: number[]): number => {
    if (!rounds.length) return 0
    const keyTotals = rounds.map((round) => {
      const row = filteredData.find((item) => Number(item.round) === round)
      if (!row) return NaN
      const raw = row[`${key}__total`]
      return typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN
    }).filter((value) => Number.isFinite(value)) as number[]
    if (keyTotals.length > 0) {
      return keyTotals.reduce((sum, value) => sum + value, 0) / keyTotals.length
    }
    return getWindowAverageTotal(rounds)
  }

  const beforeRounds = getRoundsForWindow("before")
  const afterRounds = getRoundsForWindow("after")
  const controlRounds = getControlRounds()

  const standardizedRows = tooltipRows.map((row) => {
    const beforeAverage = getWindowAverage(row.key, beforeRounds)
    const afterAverage = getWindowAverage(row.key, afterRounds)
    const controlAverage = getWindowAverage(row.key, controlRounds)
    const beforeTotalForKey = getWindowAverageTotalForKey(row.key, beforeRounds)
    const afterTotalForKey = getWindowAverageTotalForKey(row.key, afterRounds)
    const controlTotalForKey = getWindowAverageTotalForKey(row.key, controlRounds)
    return {
      ...row,
      controlRatio: controlTotalForKey > 0 ? controlAverage / controlTotalForKey : 0,
      beforeRatio: beforeTotalForKey > 0 ? beforeAverage / beforeTotalForKey : 0,
      afterRatio: afterTotalForKey > 0 ? afterAverage / afterTotalForKey : 0,
    }
  })
  const shouldHighlightScenarioDifference = (beforeValue: number, afterValue: number): boolean => {
    if (beforeValue === 0 || afterValue === 0) return false
    return Math.abs(afterValue - beforeValue) >= 0.05
  }

  // Process title: remove "Between Teams" prefix and split by ":"
  let processedTitle = title
  if (processedTitle.startsWith("Between Teams:")) {
    processedTitle = processedTitle.replace("Between Teams:", "").trim()
  } else if (processedTitle.startsWith("Between Teams ")) {
    processedTitle = processedTitle.replace("Between Teams ", "").trim()
  }
  
  const titleParts = processedTitle.split(":")
  const mainTitle = titleParts[0]?.trim() || processedTitle
  const subtitle = titleParts.length > 1 ? titleParts.slice(1).join(":").trim() : null

  // Check if we have data and team keys
  if (filteredData.length === 0) {
    console.log("LineChartComponent - No data points available")
    return (
      <div className="space-y-4">
        <div style={{ textAlign: 'center' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.25rem' }}>
            {mainTitle}
          </h3>
          {subtitle && (
            <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0 }}>
              {subtitle}
            </p>
          )}
        </div>
        <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
          No data available for this chart.
        </div>
      </div>
    )
  }
  
  if (teamKeys.length === 0) {
    console.log("LineChartComponent - No team keys found in data")
    return (
      <div className="space-y-4">
        <div style={{ textAlign: 'center' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.25rem' }}>
            {mainTitle}
          </h3>
          {subtitle && (
            <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0 }}>
              {subtitle}
            </p>
          )}
        </div>
        <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
          No team data found. Make sure round stats have been recorded.
        </div>
      </div>
    )
  }

  useEffect(() => {
    const updateWidth = () => {
      const measuredWidth = chartContainerRef.current?.clientWidth || 0
      // Fallback width prevents blank charts when container is hidden during first render.
      setChartWidth(measuredWidth > 320 ? measuredWidth : 800)
    }

    updateWidth()
    const timeoutId = window.setTimeout(updateWidth, 120)
    window.addEventListener("resize", updateWidth)

    return () => {
      window.removeEventListener("resize", updateWidth)
      window.clearTimeout(timeoutId)
    }
  }, [title, filteredData.length])

  return (
    <div className="space-y-4">
      <div style={{ textAlign: 'center' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.25rem' }}>
          {mainTitle}
        </h3>
        {subtitle && (
          <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0 }}>
            {subtitle}
          </p>
        )}
      </div>
      <div ref={chartContainerRef} className="debrief-recharts-mount" style={{ width: "100%", overflowX: "auto", overflowY: "hidden" }}>
        <LineChart 
          width={chartWidth}
          height={450}
          data={filteredData}
          margin={{ top: 20, right: 30, left: 60, bottom: 60 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis 
            dataKey="round" 
            label={{ value: "Round", position: "insideBottom", offset: -5, style: { fontSize: '0.875rem', fill: '#64748b' } }}
            tick={{ fontSize: 12, fill: '#64748b' }}
            tickFormatter={formatRoundTick}
            allowDecimals={false}
          />
          <YAxis 
            label={{ value: metricLabel, angle: -90, position: "insideLeft", style: { fontSize: '0.875rem', fill: '#64748b', textAnchor: 'middle' } }}
            tick={{ fontSize: 12, fill: '#64748b' }}
            domain={yAxisDomain}
            allowDataOverflow={false}
            tickFormatter={formatAxisTick}
            allowDecimals={false}
          />
          <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
          {controlThresholdInRange && typeof controlThresholdRound === "number" && (
            <>
              <ReferenceArea x1={minDisplayedRound} x2={controlThresholdRound} fill="#dbeafe" fillOpacity={0.45} />
              <ReferenceLine x={controlThresholdRound} stroke="#2563eb" strokeDasharray="5 4" strokeWidth={2} />
            </>
          )}
          {thresholdInRange && typeof thresholdRound === "number" && (
            <>
              <ReferenceArea x1={thresholdRound} x2={maxDisplayedRound} fill="#fdf2f8" fillOpacity={0.5} />
              <ReferenceLine x={thresholdRound} stroke="#be123c" strokeDasharray="5 4" strokeWidth={2} />
            </>
          )}
          {showTooltip && (
            <Tooltip 
              contentStyle={{ backgroundColor: "white", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: '0.875rem' }}
              cursor={{ stroke: "#94a3b8", strokeWidth: 1 }}
              content={() => (
                <div
                  style={{
                    backgroundColor: "white",
                    border: "1px solid #e2e8f0",
                    borderRadius: "6px",
                    padding: "0.55rem",
                    width: showControlRoundsColumn ? "min(88vw, 560px)" : "min(82vw, 430px)",
                    minWidth: showControlRoundsColumn ? "320px" : "280px",
                    boxSizing: "border-box",
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: showControlRoundsColumn
                        ? "minmax(108px, 1fr) minmax(64px, 0.72fr) minmax(64px, 0.72fr) minmax(64px, 0.72fr)"
                        : "minmax(108px, 1fr) minmax(64px, 0.82fr) minmax(64px, 0.82fr)",
                      rowGap: "0.35rem",
                      columnGap: "0.3rem",
                    }}
                  >
                    <div style={{ fontSize: "0.72rem", color: "#64748b" }}>Standardised Stats</div>
                    {showControlRoundsColumn && (
                      <div style={{ fontSize: "0.72rem", color: "#64748b", textAlign: "center" }}>Control rounds</div>
                    )}
                    <div style={{ fontSize: "0.72rem", color: "#64748b", textAlign: "center" }}>Before Scenario</div>
                    <div style={{ fontSize: "0.72rem", color: "#64748b", textAlign: "center" }}>After Scenario</div>
                    {standardizedRows.map((row) => (
                      <React.Fragment key={`std-${row.key}`}>
                        {(() => {
                          const highlightDiff = shouldHighlightScenarioDifference(row.beforeRatio, row.afterRatio)
                          const highlightStyle = highlightDiff
                            ? { backgroundColor: "#fef08a", borderRadius: "4px", padding: "0.05rem 0.2rem" as const }
                            : undefined
                          return (
                            <>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", minWidth: 0 }}>
                          <span style={{ width: "12px", height: "2px", backgroundColor: row.color, flexShrink: 0 }} />
                          <span style={{ color: row.color, fontSize: "0.78rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {row.label}
                          </span>
                        </div>
                        {showControlRoundsColumn && (
                          <div style={{ fontWeight: 600, color: "#0f172a", fontSize: "0.82rem", textAlign: "center" }}>
                            {row.controlRatio.toFixed(2)}
                          </div>
                        )}
                        <div style={{ fontWeight: 600, color: "#0f172a", fontSize: "0.82rem", textAlign: "center" }}>
                          <span style={highlightStyle}>{row.beforeRatio.toFixed(2)}</span>
                        </div>
                        <div style={{ fontWeight: 600, color: "#0f172a", fontSize: "0.82rem", textAlign: "center" }}>
                          <span style={highlightStyle}>{row.afterRatio.toFixed(2)}</span>
                        </div>
                            </>
                          )
                        })()}
                      </React.Fragment>
                    ))}
                  </div>
                  {thresholdInRange && typeof thresholdRound === "number" && (
                    <div style={{ marginTop: "0.4rem", fontSize: "0.72rem", color: "#64748b" }}>
                      Scenario round: {thresholdRound}
                    </div>
                  )}
                </div>
              )}
            />
          )}
          {renderedTeamKeys.map((key, index) => {
            const color = getTeamColor(key, index)
            const hasData = filteredData.some(d => d[key] !== undefined && d[key] !== null)
            console.log(`LineChartComponent - Rendering line for key "${key}", hasData: ${hasData}, color: ${color}`)

            return (
              <Line
                key={key}
                type="monotone"
                dataKey={key}
                stroke={color}
                strokeWidth={3}
                name={key}
                connectNulls={true}
                dot={{ r: 5, fill: color }}
                activeDot={{ r: 7, fill: color }}
              />
            )
          })}
        </LineChart>
      </div>
      {/* Custom legend below chart - constrained within card */}
      <div style={{ paddingTop: "0.5rem", width: "100%", maxWidth: "100%", overflow: "hidden", display: "flex", justifyContent: "center" }}>
        {(() => {
          const renderGroupRow = (label: string, keys: string[]) => {
            const slotsPerRow = 3
            const rows: Array<Array<string | null>> = []
            for (let i = 0; i < keys.length; i += slotsPerRow) {
              const chunk: Array<string | null> = [...keys.slice(i, i + slotsPerRow)]
              while (chunk.length < slotsPerRow) chunk.push(null)
              rows.push(chunk)
            }

            return rows.map((row, rowIndex) => (
              <div
                key={`${label}-${rowIndex}`}
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(120px, 140px) repeat(3, minmax(0, 1fr))",
                  gap: "0.45rem 0.9rem",
                  alignItems: "center",
                  width: "100%",
                  maxWidth: "860px",
                  margin: "0 auto",
                }}
              >
                <div style={{ fontStyle: "italic", color: "#0f172a", fontWeight: 500, whiteSpace: "nowrap" }}>
                  {rowIndex === 0 ? `${label}:` : ""}
                </div>
                {row.map((key, idx) => {
                  if (!key) return <div key={`${label}-${rowIndex}-empty-${idx}`} />
                  const color = getTeamColor(key, idx)
                  return (
                    <div key={key} style={{ display: "flex", alignItems: "center", gap: "0.45rem", minWidth: 0 }}>
                      <div style={{ width: "18px", height: "3px", backgroundColor: color, flexShrink: 0 }} />
                      <span style={{ color, whiteSpace: "nowrap", lineHeight: 1.3 }} title={getDisplayName(key)}>
                        {getDisplayName(key)}
                      </span>
                    </div>
                  )
                })}
              </div>
            ))
          }

          if (isUniverseGame) {
            const byUniverseGroup: Record<string, string[]> = {}
            renderedTeamKeys.forEach((key) => {
              const groupLabel = key.includes("Control Teams")
                ? "Control Teams"
                : key.includes("Coercive Teams")
                  ? "Coercive Teams"
                  : key.includes("Mimetic Teams")
                    ? "Mimetic Teams"
                    : key.includes("Public Goods Teams")
                      ? "Public Goods Teams"
                      : key.includes("Reward Pooling Teams")
                        ? "Reward Pooling Teams"
                        : key.includes("Affected Teams")
                          ? "Affected Teams"
                          : "Other"
              if (!byUniverseGroup[groupLabel]) byUniverseGroup[groupLabel] = []
              byUniverseGroup[groupLabel].push(key)
            })

            const order = ["Control Teams", "Coercive Teams", "Mimetic Teams", "Public Goods Teams", "Reward Pooling Teams", "Affected Teams", "Other"]
            const groups = order.filter((label) => byUniverseGroup[label]?.length)
            const hasRepeatedGroupLabels = groups.every((label) => {
              const keys = byUniverseGroup[label] || []
              return keys.length === 1 && getDisplayName(keys[0]) === label
            })

            return (
              <div style={{ display: "flex", justifyContent: "center", width: "100%" }}>
                {hasRepeatedGroupLabels ? (
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0.6rem 1.5rem", width: "100%", maxWidth: "860px", margin: "0 auto" }}>
                    {groups.map((label, idx) => {
                      const key = byUniverseGroup[label][0]
                      const color = getTeamColor(key, idx)
                      return (
                        <div key={`simple-${label}`} style={{ display: "flex", alignItems: "center", gap: "0.45rem", minWidth: 0 }}>
                          <div style={{ width: "18px", height: "3px", backgroundColor: color, flexShrink: 0 }} />
                          <span style={{ color, whiteSpace: "nowrap", lineHeight: 1.3 }} title={getDisplayName(key)}>
                            {getDisplayName(key)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", width: "100%", maxWidth: "860px", margin: "0 auto" }}>
                    {groups.flatMap((label) => renderGroupRow(label, byUniverseGroup[label]))}
                  </div>
                )}
              </div>
            )
          }

          if (isPromiseCheckScenario) {
            const ecoKeys = renderedTeamKeys.filter((key) => key.toLowerCase().includes("eco teams"))
            const sustKeys = renderedTeamKeys.filter((key) => key.toLowerCase().includes("sust"))
            const balancedKeys = renderedTeamKeys.filter((key) => key.toLowerCase().includes("balanced"))
            const isTeamStrategiesLegend =
              renderedTeamKeys.length === 3 &&
              ecoKeys.length === 1 &&
              sustKeys.length === 1 &&
              balancedKeys.length === 1
            const isAltogetherScenario =
              renderedTeamKeys.length >= 7 &&
              ecoKeys.length >= 1 &&
              sustKeys.length >= 1 &&
              balancedKeys.length >= 1
            const isTwoTierStrategyLegend =
              renderedTeamKeys.length === 4 &&
              sustKeys.length === 2 &&
              balancedKeys.length === 2

            if (isAltogetherScenario) {
              const renderSimpleRow = (keys: string[]) => (
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0.5rem 1.4rem", width: "100%" }}>
                  {keys.map((key, idx) => {
                    const color = getTeamColor(key, idx)
                    return (
                      <div key={`alt-${key}`} style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
                        <div style={{ width: "20px", height: "3px", backgroundColor: color, flexShrink: 0 }} />
                        <span style={{ color, whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.35 }} title={getDisplayName(key)}>
                          {getDisplayName(key)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )

              return (
                <div style={{ display: "flex", justifyContent: "center", width: "100%" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.55rem", width: "100%", maxWidth: "860px", margin: "0 auto" }}>
                    {renderSimpleRow(ecoKeys)}
                    {renderSimpleRow(sustKeys)}
                    {renderSimpleRow(balancedKeys)}
                  </div>
                </div>
              )
            }

            if (isTwoTierStrategyLegend) {
              const renderSimpleRow = (keys: string[]) => (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(240px, 1fr))",
                    columnGap: "1.5rem",
                    rowGap: "0.5rem",
                    justifyContent: "center",
                    width: "100%",
                    maxWidth: "860px",
                  }}
                >
                  {keys.map((key, idx) => {
                    const color = getTeamColor(key, idx)
                    return (
                      <div key={`tier-${key}`} style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
                        <div style={{ width: "20px", height: "3px", backgroundColor: color, flexShrink: 0 }} />
                        <span style={{ color, whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.35 }} title={getDisplayName(key)}>
                          {getDisplayName(key)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )

              return (
                <div style={{ display: "flex", justifyContent: "center", width: "100%" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.55rem", width: "100%", maxWidth: "860px", margin: "0 auto" }}>
                    {renderSimpleRow(sustKeys)}
                    {renderSimpleRow(balancedKeys)}
                  </div>
                </div>
              )
            }
            return (
              <div style={{ display: "flex", justifyContent: "center", width: "100%" }}>
                <div
                  style={{
                    display: "flex",
                    flexWrap: isTeamStrategiesLegend ? "nowrap" : "wrap",
                    justifyContent: "center",
                    gap: "0.5rem 1.5rem",
                    width: "100%",
                    maxWidth: "860px",
                    margin: "0 auto",
                  }}
                >
                  {renderedTeamKeys.map((key, idx) => {
                    const color = getTeamColor(key!, idx)
                    return (
                      <div key={key} style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
                        <div style={{ width: "20px", height: "3px", backgroundColor: color, flexShrink: 0 }} />
                        <span style={{ color, whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.35 }} title={getDisplayName(key!)}>
                          {getDisplayName(key!)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          }

          const grouped: Record<string, string[]> = {}
          renderedTeamKeys.forEach((key) => {
            const group = getGroupName(key)
            if (!group) return
            if (!grouped[group]) grouped[group] = []
            grouped[group].push(key)
          })

          const groupOrder = ["Control", "Coercive", "Mimetic", "Public Goods", "Reward Pooling", "Affected", "Opt-in", "Non Opt-in", "Penalized", "Non-Penalized", "Threatened", "Incentivized", "Other"]
          const groupsToRender = groupOrder.filter((group) => grouped[group]?.length)

          return (
            <div style={{ display: "flex", justifyContent: "center", width: "100%" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", width: "100%", maxWidth: "860px", margin: "0 auto" }}>
                {groupsToRender.flatMap((group) => renderGroupRow(group, grouped[group]))}
              </div>
            </div>
          )
        })()}
      </div>
      {Array.isArray(teamGroups?.roleNameGroups) && teamGroups.roleNameGroups.length > 0 ? (
        <div
          style={{
            marginTop: "0.5rem",
            fontSize: "0.8rem",
            color: "#475569",
            padding: "0.65rem 0.75rem",
            backgroundColor: "#f8fafc",
            borderRadius: "0.375rem",
            border: "1px solid #e2e8f0",
            lineHeight: 1.6,
          }}
        >
          {teamGroups.roleNameGroups.map((group) => (
            <div key={group.label}>
              <strong>{group.label}:</strong>{" "}
              {group.teams.length > 0 ? (
                group.teams.map((team, index) => (
                  <React.Fragment key={`${group.label}-${team.name}-${index}`}>
                    <span style={{ color: strategyTextColor(team.strategy), fontWeight: 600 }}>
                      {team.name}
                    </span>
                    {index < group.teams.length - 1 ? ", " : ""}
                  </React.Fragment>
                ))
              ) : (
                <span>—</span>
              )}
            </div>
          ))}
        </div>
      ) : isUniverseGame && teamGroups?.controlNames && teamGroups?.affectedNames ? (
        <div
          style={{
            marginTop: "0.5rem",
            fontSize: "0.8rem",
            color: "#475569",
            padding: "0.65rem 0.75rem",
            backgroundColor: "#f8fafc",
            borderRadius: "0.375rem",
            border: "1px solid #e2e8f0",
            lineHeight: 1.6,
          }}
        >
          <div>
            <strong>Control Teams:</strong> {teamGroups.controlNames.join(", ")}
          </div>
          <div>
            <strong>{teamGroups.affectedLabel || "Scenario Teams"}:</strong> {teamGroups.affectedNames.join(", ")}
          </div>
        </div>
      ) : null}
    </div>
  )
}

