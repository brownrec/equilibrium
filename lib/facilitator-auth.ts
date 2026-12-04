// Facilitator PIN gate.
//
// The facilitator screens (/admin/...) open only after the PIN has been entered.
// The PIN is the server environment variable FACILITATOR_PIN (set in Vercel);
// it is never sent to a browser. When the variable is not set, the gate is off
// (local development).
//
// Scope: this keeps players and passers-by out of the facilitator screens. It is
// not database security: the game itself talks to Supabase from the browser.

export const FACILITATOR_COOKIE = "eq_facilitator"
export const FACILITATOR_LOGIN_PATH = "/facilitator-login"
/** How long a browser stays signed in after the PIN was entered. */
export const FACILITATOR_SESSION_SECONDS = 60 * 60 * 12

export function getFacilitatorPin(): string {
  return String(process.env.FACILITATOR_PIN || "").trim()
}

/** Value stored in the cookie: a one-way hash, so the cookie does not contain the PIN. */
export async function facilitatorTokenFor(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`equilibrium-facilitator:${pin}`)
  const digest = await crypto.subtle.digest("SHA-256", data)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

export function isFacilitatorPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/")
}

/** Only facilitator pages are accepted as a return address after signing in. */
export function safeFacilitatorNextPath(raw: string | null | undefined): string {
  const value = String(raw || "")
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/admin/lobby"
  const pathname = value.split(/[?#]/)[0]
  return isFacilitatorPath(pathname) ? value : "/admin/lobby"
}
