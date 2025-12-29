"use client"

import React from "react"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts"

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

  // Get all team keys (excluding 'round') and sort by team number
  const teamKeys = data.length > 0 
    ? Object.keys(data[0]).filter(k => k !== "round")
    : []
  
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
          />
          <Tooltip 
            contentStyle={{ backgroundColor: "white", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: '0.875rem' }}
          />
          {/* Custom Legend - Group teams by category with group names on left */}
          {(() => {
            // Determine group name from key (Control, Coercive, Mimetic, Public Goods, Reward Pooling)
            // For Promise Check scenario, don't use "Other" group
            const getGroupName = (key: string): string => {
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
                    payload.forEach((p: any) => {
                      const key = p.dataKey || p.value || ''
                      if (key && key !== 'round') {
                        const category = getGroupName(key)
                        // Skip empty categories (for Promise Check scenario)
                        if (category && category !== 'Other') {
                          if (!groupedByCategory[category]) {
                            groupedByCategory[category] = []
                          }
                          groupedByCategory[category].push(key)
                        }
                      }
                    })
                    
                    // For Promise Check scenario, flatten all teams into a single list (no category grouping)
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
                    
                    if (isPromiseCheckScenario) {
                      // For Promise Check, calculate widths from all teams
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
                    
                    if (isPromiseCheckScenario) {
                      // For Promise Check: just teams, no categories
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
                          gridTemplateColumns: isPromiseCheckScenario 
                            ? `${maxTeamColumn1Width}px ${maxTeamColumn2Width}px` 
                            : `${maxGroupNameWidth}px ${maxTeamColumn1Width}px ${maxTeamColumn2Width}px`,
                          gap: isPromiseCheckScenario ? '2rem' : '1.5rem 2rem',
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
                                {!isPromiseCheckScenario && (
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
                                ) : !isPromiseCheckScenario ? <div /> : null}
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
                        {isPromiseCheckScenario ? (
                          // For Promise Check: render all teams in a flat list without category grouping
                          (() => {
                            const column1Keys = allTeamKeys.filter((_: string, idx: number) => idx % 2 === 0)
                            const column2Keys = allTeamKeys.filter((_: string, idx: number) => idx % 2 === 1)
                            
                            return (
                              <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start', justifyContent: 'center', width: '100%' }}>
                                {allTeamKeys.length > 2 ? (
                                  // Two columns layout
                                  <>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-start', width: `${maxTeamColumn1Width}px`, flexShrink: 0 }}>
                                      {column1Keys.map((teamKey: string, idx: number) => {
                                        const displayText = getDisplayName(teamKey)
                                        const originalIndex = allTeamKeys.indexOf(teamKey)
                                        const teamColor = payloadColorMap.get(teamKey) || getTeamColor(teamKey, originalIndex)
                                        return (
                                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                                            <div style={{ width: '20px', height: '3px', backgroundColor: teamColor, flexShrink: 0 }} />
                                            <span style={{ color: teamColor, whiteSpace: 'nowrap' }}>{displayText}</span>
                                          </div>
                                        )
                                      })}
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-start', width: `${maxTeamColumn2Width}px`, flexShrink: 0 }}>
                                      {column2Keys.map((teamKey: string, idx: number) => {
                                        const displayText = getDisplayName(teamKey)
                                        const originalIndex = allTeamKeys.indexOf(teamKey)
                                        const teamColor = payloadColorMap.get(teamKey) || getTeamColor(teamKey, originalIndex)
                                        return (
                                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                                            <div style={{ width: '20px', height: '3px', backgroundColor: teamColor, flexShrink: 0 }} />
                                            <span style={{ color: teamColor, whiteSpace: 'nowrap' }}>{displayText}</span>
                                          </div>
                                        )
                                      })}
                                    </div>
                                  </>
                                ) : (
                                  // Single row layout for 2 or fewer teams
                                  <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                                    {allTeamKeys.map((teamKey: string, idx: number) => {
                                      const displayText = getDisplayName(teamKey)
                                      const teamColor = payloadColorMap.get(teamKey) || getTeamColor(teamKey, idx)
                                      return (
                                        <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                          <div style={{ width: '20px', height: '3px', backgroundColor: teamColor, flexShrink: 0 }} />
                                          <span style={{ color: teamColor, whiteSpace: 'nowrap' }}>{displayText}</span>
                                        </div>
                                      )
                                    })}
                                  </div>
                                )}
                              </div>
                            )
                          })()
                        ) : (
                          // For other scenarios: render with category grouping
                          orderedCategories.map((category, catIdx) => {
                            const teamsInCategory = groupedByCategory[category]
                            if (!teamsInCategory || teamsInCategory.length === 0) return null
                            
                            // Sort teams in category by team number - use the actual keys directly
                            const sortedTeamKeys = [...teamsInCategory].sort((a: string, b: string) => {
                              const numA = getTeamNumber(a)
                              const numB = getTeamNumber(b)
                              return numA - numB
                            })
                            
                            const column1Keys = sortedTeamKeys.filter((_: string, idx: number) => idx % 2 === 0)
                            const column2Keys = sortedTeamKeys.filter((_: string, idx: number) => idx % 2 === 1)
                            
                            return (
                              <div key={category} style={{ display: 'flex', alignItems: 'flex-start', gap: '1.5rem', justifyContent: 'flex-start', width: '100%' }}>
                                {/* Group name on the left - align with first team entry */}
                                <div style={{ 
                                  width: `${maxGroupNameWidth}px`, 
                                  textAlign: 'left',
                                  fontStyle: 'italic',
                                  color: '#000000',
                                  fontWeight: '500',
                                  flexShrink: 0,
                                  display: 'flex',
                                  alignItems: 'center',
                                  minHeight: '1.5rem' // Match the height of team entry rows (line + text)
                                }}>
                                  {category}
                                </div>
                                {/* Team lines and names - split into two columns if more than 2 teams */}
                                <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start', margin: 0, padding: 0 }}>
                                  {sortedTeamKeys.length > 2 ? (
                                    // Two columns layout with fixed widths for alignment
                                    <>
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-start', width: `${maxTeamColumn1Width}px`, flexShrink: 0, margin: 0, padding: 0 }}>
                                        {column1Keys.map((teamKey: string, idx: number) => {
                                          const displayText = getDisplayName(teamKey)
                                          const originalIndex = sortedTeamKeys.indexOf(teamKey)
                                          const teamColor = payloadColorMap.get(teamKey) || getTeamColor(teamKey, originalIndex)
                                          return (
                                            <div key={idx} style={{ display: 'flex', alignItems: 'center', width: '100%', minHeight: '1.5rem', margin: 0, padding: 0, boxSizing: 'border-box', paddingLeft: 0 }}>
                                              <div style={{ width: '20px', height: '3px', backgroundColor: teamColor, flexShrink: 0, margin: 0, padding: 0, marginRight: '0.5rem', display: 'inline-block' }} />
                                              <span style={{ color: teamColor, whiteSpace: 'nowrap', margin: 0, padding: 0 }}>{displayText}</span>
                                            </div>
                                          )
                                        })}
                                      </div>
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-start', width: `${maxTeamColumn2Width}px`, flexShrink: 0, margin: 0, padding: 0 }}>
                                        {column2Keys.map((teamKey: string, idx: number) => {
                                          const displayText = getDisplayName(teamKey)
                                          const originalIndex = sortedTeamKeys.indexOf(teamKey)
                                          const teamColor = payloadColorMap.get(teamKey) || getTeamColor(teamKey, originalIndex)
                                          return (
                                            <div key={idx} style={{ display: 'flex', alignItems: 'center', width: '100%', minHeight: '1.5rem', margin: 0, padding: 0, boxSizing: 'border-box', paddingLeft: 0 }}>
                                              <div style={{ width: '20px', height: '3px', backgroundColor: teamColor, flexShrink: 0, margin: 0, padding: 0, marginRight: '0.5rem', display: 'inline-block' }} />
                                              <span style={{ color: teamColor, whiteSpace: 'nowrap', margin: 0, padding: 0 }}>{displayText}</span>
                                            </div>
                                          )
                                        })}
                                      </div>
                                    </>
                                  ) : (
                                    // Single row layout for 2 or fewer teams - use fixed width for alignment
                                    <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', width: `${maxTeamColumn1Width + maxTeamColumn2Width + 32}px`, flexShrink: 0 }}>
                                      {sortedTeamKeys.map((teamKey: string, idx: number) => {
                                        const displayText = getDisplayName(teamKey)
                                        const teamColor = payloadColorMap.get(teamKey) || getTeamColor(teamKey, idx)
                                        return (
                                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <div style={{ width: '20px', height: '3px', backgroundColor: teamColor, flexShrink: 0 }} />
                                            <span style={{ color: teamColor, whiteSpace: 'nowrap' }}>{displayText}</span>
                                          </div>
                                        )
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )
                          })
                        )}
                      </div>
                    )
                  }}
                  verticalAlign="bottom"
                />
                {sortedTeamKeys.map((key, index) => {
                  // Use specific team colors - for Promise Check, use index-based colors
                  const color = getTeamColor(key, index)
                  
                  return (
                    <Line
                      key={key}
                      type="monotone"
                      dataKey={key}
                      stroke={color}
                      strokeWidth={3}
                      name={key}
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

