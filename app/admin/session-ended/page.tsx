"use client"

import { Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Image from "next/image"
import { QRCodeSVG } from "qrcode.react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Mail } from "lucide-react"

const POST_SURVEY_LINK =
  "https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=DJWFoCVM1USUWrhS-kSiId024nW1dVNNtn2lJthRDE1UQ1dDS0dBUUxIWjkzT0o5UUhVME1TR0EwMS4u"

function SessionEndedContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const surveyEnabled = searchParams.get("survey") === "1"
  const surveyEmail = (searchParams.get("email") || "").trim()

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc" }}>
      <header style={{ backgroundColor: "#ffffff", padding: "1rem 2rem", borderBottom: "1px solid #e2e8f0" }}>
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
          <Image src="/equilibrium-logo.png" alt="Equilibrium Logo" width={300} height={90} style={{ objectFit: "contain" }} priority />
        </div>
      </header>
      <main style={{ maxWidth: "56rem", margin: "0 auto", padding: "2.25rem 1rem" }}>
        <Card style={{ backgroundColor: "#ffffff", borderRadius: "0.9rem", border: "1px solid #e2e8f0", boxShadow: "0 10px 25px -5px rgba(0,0,0,0.08)" }}>
          <CardHeader style={{ textAlign: "center", padding: "2rem 1.5rem 0.85rem 1.5rem" }}>
            <CardTitle style={{ fontSize: "1.75rem", fontWeight: 700, color: "#0f172a", letterSpacing: "-0.02em" }}>
              Thanks for Playing Equilibrium!
            </CardTitle>
            <CardDescription style={{ fontSize: "0.95rem", color: "#475569", marginTop: "0.35rem", lineHeight: 1.6 }}>
              The session has ended successfully.
            </CardDescription>
          </CardHeader>
          <CardContent style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.95rem", padding: "0.8rem 1.5rem 1.8rem 1.5rem" }}>
            {surveyEnabled && (
              <>
                <p style={{ margin: 0, color: "#334155", fontSize: "0.96rem", textAlign: "center", fontWeight: 600 }}>
                  Please complete the survey with your post-game reflections!
                </p>
                <div style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "0.65rem", padding: "0.7rem" }}>
                  <QRCodeSVG value={POST_SURVEY_LINK} size={190} level="H" includeMargin={true} />
                </div>
                {surveyEmail && (
                  <p style={{ margin: 0, color: "#475569", fontSize: "0.84rem", textAlign: "center", lineHeight: 1.5 }}>
                    Survey data will be sent to: <strong>{surveyEmail}</strong>
                  </p>
                )}
              </>
            )}
            <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", justifyContent: "center", marginTop: "0.55rem" }}>
              <Button
                onClick={() => router.push("/admin/lobby")}
                style={{
                  backgroundColor: "#0f172a",
                  color: "#ffffff",
                  border: "none",
                  minWidth: "190px",
                  borderRadius: "0.55rem",
                  fontWeight: 600,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.45rem",
                }}
              >
                Back to Admin Lobby
              </Button>
              <Button
                onClick={() => router.push("/contact?from=ended")}
                variant="outline"
                style={{
                  border: "1px solid #cbd5e1",
                  color: "#334155",
                  minWidth: "190px",
                  borderRadius: "0.55rem",
                  fontWeight: 600,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.45rem",
                }}
              >
                <Mail className="h-4 w-4" />
                Contact Us
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}

export default function AdminSessionEndedPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>Loading...</div>}>
      <SessionEndedContent />
    </Suspense>
  )
}

