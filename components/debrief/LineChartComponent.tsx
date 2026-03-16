"use client"

import React from "react"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from "recharts"

interface LineChartData {
  round: number
  [key: string]: number | string
}

interface LineChartComponentProps {
  data: LineChartData[]
  metric: "eco" | "env" | "soc"
  title: string
  colors?: string[]
  maxRounds?: number
  teamGroups?: { control?: string[]; affected?: string[]; other?: string[] }
}

export default function LineChartComponent({ 
  data, 
  metric, 
  title, 
  colors = ["#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899", "#14b8a6", "#f97316", "#84cc16", "#6366f1"],
  maxRounds,
  teamGroups
}: LineChartComponentProps) {
  const metricKey = `${metric}_points`
  const metricLabel = metric === "eco" ? "Eco Points" : metric === "env" ? "Env Points" : "Soc Points"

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
      if (k !== "round") {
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
  
  // If all values are 0, center zero in domain so lines are visible.
  const allValuesZero = minValue === 0 && maxValue === 0
  const yAxisDomain = allValuesZero
    ? [-1, 1]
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
    key.includes("Opt-out")
  )
  
  // Team color mapping
  const getTeamColor = (key: string, index?: number): string => {
    // Check if this is a universe-based game with group names
    if (key && typeof key === 'string') {
      if (key.includes("Control Teams") || key === "Control Teams") {
        return "#111827" // dark slate
      }
      if (key.includes("Coercive Teams") || key === "Coercive Teams") {
        return "#1d4ed8" // blue
      }
      if (key.includes("Mimetic Teams") || key === "Mimetic Teams") {
        return "#166534" // green
      }
      if (key.includes("Public Goods Teams") || key === "Public Goods Teams") {
        return "#b45309" // amber
      }
      if (key.includes("Reward Pooling Teams") || key === "Reward Pooling Teams") {
        return "#7c3aed" // violet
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
      .replace(/\s*\([^)]*\)\s*$/, "")
      .trim()

    const numberNameMatch = withoutGroup.match(/^(\d+)\.(.+)$/)
    if (numberNameMatch && numberNameMatch[1] && numberNameMatch[2]) {
      return `Team ${numberNameMatch[1]} (${numberNameMatch[2].trim()})`
    }
    return withoutGroup || key
  }

  const getLuminance = (hex: string): number => {
    const cleaned = hex.replace("#", "")
    if (cleaned.length !== 6) return 0.5
    const r = parseInt(cleaned.slice(0, 2), 16) / 255
    const g = parseInt(cleaned.slice(2, 4), 16) / 255
    const b = parseInt(cleaned.slice(4, 6), 16) / 255
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }

  // Draw lighter lines first so darker lines remain visible when overlapping at zero.
  const renderedTeamKeys = [...sortedTeamKeys].sort(
    (a, b) => getLuminance(getTeamColor(b)) - getLuminance(getTeamColor(a))
  )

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

  // Debug info (can be removed later)
  const debugInfo = process.env.NODE_ENV === 'development' ? (
    <div style={{ fontSize: '0.75rem', color: '#64748b', padding: '0.5rem', backgroundColor: '#f8f9fa', borderRadius: '4px', marginBottom: '1rem' }}>
      <strong>Debug:</strong> Data points: {filteredData.length}, Team keys: {teamKeys.length} ({teamKeys.join(', ')})
    </div>
  ) : null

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
      {debugInfo}
      <ResponsiveContainer width="100%" height={450}>
        <LineChart 
          data={filteredData}
          margin={{ top: 20, right: 30, left: 60, bottom: 60 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis 
            dataKey="round" 
            label={{ value: "Round", position: "insideBottom", offset: -5, style: { fontSize: '0.875rem', fill: '#64748b' } }}
            tick={{ fontSize: 12, fill: '#64748b' }}
          />
          <YAxis 
            label={{ value: metricLabel, angle: -90, position: "insideLeft", style: { fontSize: '0.875rem', fill: '#64748b', textAnchor: 'middle' } }}
            tick={{ fontSize: 12, fill: '#64748b' }}
            domain={yAxisDomain}
            allowDataOverflow={false}
          />
          <ReferenceLine y={0} stroke="#334155" strokeWidth={2} strokeDasharray="4 4" />
          <Tooltip 
            contentStyle={{ backgroundColor: "white", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: '0.875rem' }}
          />
          <Legend
            verticalAlign="bottom"
            wrapperStyle={{ paddingTop: "12px", maxWidth: "100%" }}
            content={({ payload }) => {
              if (!payload || payload.length === 0) return null
              return (
                <div style={{ width: "100%", paddingTop: "8px" }}>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "center",
                      alignItems: "center",
                      gap: "0.5rem 1rem",
                      maxWidth: "100%",
                    }}
                  >
                    {payload.map((entry: any, idx: number) => {
                      const key = (entry?.dataKey || entry?.value || "") as string
                      const color = (entry?.color as string) || getTeamColor(key, idx)
                      return (
                        <div
                          key={`${key}-${idx}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.5rem",
                            minWidth: "160px",
                            maxWidth: "48%",
                            overflow: "hidden",
                          }}
                        >
                          <div style={{ width: "20px", height: "3px", backgroundColor: color, flexShrink: 0 }} />
                          <span
                            style={{
                              color,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                            title={getDisplayName(key)}
                          >
                            {getDisplayName(key)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            }}
          />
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
                dot={{ r: 4, fill: color, stroke: "#ffffff", strokeWidth: 1 }}
                activeDot={{ r: 6, fill: color, stroke: "#ffffff", strokeWidth: 1 }}
              />
            )
          })}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

