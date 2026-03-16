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
        return "#8e9aaf" // light grey
      }
      if (key.includes("Coercive Teams") || key === "Coercive Teams") {
        return "#a7c957" // light green
      }
      if (key.includes("Mimetic Teams") || key === "Mimetic Teams") {
        return "#fb8b24" // orange
      }
      if (key.includes("Public Goods Teams") || key === "Public Goods Teams") {
        return "#f0a6ca" // pink
      }
      if (key.includes("Reward Pooling Teams") || key === "Reward Pooling Teams") {
        return "#5fa8d3" // blue
      }
      // Legacy support for "Affected Teams"
      if (key.includes("Affected Teams") || key === "Affected Teams") {
        return "#a7c957" // light green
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
      2: "#8e9aaf",
      3: "#4f772d", // updated
      4: "#a7c957", // updated
      5: "#9a031e",
      6: "#fb8b24",
      7: "#7209b7",
      8: "#f0a6ca",
      9: "#003f88",
      10: "#5fa8d3"
    }
    return teamColors[teamNum] || colors[teamNum % colors.length]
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
          <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
          <Tooltip 
            contentStyle={{ backgroundColor: "white", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: '0.875rem' }}
          />
          {/* Custom Legend - Group teams by category with group names on left */}
          {(() => {
            // Check if this is a universe game (has group names without parentheses)
            const isUniverseGame = teamKeys.some(k => 
              k === "Control Teams" || k === "Coercive Teams" || k === "Mimetic Teams" || 
              k === "Public Goods Teams" || k === "Reward Pooling Teams" || k === "Affected Teams"
            )
            
            // Determine group name from key (Control, Coercive, Mimetic, Public Goods, Reward Pooling)
            // For Promise Check scenario, don't use "Other" group
            // For universe games, return empty string to hide group name column
            const getGroupName = (key: string): string => {
              // For universe games, don't show group names in the first column
              if (isUniverseGame) return ''
              
              if (key.includes('(Control)')) return 'Control'
              if (key.includes('(Coercive)')) return 'Coercive'
              if (key.includes('(Mimetic)')) return 'Mimetic'
              if (key.includes('(Public Goods)')) return 'Public Goods'
              if (key.includes('(Reward Pooling)')) return 'Reward Pooling'
              if (key.includes('(Affected)')) return 'Affected'
              // For Promise Check scenario keys, return appropriate group name
              if (key.includes('Opt-in Teams') || key.includes('Opt-in Penalized') || key.includes('Opt-in Threatened') || key.includes('Opt-in Incentivized')) return 'Opt-in'
              if (key.includes('Non Opt-in') || key.includes('Opt-out')) return 'Non Opt-in'
              if (key.includes('Penalized')) return 'Penalized'
              if (key.includes('Non-Penalized')) return 'Non-Penalized'
              if (key.includes('Threatened')) return 'Threatened'
              if (key.includes('Incentivized')) return 'Incentivized'
              // Don't return "Other" for Promise Check scenario
              if (isPromiseCheckScenario) return ''
              return 'Other'
            }
            
            // Format team name as "Team 1 (a111)" or "Team 1" if no name
            const getDisplayName = (key: string): string => {
              if (!key || typeof key !== 'string') return key || ''
              
              // For universe-based games, return group names as-is (without group label column)
              if (key === "Control Teams" || key.includes("Control Teams")) {
                return "Control Teams"
              }
              if (key === "Coercive Teams" || key.includes("Coercive Teams")) {
                return "Coercive Teams"
              }
              if (key === "Mimetic Teams" || key.includes("Mimetic Teams")) {
                return "Mimetic Teams"
              }
              if (key === "Public Goods Teams" || key.includes("Public Goods Teams")) {
                return "Public Goods Teams"
              }
              if (key === "Reward Pooling Teams" || key.includes("Reward Pooling Teams")) {
                return "Reward Pooling Teams"
              }
              // Legacy support
              if (key === "Affected Teams" || key.includes("Affected Teams")) {
                return "Affected Teams"
              }
              
              // Remove group label first (e.g., "(Control)", "(Mimetic)", "(Affected)", "(Public Goods)", "(Reward Pooling)")
              // The key format should be like "1.a111 (Control)" or "Team 1 (Control)"
              // Try multiple patterns to remove the group label
              let withoutGroup = key
                .replace(/\s*\(Control\)\s*$/i, '')
                .replace(/\s*\(Mimetic\)\s*$/i, '')
                .replace(/\s*\(Coercive\)\s*$/i, '')
                .replace(/\s*\(Affected\)\s*$/i, '')
                .replace(/\s*\(Public Goods\)\s*$/i, '')
                .replace(/\s*\(Reward Pooling\)\s*$/i, '')
                .replace(/\s*\([^)]*\)\s*$/, '')
                .trim()
              
              // Check if format is "1.a111" (number dot name) - this is the expected format
              // Examples: "1.a111", "2.a1212", etc.
              const numberNameMatch = withoutGroup.match(/^(\d+)\.(.+)$/)
              if (numberNameMatch && numberNameMatch[1] && numberNameMatch[2]) {
                const teamNum = numberNameMatch[1]
                const teamName = numberNameMatch[2].trim()
                // Only add name in brackets if it exists, is not empty, and is not just "Team"
                if (teamName && teamName.length > 0 && teamName.toLowerCase() !== 'team' && teamName !== '') {
                  return `Team ${teamNum} (${teamName})`
                } else {
                  return `Team ${teamNum}`
                }
              }
              
              // Check if format is "Team 1" (already formatted, no name available)
              const teamNumberMatch = withoutGroup.match(/^Team\s+(\d+)$/i)
              if (teamNumberMatch && teamNumberMatch[1]) {
                return withoutGroup
              }
              
              // Try to extract just the number if it starts with a digit (fallback)
              const justNumberMatch = withoutGroup.match(/^(\d+)/)
              if (justNumberMatch && justNumberMatch[1]) {
                return `Team ${justNumberMatch[1]}`
              }
              
              // Fallback - return as is
              return withoutGroup || key
            }
            
            return (
              <>
          <Legend 
                  content={({ payload }) => {
                    if (!payload) return null
                    // Create a map of dataKey/value to color for quick lookup
                    const payloadColorMap = new Map<string, string>()
                    payload.forEach((p: any) => {
                      const key = p.dataKey || p.value || ''
                      if (key && p.color) payloadColorMap.set(key, p.color)
                    })
                    
                    // Build groupedByCategory from the actual payload keys
                    const groupedByCategory: { [category: string]: string[] } = {}
                    // For universe games, collect all team keys directly
                    const universeGameKeys: string[] = []
                    
                    payload.forEach((p: any) => {
                      const key = p.dataKey || p.value || ''
                      if (key && key !== 'round') {
                        // For universe games, collect keys directly
                        if (isUniverseGame) {
                          universeGameKeys.push(key)
                        } else {
                          const category = getGroupName(key)
                          // Skip empty categories (for Promise Check scenario)
                          if (category && category !== 'Other') {
                            if (!groupedByCategory[category]) {
                              groupedByCategory[category] = []
                            }
                            groupedByCategory[category].push(key)
                          }
                        }
                      }
                    })
                    
                    // For Promise Check scenario, flatten all teams into a single list (no category grouping)
                    // For universe games, use the collected keys directly
                    // For other scenarios, group by category
                    let allTeamKeys: string[] = []
                    let orderedCategories: string[] = []
                    
                    if (isPromiseCheckScenario) {
                      // Flatten all teams into a single list, sorted by team number
                      allTeamKeys = Object.values(groupedByCategory).flat()
                      allTeamKeys.sort((a: string, b: string) => {
                        const numA = getTeamNumber(a)
                        const numB = getTeamNumber(b)
                        return numA - numB
                      })
                    } else if (isUniverseGame) {
                      // For universe games, use the keys directly (they're already group names like "Control Teams", "Coercive Teams")
                      allTeamKeys = universeGameKeys
                    } else {
                      // Define order for categories
                      const categoryOrder = ['Control', 'Coercive', 'Mimetic', 'Public Goods', 'Reward Pooling', 'Affected']
                      orderedCategories = categoryOrder.filter(cat => groupedByCategory[cat] && groupedByCategory[cat].length > 0)
                    }
                    
                    // First pass: Calculate maximum widths across ALL categories for vertical alignment
                    const getTextWidth = (text: string) => text.length * 8
                    let maxGroupNameWidth = 0
                    let maxTeamColumn1Width = 0
                    let maxTeamColumn2Width = 0
                    
                    if (isPromiseCheckScenario || isUniverseGame) {
                      // For Promise Check and universe games, calculate widths from all teams
                      const column1Keys = allTeamKeys.filter((_: string, idx: number) => idx % 2 === 0)
                      const column2Keys = allTeamKeys.filter((_: string, idx: number) => idx % 2 === 1)
                      
                      const column1Texts = column1Keys.map(key => getDisplayName(key))
                      const column2Texts = column2Keys.map(key => getDisplayName(key))
                      
                      const width1 = column1Texts.length > 0 ? Math.max(...column1Texts.map(getTextWidth)) : 0
                      const width2 = column2Texts.length > 0 ? Math.max(...column2Texts.map(getTextWidth)) : 0
                      
                      maxTeamColumn1Width = Math.max(width1, 120)
                      maxTeamColumn2Width = Math.max(width2, 120)
                    } else {
                      // For other scenarios, calculate widths per category
                      orderedCategories.forEach((category) => {
                        const teamsInCategory = groupedByCategory[category]
                        if (!teamsInCategory || teamsInCategory.length === 0) return
                        
                        // Calculate group name width
                        const groupNameWidth = getTextWidth(category)
                        maxGroupNameWidth = Math.max(maxGroupNameWidth, groupNameWidth)
                        
                        // Calculate team column widths
                        const sortedTeamKeys = [...teamsInCategory].sort((a: string, b: string) => {
                          const numA = getTeamNumber(a)
                          const numB = getTeamNumber(b)
                          return numA - numB
                        })
                        
                        const column1Keys = sortedTeamKeys.filter((_: string, idx: number) => idx % 2 === 0)
                        const column2Keys = sortedTeamKeys.filter((_: string, idx: number) => idx % 2 === 1)
                        
                        const column1Texts = column1Keys.map(key => getDisplayName(key))
                        const column2Texts = column2Keys.map(key => getDisplayName(key))
                        
                        const width1 = column1Texts.length > 0 ? Math.max(...column1Texts.map(getTextWidth)) : 0
                        const width2 = column2Texts.length > 0 ? Math.max(...column2Texts.map(getTextWidth)) : 0
                        
                        maxTeamColumn1Width = Math.max(maxTeamColumn1Width, width1)
                        maxTeamColumn2Width = Math.max(maxTeamColumn2Width, width2)
                      })
                      
                      // Apply minimum widths
                      maxGroupNameWidth = Math.max(maxGroupNameWidth, 100) // Minimum 100px for group names
                      maxTeamColumn1Width = Math.max(maxTeamColumn1Width, 120) // Minimum 120px for team columns
                      maxTeamColumn2Width = Math.max(maxTeamColumn2Width, 120)
                      
                      // Use the same width for both columns to ensure perfect vertical alignment
                      const maxTeamColumnWidth = Math.max(maxTeamColumn1Width, maxTeamColumn2Width)
                      maxTeamColumn1Width = maxTeamColumnWidth
                      maxTeamColumn2Width = maxTeamColumnWidth
                    }
                    
                    // Build a flat list of all rows for grid layout
                    const allRows: Array<{ category?: string; team1?: string; team2?: string }> = []
                    
                    if (isPromiseCheckScenario || isUniverseGame) {
                      // For Promise Check and universe games: just teams, no categories
                      const column1Keys = allTeamKeys.filter((_: string, idx: number) => idx % 2 === 0)
                      const column2Keys = allTeamKeys.filter((_: string, idx: number) => idx % 2 === 1)
                      const maxRows = Math.max(column1Keys.length, column2Keys.length)
                      for (let i = 0; i < maxRows; i++) {
                        allRows.push({
                          team1: column1Keys[i],
                          team2: column2Keys[i]
                        })
                      }
                    } else {
                      // For other scenarios: group by category
                      orderedCategories.forEach((category) => {
                        const teamsInCategory = groupedByCategory[category]
                        if (!teamsInCategory || teamsInCategory.length === 0) return
                        
                        const sortedTeamKeys = [...teamsInCategory].sort((a: string, b: string) => {
                          const numA = getTeamNumber(a)
                          const numB = getTeamNumber(b)
                          return numA - numB
                        })
                        
                        const column1Keys = sortedTeamKeys.filter((_: string, idx: number) => idx % 2 === 0)
                        const column2Keys = sortedTeamKeys.filter((_: string, idx: number) => idx % 2 === 1)
                        const maxRows = Math.max(column1Keys.length, column2Keys.length)
                        
                        for (let i = 0; i < maxRows; i++) {
                          allRows.push({
                            category: i === 0 ? category : undefined, // Only show category name on first row
                            team1: column1Keys[i],
                            team2: column2Keys[i]
                          })
                        }
                      })
                    }
                    
                    return (
                      <div style={{ paddingTop: "20px", fontSize: '0.875rem', width: '100%' }}>
                        <div style={{ 
                          display: 'grid', 
                          gridTemplateColumns: (isPromiseCheckScenario || isUniverseGame)
                            ? `${maxTeamColumn1Width}px ${maxTeamColumn2Width}px` 
                            : `${maxGroupNameWidth}px ${maxTeamColumn1Width}px ${maxTeamColumn2Width}px`,
                          gap: (isPromiseCheckScenario || isUniverseGame) ? '2rem' : '1.5rem 2rem',
                          alignItems: 'start',
                          justifyItems: 'start',
                          width: 'fit-content',
                          margin: '0 auto'
                        }}>
                          {allRows.map((row, rowIdx) => {
                            const team1Color = row.team1 ? (payloadColorMap.get(row.team1) || getTeamColor(row.team1, 0)) : null
                            const team2Color = row.team2 ? (payloadColorMap.get(row.team2) || getTeamColor(row.team2, 0)) : null
                            const team1Display = row.team1 ? getDisplayName(row.team1) : ''
                            const team2Display = row.team2 ? getDisplayName(row.team2) : ''
                            
                            return (
                              <React.Fragment key={rowIdx}>
                                {!(isPromiseCheckScenario || isUniverseGame) && (
                                  <div style={{ 
                                    fontStyle: 'italic',
                                    color: '#000000',
                                    fontWeight: '500',
                                    display: 'flex',
                                    alignItems: 'center',
                                    minHeight: '1.5rem'
                                  }}>
                                    {row.category || ''}
                                  </div>
                                )}
                                {row.team1 ? (
                                  <div style={{ 
                                    display: 'flex', 
                                    alignItems: 'center', 
                                    minHeight: '1.5rem'
                                  }}>
                                    <div style={{ width: '20px', height: '3px', backgroundColor: team1Color!, flexShrink: 0, marginRight: '0.5rem' }} />
                                    <span style={{ color: team1Color!, whiteSpace: 'nowrap' }}>{team1Display}</span>
                                  </div>
                                ) : !(isPromiseCheckScenario || isUniverseGame) ? <div /> : null}
                                {row.team2 ? (
                                  <div style={{ 
                                    display: 'flex', 
                                    alignItems: 'center', 
                                    minHeight: '1.5rem'
                                  }}>
                                    <div style={{ width: '20px', height: '3px', backgroundColor: team2Color!, flexShrink: 0, marginRight: '0.5rem' }} />
                                    <span style={{ color: team2Color!, whiteSpace: 'nowrap' }}>{team2Display}</span>
                                  </div>
                                ) : !isPromiseCheckScenario ? <div /> : null}
                              </React.Fragment>
                            )
                          })}
                        </div>
                      </div>
                    )
                  }}
                  verticalAlign="bottom"
                />
                {sortedTeamKeys.map((key, index) => {
                  // Use specific team colors - for Promise Check, use index-based colors
                  const color = getTeamColor(key, index)
                  
                  // Debug: Check if this key has data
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
              </>
            )
          })()}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

