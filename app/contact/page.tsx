"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Mail } from "lucide-react"

const CONTACT_EMAIL = "support@equigame.uk" // TODO: Replace with your preferred contact email.

export default function ContactPage() {
  const router = useRouter()
  const from = useMemo(() => {
    if (typeof window === "undefined") return "admin"
    return new URLSearchParams(window.location.search).get("from") || "admin"
  }, [])
  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [message, setMessage] = useState("")

  const backPath = useMemo(() => {
    if (from === "player-ended") return "/dashboard"
    if (from === "lobby") return "/admin/lobby"
    if (from === "ended") return "/admin/session-ended"
    return "/admin"
  }, [from])

  const canSubmit = fullName.trim().length > 0 && email.trim().length > 0 && message.trim().length > 0

  const handleSendEmail = () => {
    if (!canSubmit) return
    const subject = encodeURIComponent("Equilibrium feedback")
    const body = encodeURIComponent(
      `Name Surname: ${fullName.trim()}\nEmail: ${email.trim()}\n\nMessage:\n${message.trim()}`
    )
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc", padding: "2rem 1rem" }}>
      <div style={{ maxWidth: "36rem", margin: "0 auto" }}>
        <div style={{ marginBottom: "1rem", display: "flex", justifyContent: "flex-start" }}>
          <Button variant="outline" onClick={() => router.push(backPath)} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
        </div>
        <Card style={{ border: "1px solid #e2e8f0", borderRadius: "0.75rem" }}>
          <CardHeader>
            <CardTitle style={{ fontSize: "1.5rem", fontWeight: 700, color: "#0f172a" }}>Contact Us</CardTitle>
            <CardDescription style={{ color: "#475569", lineHeight: 1.6 }}>
              We would be glad to hear your feedback, recommendation or requests!
            </CardDescription>
          </CardHeader>
          <CardContent style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
            <div>
              <label style={{ display: "block", marginBottom: "0.3rem", fontSize: "0.82rem", fontWeight: 600, color: "#334155" }}>
                Name Surname
              </label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Enter your name and surname" />
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "0.3rem", fontSize: "0.82rem", fontWeight: 600, color: "#334155" }}>
                Email
              </label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email" />
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "0.3rem", fontSize: "0.82rem", fontWeight: 600, color: "#334155" }}>
                Message
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your message"
                rows={5}
                style={{
                  width: "100%",
                  border: "1px solid #d1d5db",
                  borderRadius: "0.5rem",
                  padding: "0.6rem 0.75rem",
                  fontSize: "0.9rem",
                  color: "#1f2937",
                  resize: "vertical",
                  boxSizing: "border-box",
                }}
              />
            </div>
          </CardContent>
          <CardFooter style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button
              onClick={handleSendEmail}
              disabled={!canSubmit}
              style={{ backgroundColor: "#0f172a", color: "#ffffff", border: "none", display: "flex", alignItems: "center", gap: "0.5rem" }}
            >
              <Mail className="h-4 w-4" />
              Send Email
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}

