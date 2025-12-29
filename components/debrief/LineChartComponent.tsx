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

  // Get all team keys (excluding 'round')
  const teamKeys = data.length > 0 
    ? Object.keys(data[0]).filter(k => k !== "round")
    : []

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
          <Legend 
            wrapperStyle={{ paddingTop: "20px", fontSize: '0.875rem' }}
            iconType="line"
            verticalAlign="bottom"
            height={36}
          />
          {teamKeys.map((key, index) => {
            // Determine color based on team group and label type
            let color = colors[index % colors.length]
            if (teamGroups) {
              if (teamGroups.control?.includes(key)) {
                // Control teams: blue shades (darker and lighter for better differentiation)
                const controlIndex = teamGroups.control.indexOf(key)
                const blueShades = ["#1e40af", "#3b82f6"] // Dark blue, lighter blue
                color = blueShades[controlIndex % blueShades.length]
              } else if (teamGroups.affected?.includes(key)) {
                // Affected teams: check label type to determine color
                const affectedIndex = teamGroups.affected.indexOf(key)
                if (key.includes("(Coercive)")) {
                  // Coercive: green tones
                  const greenShades = ["#065f46", "#10b981"] // Dark green, lighter green
                  color = greenShades[affectedIndex % greenShades.length]
                } else if (key.includes("(Mimetic)")) {
                  // Mimetic: orange tones
                  const orangeShades = ["#c2410c", "#f97316"] // Dark orange, lighter orange
                  color = orangeShades[affectedIndex % orangeShades.length]
                } else if (key.includes("(Public Goods)")) {
                  // Public Goods: purple tones
                  const purpleShades = ["#5b21b6", "#8b5cf6"] // Dark purple, lighter purple
                  color = purpleShades[affectedIndex % purpleShades.length]
                } else if (key.includes("(Reward Pooling)")) {
                  // Reward Pooling: blue tones
                  const blueShades = ["#1e40af", "#3b82f6"] // Dark blue, lighter blue
                  color = blueShades[affectedIndex % blueShades.length]
                } else {
                  // Default: green shades for affected (coercive)
                  const greenShades = ["#065f46", "#10b981"] // Dark green, lighter green
                  color = greenShades[affectedIndex % greenShades.length]
                }
              } else if (teamGroups.other?.includes(key)) {
                // Other teams: check label type
                const otherIndex = teamGroups.other.indexOf(key)
                if (key.includes("(Coercive)")) {
                  // Coercive: green tones
                  const greenShades = ["#065f46", "#10b981"] // Dark green, lighter green
                  color = greenShades[otherIndex % greenShades.length]
                } else if (key.includes("(Mimetic)")) {
                  // Mimetic: orange tones
                  const orangeShades = ["#c2410c", "#f97316"] // Dark orange, lighter orange
                  color = orangeShades[otherIndex % orangeShades.length]
                } else if (key.includes("(Public Goods)")) {
                  // Public Goods: purple tones
                  const purpleShades = ["#5b21b6", "#8b5cf6"] // Dark purple, lighter purple
                  color = purpleShades[otherIndex % purpleShades.length]
                } else if (key.includes("(Reward Pooling)")) {
                  // Reward Pooling: blue tones
                  const blueShades = ["#1e40af", "#3b82f6"] // Dark blue, lighter blue
                  color = blueShades[otherIndex % blueShades.length]
                } else {
                  // Default: purple shades
                  const purpleShades = ["#5b21b6", "#8b5cf6"] // Dark purple, lighter purple
                  color = purpleShades[otherIndex % purpleShades.length]
                }
              }
            }
            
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
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

