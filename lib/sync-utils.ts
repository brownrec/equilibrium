/**
 * Shared helpers for low-egress session sync.
 * Prefer local clocks + Realtime events over frequent DB polling.
 */

export function getCountdownRemainingSeconds(
  endsAt: string | null | undefined,
  fallbackRemaining: number | null | undefined = null
): number | null {
  if (endsAt) {
    const endMs = new Date(endsAt).getTime()
    if (Number.isFinite(endMs)) {
      return Math.max(0, Math.ceil((endMs - Date.now()) / 1000))
    }
  }

  if (fallbackRemaining === null || fallbackRemaining === undefined) return null
  const remaining = Number(fallbackRemaining)
  if (!Number.isFinite(remaining)) return null
  return Math.max(0, Math.floor(remaining))
}

export function synthesizeEndsAtFromRemaining(remainingSeconds: number | null | undefined): string | null {
  if (remainingSeconds === null || remainingSeconds === undefined) return null
  const remaining = Number(remainingSeconds)
  if (!Number.isFinite(remaining) || remaining <= 0) return null
  return new Date(Date.now() + remaining * 1000).toISOString()
}
