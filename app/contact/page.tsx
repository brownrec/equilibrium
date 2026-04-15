"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Mail, XCircle } from "lucide-react"
import { createContactRegistration } from "@/lib/team-operations"

export default function ContactPage() {
  const router = useRouter()
  const from = useMemo(() => {
    if (typeof window === "undefined") return "admin"
    return new URLSearchParams(window.location.search).get("from") || "admin"
  }, [])
  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [message, setMessage] = useState("")
  const [sending, setSending] = useState(false)
  const [submitMessage, setSubmitMessage] = useState<string | null>(null)

  const backPath = useMemo(() => {
    if (from === "player-ended") return "/dashboard"
    if (from === "lobby") return "/admin/lobby"
    if (from === "ended") return "/admin/session-ended"
    return "/admin"
  }, [from])
  const showBackButton = from !== "player-ended" && from !== "ended"

  const canSubmit = fullName.trim().length > 0 && email.trim().length > 0 && message.trim().length > 0

  const handleSendEmail = async () => {
    if (!canSubmit) return
    setSending(true)
    setSubmitMessage(null)
    try {
      const success = await createContactRegistration({
        fullName: fullName.trim(),
        email: email.trim(),
        message: message.trim(),
        source: from,
      })
      if (!success) {
        throw new Error("Could not save your contact request.")
      }

      const subject = encodeURIComponent("Equilibrium contact request")
      const body = encodeURIComponent(
        `Source: ${from}\nName: ${fullName.trim()}\nEmail: ${email.trim()}\n\nMessage:\n${message.trim()}`
      )
      if (typeof window !== "undefined") {
        window.open(`mailto:aoagca89@gmail.com?subject=${subject}&body=${body}`, "_blank")
      }

      setSubmitMessage("Thanks! Your message has been received.")
      setFullName("")
      setEmail("")
      setMessage("")
    } catch (error) {
      setSubmitMessage(error instanceof Error ? error.message : "Could not send your request.")
    } finally {
      setSending(false)
    }
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc", padding: "2.25rem 1rem" }}>
      <div style={{ maxWidth: "42rem", margin: "0 auto" }}>
        <Card style={{ border: "1px solid #e2e8f0", borderRadius: "0.9rem", boxShadow: "0 10px 25px -5px rgba(0,0,0,0.08)", backgroundColor: "#ffffff" }}>
          <CardHeader style={{ padding: "1.5rem 1.5rem 1rem 1.5rem" }}>
            <CardTitle style={{ fontSize: "2rem", fontWeight: 700, color: "#0f172a", letterSpacing: "-0.02em" }}>Contact Us</CardTitle>
            <CardDescription style={{ color: "#475569", lineHeight: 1.65, fontSize: "1rem", marginTop: "0.15rem" }}>
              We would be glad to hear your feedback, recommendation or requests!
            </CardDescription>
          </CardHeader>
          <CardContent style={{ display: "flex", flexDirection: "column", gap: "1rem", padding: "0.25rem 1.5rem 1.25rem 1.5rem" }}>
            <div>
              <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.84rem", fontWeight: 600, color: "#334155" }}>
                Name Surname
              </label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your name and surname"
                style={{
                  width: "100%",
                  borderRadius: "0.55rem",
                  borderColor: "#cbd5e1",
                  height: "2.5rem",
                  fontSize: "0.92rem",
                  fontFamily: "inherit",
                }}
              />
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.84rem", fontWeight: 600, color: "#334155" }}>
                Email
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                style={{
                  width: "100%",
                  borderRadius: "0.55rem",
                  borderColor: "#cbd5e1",
                  height: "2.5rem",
                  fontSize: "0.92rem",
                  fontFamily: "inherit",
                }}
              />
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.84rem", fontWeight: 600, color: "#334155" }}>
                Message
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your message"
                rows={5}
                style={{
                  width: "100%",
                  border: "1px solid #cbd5e1",
                  borderRadius: "0.55rem",
                  padding: "0.7rem 0.8rem",
                  fontSize: "0.92rem",
                  fontFamily: "inherit",
                  color: "#1f2937",
                  resize: "vertical",
                  boxSizing: "border-box",
                }}
              />
            </div>
            {submitMessage && (
              <p style={{ margin: 0, fontSize: "0.86rem", color: submitMessage.startsWith("Thanks") ? "#166534" : "#b91c1c" }}>
                {submitMessage}
              </p>
            )}
          </CardContent>
          <CardFooter style={{ display: "flex", justifyContent: "flex-end", padding: "0 1.5rem 1.5rem 1.5rem" }}>
            <Button
              onClick={handleSendEmail}
              disabled={!canSubmit || sending}
              style={{
                backgroundColor: "#0f172a",
                color: "#ffffff",
                border: "none",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                borderRadius: "0.55rem",
                padding: "0.6rem 1rem",
                fontSize: "0.9rem",
                fontWeight: 600,
              }}
            >
              <Mail className="h-4 w-4" />
              {sending ? "Sending..." : "Send Email"}
            </Button>
          </CardFooter>
        </Card>
      </div>
      {showBackButton && (
        <div style={{ position: "fixed", left: "1rem", bottom: "1rem", zIndex: 40 }}>
          <Button
            onClick={() => router.push(backPath)}
            style={{
              backgroundColor: "#0f172a",
              color: "#ffffff",
              border: "none",
              borderRadius: "0.5rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.45rem",
              padding: "0.5rem 0.85rem",
            }}
          >
            <XCircle className="h-4 w-4" style={{ width: "1rem", height: "1rem" }} />
            Back to Main Screen
          </Button>
        </div>
      )}
    </div>
  )
}

