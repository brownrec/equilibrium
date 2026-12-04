import { NextResponse } from "next/server"
import {
  FACILITATOR_COOKIE,
  FACILITATOR_LOGIN_PATH,
  FACILITATOR_SESSION_SECONDS,
  facilitatorTokenFor,
  getFacilitatorPin,
  safeFacilitatorNextPath,
} from "@/lib/facilitator-auth"

export const dynamic = "force-dynamic"

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Accepts the PIN in two ways:
//  * JSON (the sign-in page, normal case)  -> answers 200 / 401
//  * a plain form post (the page was submitted before its script was ready, e.g.
//    by a password manager)                -> answers with a redirect
export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || ""
  const isFormPost = !contentType.includes("application/json")

  let submitted = ""
  let next = "/admin/lobby"
  try {
    if (isFormPost) {
      const form = await request.formData()
      submitted = String(form.get("pin") ?? "").trim()
      let requested = String(form.get("next") ?? "")
      if (!requested) {
        // Sent before the page script filled in the return address: take it from the page address.
        try {
          requested = new URL(request.headers.get("referer") || "").searchParams.get("next") || ""
        } catch {
          requested = ""
        }
      }
      next = safeFacilitatorNextPath(requested)
    } else {
      const body = await request.json()
      submitted = String(body?.pin ?? "").trim()
    }
  } catch {
    submitted = ""
  }

  const redirectTo = (path: string) => new NextResponse(null, { status: 303, headers: { Location: path } })

  const pin = getFacilitatorPin()
  // No PIN configured: the gate is off.
  if (!pin) return isFormPost ? redirectTo(next) : NextResponse.json({ ok: true })

  const [submittedToken, expectedToken] = await Promise.all([facilitatorTokenFor(submitted), facilitatorTokenFor(pin)])
  if (submitted.length === 0 || submittedToken !== expectedToken) {
    // Slow down guessing.
    await sleep(1200)
    if (isFormPost) {
      return redirectTo(`${FACILITATOR_LOGIN_PATH}?next=${encodeURIComponent(next)}&error=1`)
    }
    return NextResponse.json({ ok: false }, { status: 401 })
  }

  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" || new URL(request.url).protocol === "https:"
  const response = isFormPost ? redirectTo(next) : NextResponse.json({ ok: true })
  response.cookies.set(FACILITATOR_COOKIE, expectedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: FACILITATOR_SESSION_SECONDS,
  })
  return response
}
