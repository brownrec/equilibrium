"use client"

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts"
import { formatAxisTick } from "./chart-format"

interface BarChartData {
  name: string
  [key: string]: string | number
}

interface BarChartComponentProps {
  data: BarChartData[]
  metric: "eco" | "env" | "soc"
  title: string
  colors?: string[]
}

export default function BarChartComponent({ data, metric, title, colors = ["#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899", "#14b8a6", "#f97316"] }: BarChartComponentProps) {
  const metricKey = `${metric}_points`
  const metricLabelBase = metric === "eco" ? "Eco Points" : metric === "env" ? "Env Points" : "Soc Points"
  const metricLabel = `${metricLabelBase} (Average points per round)`

  // Get all data keys (excluding 'name')
  const dataKeys = data.length > 0 ? Object.keys(data[0]).filter(k => k !== "name") : []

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
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.25rem' }}>
          {mainTitle}
        </h3>
        {subtitle && (
          <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', margin: 0 }}>
            {subtitle}
          </p>
        )}
      </div>
      <div className="debrief-recharts-mount" style={{ width: "100%", overflowX: "auto", overflowY: "hidden" }}>
        <ResponsiveContainer width="100%" height={350}>
          <BarChart data={data} margin={{ top: 20, right: 30, left: 60, bottom: 60 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              dataKey="name"
              angle={-45}
              textAnchor="end"
              height={80}
              tick={{ fontSize: 12, fill: '#64748b' }}
            />
            <YAxis
              label={{ value: metricLabel, angle: -90, position: "insideLeft", style: { fontSize: '0.875rem', fill: '#64748b', textAnchor: 'middle' } }}
              tick={{ fontSize: 12, fill: '#64748b' }}
              tickFormatter={formatAxisTick}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={{ backgroundColor: "white", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: '0.875rem' }}
              formatter={(value: number | string | undefined) => {
                if (value === undefined) return ""
                const numeric = typeof value === "number" ? value : parseFloat(value)
                return Number.isFinite(numeric) ? numeric.toFixed(1) : value
              }}
            />
            <Legend
              align="center"
              wrapperStyle={{ paddingTop: "20px", fontSize: '0.875rem', width: "100%", textAlign: "center" }}
              iconType="square"
              verticalAlign="bottom"
              height={36}
            />
            {dataKeys.map((key, index) => (
              <Bar
                key={key}
                dataKey={key}
                fill={colors[index % colors.length]}
                name={key}
                radius={[4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

