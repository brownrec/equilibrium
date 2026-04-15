"use client"

import { Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { BookOpen, Target, Clock, Users, Settings, TrendingUp, Crown, Monitor, MessageSquare, Database, Lightbulb, XCircle } from "lucide-react"

function AdminInstructionsContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const from = searchParams.get("from") || "lobby"
  const INTRO_VIDEO_LINK = "https://youtu.be/xPAR3tQoLEg"

  const handleBack = () => {
    if (from === "admin") {
      router.push("/admin")
    } else {
      router.push("/admin/lobby")
    }
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc', padding: '2rem' }}>
      <div style={{ maxWidth: '48rem', marginLeft: 'auto', marginRight: 'auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#3b82f6', borderRadius: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BookOpen className="h-6 w-6" style={{ color: '#ffffff' }} />
            </div>
          <div>
              <h1 style={{ fontSize: '1.875rem', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.02em', marginBottom: '0.25rem' }}>
                Instructor Guidance
              </h1>
              <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
              Full how-to guide for running the Apparel Sustainability Game.
            </p>
            </div>
          </div>
        </div>

        {/* Content Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Overview Card */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                Overview
              </CardTitle>
              <CardDescription style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em', marginTop: '0.5rem' }}>
              Use this page as a quick reference while you facilitate the session.
            </CardDescription>
              <div style={{ marginTop: '0.75rem', fontSize: '0.875rem', color: '#374151', lineHeight: 1.6, letterSpacing: '-0.01em' }}>
                To learn about the background and mechanism of the game, please what this{" "}
                <a
                  href={INTRO_VIDEO_LINK}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#1d4ed8', textDecoration: 'underline', fontWeight: 600 }}
                >
                  "What's Equilibrium?" video
                </a>
                , together with your audience!
              </div>
          </CardHeader>
          </Card>

          {/* 1. Session Setup and Modes */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#f59e0b', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Settings className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  1. Session Setup and Modes
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#f59e0b', fontWeight: '600' }}>•</span>
                  <span>Create a unique <strong>session name</strong> first. All teams, orders, winners and debrief outputs are grouped by that session.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#f59e0b', fontWeight: '600' }}>•</span>
                  <span><strong>Executive / Executive Series</strong>: 8 rounds. <strong>Educative / Champions League</strong>: 11 rounds.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#f59e0b', fontWeight: '600' }}>•</span>
                  <span>Small games use one universe; large games split teams across universes and keep each universe competitive.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 2. Credits, Difficulty and Bankruptcy */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#7c3aed', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Crown className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  2. Credits, Difficulty and Bankruptcy
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span><strong>Starting credits:</strong> Educative = <strong>50</strong>, Challenging = <strong>38</strong>.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span>Round base credits are added each round by stage (higher early, lower late), so teams must adapt strategy over time.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span>Negative credits are allowed. In leaderboard views, bankrupt teams are highlighted in red for fast instructor monitoring.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 3. Orders, Bidding and Premium Orders */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#3b82f6', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Target className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  3. Orders, Bidding and Premium Orders
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span>Teams can submit up to <strong>2 bids</strong> per round, but can win <strong>at most 1 order</strong> (highest valid bid path).</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span>Premium orders are strategic levers and always appear on the far right when active: <strong>P1 (R1-4)</strong>, <strong>P2 (R5-8)</strong>, <strong>P3 (R9-11 long games)</strong>.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span>Premium visibility is session-scoped: wins from old sessions do not remove premium orders in the current session.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 4. Round Operation Checklist */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#60a5fa', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Monitor className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  4. Round Operation Checklist
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#14b8a6', fontWeight: '600' }}>•</span>
                  <span><strong>Round 1 start</strong> resets sandbox actions and applies proper session baseline before live play.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#14b8a6', fontWeight: '600' }}>•</span>
                  <span>Use readiness and end-round controls to avoid premature closure in large cohorts.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#14b8a6', fontWeight: '600' }}>•</span>
                  <span>On session end, notifications are stored in Supabase. External email opening should occur only by explicit survey/email opt-in policy.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 5. Scenario Policy Details */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#dc2626', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <TrendingUp className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  5. Scenario Policy Details
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#dc2626', fontWeight: '600' }}>•</span>
                  <span><strong>Round 3:</strong> Coercive Pressure. <strong>Round 5:</strong> Mimetic Pressure (early-stage comparisons).</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#dc2626', fontWeight: '600' }}>•</span>
                  <span><strong>Public Goods:</strong> collective target mechanism. <strong>Reward Pooling:</strong> pooled credits distributed by the configured scenario score type.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#dc2626', fontWeight: '600' }}>•</span>
                  <span><strong>Normative Media Pressure:</strong> greenwashing penalty path plus threat/incentive branch for opted-in teams.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 6. Debrief and Standardised Stats */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#86efac', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <MessageSquare className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  6. Debrief and Standardised Stats
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#16a34a', fontWeight: '600' }}>•</span>
                  <span>Game-end winner is ECO-first; gift eligibility requires ECO winner status and at least 40 remaining credits.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#16a34a', fontWeight: '600' }}>•</span>
                  <span>Tooltip shows average increase per round before/after scenario and standardized ratios.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#16a34a', fontWeight: '600' }}>•</span>
                  <span>Standardized stats now compare selected metric against total points baseline for the same team/group and window.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 7. Instructor Focus During Play */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#7c3aed', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Database className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  7. Instructor Focus During Play
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span>Watch for persistent non-winning teams and use debrief to discuss why requirement fit and investment timing matter.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span>Highlight premium-order timing and strategic trade-offs (short-term bids vs long-term point trajectories).</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span>Use bankruptcy flags and credit spread as facilitation cues, not failure labels.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* Facilitation Tips */}
          <Card style={{ backgroundColor: '#1e3a8a', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #1e40af' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#3b82f6', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Lightbulb className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#ffffff', letterSpacing: '-0.02em' }}>
                  Facilitation Tips
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#e0e7ff', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#93c5fd', fontWeight: '600' }}>•</span>
                  <span>Ask teams to justify one tactical move and one long-term move every 2 rounds.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#e0e7ff', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#93c5fd', fontWeight: '600' }}>•</span>
                  <span>During scenario rounds, pause briefly to predict effects before revealing winner outcomes.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#e0e7ff', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#93c5fd', fontWeight: '600' }}>•</span>
                  <span>In debrief, compare before/after scenario windows first, then discuss variance between groups.</span>
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
      <div style={{ position: "fixed", left: "1rem", bottom: "1rem", zIndex: 40 }}>
        <Button
          onClick={handleBack}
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
    </div>
  )
}

export default function AdminInstructionsPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading...</div>}>
      <AdminInstructionsContent />
    </Suspense>
  )
}
