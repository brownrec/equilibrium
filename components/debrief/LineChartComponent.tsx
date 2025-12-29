"use client"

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
  
  // Team color mapping
  const getTeamColor = (key: string): string => {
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
            const getGroupName = (key: string): string => {
              if (key.includes('(Control)')) return 'Control'
              if (key.includes('(Coercive)')) return 'Coercive'
              if (key.includes('(Mimetic)')) return 'Mimetic'
              if (key.includes('(Public Goods)')) return 'Public Goods'
              if (key.includes('(Reward Pooling)')) return 'Reward Pooling'
              if (key.includes('(Affected)')) return 'Affected'
              return 'Other'
            }
            
            // Format team name as "Team 1 (a111)" or "Team 1" if no name
            const getDisplayName = (key: string): string => {
              // Remove group label first (e.g., "(Control)", "(Mimetic)", "(Affected)")
              // The key format is like "1.a111 (Control)" or "Team 1 (Control)"
              let withoutGroup = key.replace(/\s*\([^)]*\)$/, '').trim()
              
              // Debug: log the key to see what we're working with
              // console.log('Original key:', key, 'Without group:', withoutGroup)
              
              // Check if format is "1.a111" (number dot name)
              // This matches patterns like "1.a111" where 1 is the number and a111 is the name
              const numberNameMatch = withoutGroup.match(/^(\d+)\.(.+)$/)
              if (numberNameMatch) {
                const teamNum = numberNameMatch[1]
                const teamName = numberNameMatch[2].trim()
                // Only add name in brackets if it exists and is not empty
                if (teamName && teamName.length > 0) {
                  return `Team ${teamNum} (${teamName})`
                } else {
                  return `Team ${teamNum}`
                }
              }
              
              // Check if format is "Team 1" (already formatted)
              const teamNumberMatch = withoutGroup.match(/^Team\s+(\d+)$/i)
              if (teamNumberMatch) {
                return withoutGroup
              }
              
              // Try to extract just the number if it starts with a digit
              const justNumberMatch = withoutGroup.match(/^(\d+)/)
              if (justNumberMatch) {
                return `Team ${justNumberMatch[1]}`
              }
              
              // Fallback - return as is
              return withoutGroup
            }
            
            // Group teams by category
            const groupedByCategory: { [category: string]: string[] } = {}
            sortedTeamKeys.forEach(key => {
              const category = getGroupName(key)
              if (!groupedByCategory[category]) {
                groupedByCategory[category] = []
              }
              groupedByCategory[category].push(key)
            })
            
            // Define order for categories
            const categoryOrder = ['Control', 'Coercive', 'Mimetic', 'Public Goods', 'Reward Pooling', 'Affected', 'Other']
            const orderedCategories = categoryOrder.filter(cat => groupedByCategory[cat] && groupedByCategory[cat].length > 0)
            
            return (
              <>
                <Legend 
                  content={({ payload }) => {
                    if (!payload) return null
                    // Create a map of dataKey/value to entry for quick lookup
                    const payloadMap = new Map<string, any>()
                    payload.forEach((p: any) => {
                      // Recharts can use either dataKey or value for the name
                      const key = p.dataKey || p.value || ''
                      if (key) payloadMap.set(key, p)
                    })
                    
                    return (
                      <div style={{ paddingTop: "20px", fontSize: '0.875rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center', width: '100%' }}>
                        {orderedCategories.map((category, catIdx) => {
                          const teamsInCategory = groupedByCategory[category]
                          // Get entries for teams in this category, using the actual keys from teamsInCategory
                          const categoryEntries = teamsInCategory.map((key: string) => {
                            // Try to find in payload by dataKey or value
                            const payloadEntry = payloadMap.get(key) || payload.find((p: any) => p.dataKey === key || p.value === key)
                            return payloadEntry || { dataKey: key, value: key, color: getTeamColor(key) }
                          }).filter((e: any) => e !== null)
                          
                          if (categoryEntries.length === 0) return null
                          
                          // Sort teams in category by team number - use the actual key from teamsInCategory
                          const sortedCategoryEntries = [...categoryEntries].sort((a: any, b: any) => {
                            const keyA = a.dataKey || a.value || ''
                            const keyB = b.dataKey || b.value || ''
                            const numA = getTeamNumber(keyA)
                            const numB = getTeamNumber(keyB)
                            return numA - numB
                          })
                          
                          return (
                            <div key={category} style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', justifyContent: 'center' }}>
                              {/* Group name on the left */}
                              <div style={{ 
                                minWidth: '100px', 
                                textAlign: 'left',
                                fontStyle: 'italic',
                                color: '#000000',
                                fontWeight: '500'
                              }}>
                                {category}
                              </div>
                              {/* Team lines and names - split into two columns if more than 2 teams */}
                              <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start' }}>
                                {sortedCategoryEntries.length > 2 ? (
                                  // Two columns layout
                                  <>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-start' }}>
                                      {sortedCategoryEntries.filter((_: any, idx: number) => idx % 2 === 0).map((entry: any, idx: number) => {
                                        // Get the actual key - try dataKey first, then value, then fallback to teamsInCategory
                                        const teamKey = entry.dataKey || entry.value || teamsInCategory.find((k: string) => {
                                          const entryKey = entry.dataKey || entry.value || ''
                                          return k === entryKey || k.includes(entryKey) || entryKey.includes(k)
                                        }) || ''
                                        const displayText = getDisplayName(teamKey)
                                        const teamColor = entry.color || getTeamColor(teamKey)
                                        return (
                                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <div style={{ width: '20px', height: '3px', backgroundColor: teamColor }} />
                                            <span style={{ color: teamColor }}>{displayText}</span>
                                          </div>
                                        )
                                      })}
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-start' }}>
                                      {sortedCategoryEntries.filter((_: any, idx: number) => idx % 2 === 1).map((entry: any, idx: number) => {
                                        // Get the actual key - try dataKey first, then value, then fallback to teamsInCategory
                                        const teamKey = entry.dataKey || entry.value || teamsInCategory.find((k: string) => {
                                          const entryKey = entry.dataKey || entry.value || ''
                                          return k === entryKey || k.includes(entryKey) || entryKey.includes(k)
                                        }) || ''
                                        const displayText = getDisplayName(teamKey)
                                        const teamColor = entry.color || getTeamColor(teamKey)
                                        return (
                                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <div style={{ width: '20px', height: '3px', backgroundColor: teamColor }} />
                                            <span style={{ color: teamColor }}>{displayText}</span>
                                          </div>
                                        )
                                      })}
                                    </div>
                                  </>
                                ) : (
                                  // Single row layout for 2 or fewer teams
                                  <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                                    {sortedCategoryEntries.map((entry: any, idx: number) => {
                                      // Get the actual key - try dataKey first, then value, then fallback to teamsInCategory
                                      const teamKey = entry.dataKey || entry.value || teamsInCategory.find((k: string) => {
                                        const entryKey = entry.dataKey || entry.value || ''
                                        return k === entryKey || k.includes(entryKey) || entryKey.includes(k)
                                      }) || ''
                                      const displayText = getDisplayName(teamKey)
                                      const teamColor = entry.color || getTeamColor(teamKey)
                                      return (
                                        <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                          <div style={{ width: '20px', height: '3px', backgroundColor: teamColor }} />
                                          <span style={{ color: teamColor }}>{displayText}</span>
                                        </div>
                                      )
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  }}
                  verticalAlign="bottom"
                />
                {sortedTeamKeys.map((key, index) => {
                  // Use specific team colors based on team number
                  const color = getTeamColor(key)
                  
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

