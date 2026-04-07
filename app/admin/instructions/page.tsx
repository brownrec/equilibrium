"use client"

import { Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { BookOpen, Target, Clock, Users, Settings, TrendingUp, Crown, Monitor, MessageSquare, Database, Lightbulb, ArrowLeft } from "lucide-react"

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
          <Button
            variant="outline"
            onClick={handleBack}
            style={{
              backgroundColor: '#ffffff',
              color: '#374151',
              border: '1px solid #e2e8f0',
              borderRadius: '0.5rem',
              padding: '0.5rem 1rem',
              fontSize: '0.875rem',
              letterSpacing: '-0.02em',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to {from === "admin" ? "Admin Control Room" : "Admin Lobby"}
          </Button>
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

          {/* 1. Objective of the Game */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#16a34a', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Target className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  1. Objective of the Game
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6' }}>
                Teams manage an apparel supply chain over several rounds, balancing economic performance with environmental and social outcomes while responding to external scenarios and institutional pressures.
              </p>
            </CardContent>
          </Card>

          {/* 2. Game Flow and Rounds */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#3b82f6', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Clock className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  2. Game Flow and Rounds
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span>Each round teams make decisions on investments, production/orders, and bidding.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span>Rounds are timed from the Admin Control Room; when time is up, teams can no longer change decisions.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span>Teams click <strong>"I'm Ready!"</strong> when they have finished their decisions.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 3. Actions for Teams */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#7c3aed', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Users className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  3. Actions for Teams
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span><strong>Investments:</strong> long-term improvements that affect costs, sustainability, or resilience.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span><strong>Orders / capacity:</strong> how much to commit to different customers or segments.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span><strong>Bidding:</strong> teams bid credits for orders; higher bids increase chance of winning but use more budget.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span><strong>Timing:</strong> all decisions must be made before the round countdown ends.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 4. Starting a Session & Game Modes */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#f59e0b', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Settings className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  4. Starting a Session & Game Modes
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#f59e0b', fontWeight: '600', minWidth: '1.5rem' }}>1.</span>
                  <span>From the Admin Lobby, create a <strong>Session Name</strong> (e.g., "Session 1 - MBA Cohort").</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#f59e0b', fontWeight: '600', minWidth: '1.5rem' }}>2.</span>
                  <span>Once the session is set, choose a game mode (Executive, Educative, Champions League, Executive Series).</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#f59e0b', fontWeight: '600', minWidth: '1.5rem' }}>3.</span>
                  <div>
                    <span>Each mode has a distinct profile in competition intensity, pedagogy, game length, and cohort size:</span>
                    <ul style={{ listStyle: 'none', padding: 0, margin: '0.5rem 0 0 0', display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
                      <li style={{ display: 'flex', gap: '0.5rem' }}>
                        <span style={{ color: '#f59e0b', fontWeight: '600' }}>•</span>
                        <span><strong>Executive:</strong> Short game (8 rounds) for low number of participants (up to 30). Best for shorter sessions with small executive groups.</span>
                      </li>
                      <li style={{ display: 'flex', gap: '0.5rem' }}>
                        <span style={{ color: '#f59e0b', fontWeight: '600' }}>•</span>
                        <span><strong>Educative:</strong> Longer game (11 rounds) for a better learning. Ideal for small student groups (up to 30) in module seminar/workshop activities.</span>
                      </li>
                      <li style={{ display: 'flex', gap: '0.5rem' }}>
                        <span style={{ color: '#f59e0b', fontWeight: '600' }}>•</span>
                        <span><strong>Champions League:</strong> Longer game (11 rounds) for a better learning. Ideal for large student groups (30-150) in module seminar/workshop activities.</span>
                      </li>
                      <li style={{ display: 'flex', gap: '0.5rem' }}>
                        <span style={{ color: '#f59e0b', fontWeight: '600' }}>•</span>
                        <span><strong>Executive Series:</strong> Short game (8 rounds) for high number of participants (approximately 30-150). Best for shorter sessions with larger professional cohorts (like seminars or conferences).</span>
                      </li>
                    </ul>
                  </div>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#f59e0b', fontWeight: '600', minWidth: '1.5rem' }}>4.</span>
                  <span>Session names keep cohorts separate in leaderboards and debriefs.</span>
                </li>
              </ol>
            </CardContent>
          </Card>

          {/* 5. Scenarios and Institutional Pressures */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#dc2626', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <TrendingUp className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  5. Scenarios and Institutional Pressures
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#dc2626', fontWeight: '600' }}>•</span>
                  <span><strong>Coercive Pressure:</strong> Formal regulatory frameworks and institutional mandates that enforce standardisation through punitive sanctions or the threat of legal and administrative exclusion.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#dc2626', fontWeight: '600' }}>•</span>
                  <span><strong>Mimetic Pressure:</strong> The strategic adoption of industry "best practices" and established organisational models as a risk-mitigation response to environmental ambiguity and high-uncertainty scenarios.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#dc2626', fontWeight: '600' }}>•</span>
                  <span><strong>Public-Goods Pressure:</strong> The management of collective action dilemmas involving non-excludable resources, where systemic viability depends on balancing individual extraction against the maintenance of shared infrastructure.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#dc2626', fontWeight: '600' }}>•</span>
                  <span><strong>Reward-Pool Pressure:</strong> Game-theoretic dynamics centred on the optimisation of performance-indexed incentives within a finite distribution framework, driving intense competitive positioning.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#dc2626', fontWeight: '600' }}>•</span>
                  <span><strong>Media Pressure:</strong> The tactical navigation of reputational risk and narrative framing, where public discourse and stakeholder perception dictate an actor's social capital and "licence to operate."</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 6. Metrics: Points, Credits, and Scores */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#7c3aed', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Crown className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  6. Metrics: Points, Credits, and Scores
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span><strong>Credits:</strong> financial resources used to bid on orders and purchase investments.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span><strong>Eco Points:</strong> measure of environmental sustainability (carbon footprint, resource efficiency).</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span><strong>Env Points:</strong> measure of environmental protection (water, pollution, biodiversity).</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span><strong>Soc Points:</strong> measure of social responsibility (labor rights, community engagement).</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#3b82f6', fontWeight: '600' }}>•</span>
                  <span>Teams aim to maximize a balanced scorecard combining economic and sustainability outcomes.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 7. Using the Admin Control Room */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#60a5fa', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Monitor className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  7. Using the Admin Control Room
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#14b8a6', fontWeight: '600' }}>•</span>
                  <span>Monitor which teams have joined and their readiness status.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#14b8a6', fontWeight: '600' }}>•</span>
                  <span>Start and end rounds, trigger winner calculations, and review leaderboards.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#14b8a6', fontWeight: '600' }}>•</span>
                  <span>Handle bankrupt teams or special cases and coordinate timing with the group.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 8. Debriefs and Reflection */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#86efac', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <MessageSquare className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  8. Debriefs and Reflection
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#16a34a', fontWeight: '600' }}>•</span>
                  <span>Use the Debrief views to show bar and line charts across rounds, teams, and metrics.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#16a34a', fontWeight: '600' }}>•</span>
                  <span>Switch between main analyses and scenario-based analyses to highlight specific mechanisms and institutional pressures.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#16a34a', fontWeight: '600' }}>•</span>
                  <span>Discuss which strategies worked, which failed, and why under different institutional environments.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* 9. Sessions and History */}
          <Card style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)', border: '1px solid #e2e8f0' }}>
            <CardHeader style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', backgroundColor: '#7c3aed', borderRadius: '9999px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Database className="h-5 w-5" style={{ color: '#ffffff' }} />
                </div>
                <CardTitle style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  9. Sessions and History
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent style={{ padding: '0 1.5rem 1.5rem 1.5rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span>Each session is stored with its own teams and results, allowing comparison across cohorts using the debrief tools.</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#7c3aed', fontWeight: '600' }}>•</span>
                  <span>End a session from the Admin Control Room when the game is complete, then start a new one from the Lobby.</span>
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
                  <span>Encourage teams to discuss trade-offs between short-term profits and long-term sustainability</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#e0e7ff', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#93c5fd', fontWeight: '600' }}>•</span>
                  <span>Use scenario debriefs to highlight how external pressures shape corporate behavior</span>
                </li>
                <li style={{ fontSize: '0.875rem', color: '#e0e7ff', letterSpacing: '-0.02em', lineHeight: '1.6', display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#93c5fd', fontWeight: '600' }}>•</span>
                  <span>Monitor the leaderboard throughout the game to identify interesting strategic patterns</span>
                </li>
              </ul>
          </CardContent>
        </Card>
        </div>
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
