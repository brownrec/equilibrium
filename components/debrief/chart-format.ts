export const formatRoundTick = (value: number | string): string => {
  const numeric = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(numeric)) return ""
  return String(Math.round(numeric))
}

export const formatAxisTick = (value: number | string): string => {
  const numeric = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(numeric)) return ""
  if (Number.isInteger(numeric)) return String(numeric)
  return Number(numeric.toFixed(2)).toString()
}
