"use client"

import { FormEvent, useEffect, useRef, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Lock } from "lucide-react"
import { safeFacilitatorNextPath } from "@/lib/facilitator-auth"

const WRONG_PIN_MESSAGE = "That PIN is not correct."

export default function FacilitatorLoginPage() {
  // The PIN field is read when the form is sent, not tracked while typing, so a
  // PIN filled in by the browser or typed before the page finished loading still counts.
  const pinInputRef = useRef<HTMLInputElement>(null)
  // Empty until the page script has read the address; the server then falls back to the page address.
  const [next, setNext] = useState("")
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setNext(safeFacilitatorNextPath(params.get("next")))
    if (params.get("error")) setMessage(WRONG_PIN_MESSAGE)
  }, [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (checking) return
    const pin = (pinInputRef.current?.value || "").trim()
    if (pin.length === 0) {
      setMessage("Enter the facilitator PIN.")
      pinInputRef.current?.focus()
      return
    }
    setChecking(true)
    setMessage(null)
    try {
      const response = await fetch("/api/facilitator-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      })
      if (response.ok) {
        // Full page load, so the facilitator screens are requested with the new sign-in.
        window.location.assign(safeFacilitatorNextPath(new URLSearchParams(window.location.search).get("next")))
        return
      }
      setMessage(response.status === 401 ? WRONG_PIN_MESSAGE : "The PIN could not be checked. Please try again.")
    } catch {
      setMessage("The PIN could not be checked. Please check your connection and try again.")
    }
    if (pinInputRef.current) {
      pinInputRef.current.value = ""
      pinInputRef.current.focus()
    }
    setChecking(false)
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1.5rem",
        backgroundColor: "#f1f5f9",
      }}
    >
      <Card
        style={{
          width: "100%",
          maxWidth: "24rem",
          backgroundColor: "#ffffff",
          borderRadius: "0.5rem",
          border: "1px solid #e2e8f0",
          boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)",
          padding: "1.75rem",
          boxSizing: "border-box",
        }}
      >
        <CardHeader style={{ padding: "0 0 1.25rem 0" }}>
          <CardTitle
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              margin: 0,
              fontSize: "1.25rem",
              fontWeight: 700,
              color: "#0f172a",
              letterSpacing: "-0.02em",
            }}
          >
            <Lock size={20} aria-hidden="true" />
            Facilitator sign-in
          </CardTitle>
          <CardDescription style={{ margin: "0.5rem 0 0", fontSize: "0.875rem", color: "#64748b", lineHeight: 1.5 }}>
            Enter the facilitator PIN to open the game setup and control screens.
          </CardDescription>
        </CardHeader>
        <CardContent style={{ padding: 0 }}>
          {/* The form also works as a plain form post if it is sent before the page script is ready. */}
          <form
            method="post"
            action="/api/facilitator-login"
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
          >
            <input type="hidden" name="next" value={next} />
            <label htmlFor="facilitator-pin" style={{ fontSize: "0.875rem", fontWeight: 600, color: "#334155" }}>
              Facilitator PIN
            </label>
            <Input
              ref={pinInputRef}
              id="facilitator-pin"
              name="pin"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              autoFocus
              readOnly={checking}
              style={{
                width: "100%",
                height: "42px",
                boxSizing: "border-box",
                backgroundColor: "#ffffff",
                border: "1px solid #cbd5e1",
                borderRadius: "0.5rem",
                padding: "0.6rem 0.85rem",
                fontSize: "1rem",
              }}
            />
            {message && (
              <p role="alert" style={{ margin: 0, fontSize: "0.875rem", color: "#b91c1c" }}>
                {message}
              </p>
            )}
            <Button
              type="submit"
              disabled={checking}
              style={{
                height: "42px",
                marginTop: "0.25rem",
                backgroundColor: "#0f172a",
                color: "#ffffff",
                border: "none",
                borderRadius: "0.5rem",
                fontSize: "0.9rem",
                fontWeight: 600,
                cursor: checking ? "default" : "pointer",
                opacity: checking ? 0.7 : 1,
              }}
            >
              {checking ? "Checking…" : "Open facilitator screens"}
            </Button>
          </form>
          <p
            style={{
              margin: "1.25rem 0 0",
              paddingTop: "1rem",
              borderTop: "1px solid #e2e8f0",
              fontSize: "0.8125rem",
              color: "#64748b",
              lineHeight: 1.5,
            }}
          >
            Playing in a team? You do not need a PIN. Scan the QR code or open the link shown by your facilitator.
          </p>
        </CardContent>
      </Card>
    </main>
  )
}
