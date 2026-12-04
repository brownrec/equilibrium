"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FileText, AlertCircle } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { buildInitialGamePhase, upsertSurveySessionRegistration, updateGameState } from "@/lib/team-operations"
import { supabase } from "@/lib/supabase"

type CohortSize = "small" | "large"
type SessionLength = "short" | "long"
type Difficulty = "educative" | "challenging"

const SETTINGS = {
  cohortSize: {
    label: "Cohort size",
    options: [
      {
        id: "small" as CohortSize,
        label: "Small",
        hoverInfo: ["Up to 30 participants."],
      },
      {
        id: "large" as CohortSize,
        label: "Large",
        hoverInfo: ["Approximately 30-150 participants."],
      },
    ],
  },
  sessionLength: {
    label: "Session length",
    options: [
      {
        id: "short" as SessionLength,
        label: "Short",
        hoverInfo: ["8 sessions, lasts around 1 hour."],
      },
      {
        id: "long" as SessionLength,
        label: "Long",
        hoverInfo: ["11 sessions, lasts around 1.5 hours."],
      },
    ],
  },
  difficulty: {
    label: "Difficulty",
    options: [
      {
        id: "educative" as Difficulty,
        label: "Educative",
        hoverInfo: ["Better learning focus with teaching-oriented flow."],
      },
      {
        id: "challenging" as Difficulty,
        label: "Challenging",
        hoverInfo: ["Faster strategic pressure for competitive play."],
      },
    ],
  },
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const PRE_SURVEY_LINK =
  "https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=DJWFoCVM1USUWrhS-kSiId024nW1dVNNtn2lJthRDE1URTYwUk1XWVNZUVpRWjhCMUJRR0dDVlQwVS4u"
const INTRO_VIDEO_EMBED_LINK = "https://www.youtube.com/embed/xPAR3tQoLEg"

const IMPACT_ICON_RED = "#dc2626"

function ImpactSurveyHeaderIcon({ size = 44 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      style={{ display: "block" }}
    >
      <circle cx="32" cy="32" r="28.5" fill="none" stroke={IMPACT_ICON_RED} strokeWidth="2" />
      <circle cx="32" cy="32" r="21" fill="none" stroke={IMPACT_ICON_RED} strokeWidth="1.5" />
      <path fill={IMPACT_ICON_RED} d="M32 4 L37 15 H27 Z" />
      <path fill={IMPACT_ICON_RED} d="M32 60 L37 49 H27 Z" />
      <path fill={IMPACT_ICON_RED} d="M4 32 L15 27 V37 Z" />
      <path fill={IMPACT_ICON_RED} d="M60 32 L49 27 V37 Z" />
      <circle cx="32" cy="32" r="10" fill={IMPACT_ICON_RED} />
      <path
        d="M26 32 L30 36 L40 26"
        stroke="#ffffff"
        strokeWidth="2.8"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function AdminLobbyPageContent() {
  const router = useRouter()
  const [sessionName, setSessionName] = useState("")
  const [cohortSize, setCohortSize] = useState<CohortSize>("small")
  const [sessionLength, setSessionLength] = useState<SessionLength>("long")
  const [difficulty, setDifficulty] = useState<Difficulty>("educative")
  const [hoveredInfoKey, setHoveredInfoKey] = useState<string | null>(null)
  const [surveyOptIn, setSurveyOptIn] = useState(false)
  const [surveyEmail, setSurveyEmail] = useState("")
  const [showSurveySetupModal, setShowSurveySetupModal] = useState(false)
  const [savingSurvey, setSavingSurvey] = useState(false)
  const [showAlertModal, setShowAlertModal] = useState(false)
  const [alertModalConfig, setAlertModalConfig] = useState<{ title: string; message: string } | null>(null)

  // The survey choice is kept on this screen only and saved together with the new
  // session. Opening this page must never write to the database: it would change
  // the most recent session, which may be a game that is still running.
  useEffect(() => {
    setSurveyOptIn(false)
    setSurveyEmail("")
  }, [])

  const getDerivedGameMode = (): string => {
    // Mapping requested by product logic:
    // short+small -> executive
    // short+large -> executive-series
    // long+small -> educative
    // long+large -> champions-league
    const mapping: Record<`${SessionLength}-${CohortSize}`, string> = {
      "short-small": "executive",
      "short-large": "executive-series",
      "long-small": "educative",
      "long-large": "champions-league",
    }
    return mapping[`${sessionLength}-${cohortSize}`]
  }

  const getHoverInfoLines = (): string[] => {
    if (hoveredInfoKey) {
      const [group, optionId] = hoveredInfoKey.split(":")
      const settingGroup = SETTINGS[group as keyof typeof SETTINGS]
      const option = settingGroup?.options.find((item) => item.id === optionId)
      if (option) return option.hoverInfo
    }

    const selectedCohort = SETTINGS.cohortSize.options.find((item) => item.id === cohortSize)
    const selectedLength = SETTINGS.sessionLength.options.find((item) => item.id === sessionLength)
    const selectedDifficulty = SETTINGS.difficulty.options.find((item) => item.id === difficulty)

    return [
      ...(selectedCohort ? selectedCohort.hoverInfo : []),
      ...(selectedLength ? selectedLength.hoverInfo : []),
      ...(selectedDifficulty ? selectedDifficulty.hoverInfo : []),
    ]
  }

  const getNextSessionLogName = async (baseSessionName: string): Promise<string> => {
    const trimmedBase = baseSessionName.trim()
    if (!trimmedBase) return ""

    const { data, error } = await supabase
      .from("teams")
      .select("session_name")
      .not("session_name", "is", null)
      .ilike("session_name", `${trimmedBase}%`)

    if (error || !data || data.length === 0) {
      return trimmedBase
    }

    const baseRegex = new RegExp(`^${escapeRegex(trimmedBase)}(\\d+)?$`, "i")
    let maxSuffix = 0

    data.forEach((row: { session_name: string | null }) => {
      const candidate = (row.session_name || "").trim()
      const match = candidate.match(baseRegex)
      if (!match) return
      const suffix = match[1] ? parseInt(match[1], 10) : 1
      if (Number.isFinite(suffix) && suffix > maxSuffix) {
        maxSuffix = suffix
      }
    })

    if (maxSuffix <= 0) return trimmedBase
    return `${trimmedBase}${maxSuffix + 1}`
  }

  const handleSetSessionName = async () => {
    if (!sessionName || sessionName.trim().length === 0) {
      setAlertModalConfig({
        title: "Session Name Required",
        message: "Please enter a session name"
      })
      setShowAlertModal(true)
      return
    }

    try {
      const trimmedName = sessionName.trim()
      const nextSessionName = await getNextSessionLogName(trimmedName)
      const now = new Date().toISOString()
      const derivedGameMode = getDerivedGameMode()
      const selectedDifficulty = difficulty

      // Fail fast with a clearer message if Supabase is unreachable / misconfigured.
      const { error: connectivityError } = await supabase
        .from("game_state")
        .select("id")
        .limit(1)
      if (connectivityError) {
        const details = connectivityError.message || "Unknown Supabase connection error"
        console.error("Supabase connectivity check failed:", connectivityError)
        setAlertModalConfig({
          title: "Cannot Reach Database",
          message:
            `Could not connect to Supabase (${details}). ` +
            "Check NEXT_PUBLIC_SUPABASE_URL / key in .env.local, then restart the app. " +
            "If the project was paused or deleted, restore it or create a new one.",
        })
        setShowAlertModal(true)
        return
      }
      
      // Reset game state when starting a new session
      const success = await updateGameState({
        session_name: nextSessionName,
        session_started_at: now,
        session_end_time: null,
        current_round: 1, // Reset to round 1 for new session
        round_ended: false,
        round_start_time: null,
        // Always start from a clean phase (no settled-round markers from an earlier
        // session with the same name) and carry the survey choice into this session.
        game_phase: buildInitialGamePhase({ optedIn: surveyOptIn, email: surveyEmail.trim() }),
      }, nextSessionName)
      
      if (success) {
        await upsertSurveySessionRegistration(nextSessionName, {
          optedIn: surveyOptIn,
          email: surveyEmail.trim(),
        })

        if (typeof window !== "undefined") {
          localStorage.setItem("gameDifficulty", selectedDifficulty)
        }
        router.push(
          `/admin/${derivedGameMode}?session=${encodeURIComponent(nextSessionName)}&difficulty=${encodeURIComponent(selectedDifficulty)}`
        )
      } else {
        setAlertModalConfig({
          title: "Error",
          message:
            "Failed to set session name. Usually this means Supabase write access is blocked (RLS) or the project URL/key is wrong. " +
            "Check the browser console, then verify .env.local and game_state write policies.",
        })
        setShowAlertModal(true)
      }
    } catch (error) {
      console.error("Error setting session name:", error)
      setAlertModalConfig({
        title: "Error",
        message: "Error setting session name. Please try again."
      })
      setShowAlertModal(true)
    }
  }

  const handleSurveyCheckboxChange = (checked: boolean) => {
    setSurveyOptIn(checked)
    if (checked) {
      setShowSurveySetupModal(true)
      return
    }
    setSurveyEmail("")
  }

  // Saved with the session when "Start New Session" is pressed.
  const handleSaveSurveyPreferences = () => {
    setShowSurveySetupModal(false)
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      {/* Header */}
      <header style={{ backgroundColor: '#ffffff', padding: '1rem 2rem', borderBottom: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <Image
            src="/equilibrium-logo.png"
            alt="Equilibrium Logo"
            width={300}
            height={90}
            style={{ objectFit: 'contain' }}
            priority
          />
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: '48rem', marginLeft: 'auto', marginRight: 'auto', padding: '2rem' }}>
        {/* Session Name Input */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '2rem' }}>
          <div style={{ width: '220px' }}>
            <Input
              type="text"
              placeholder="Write Session Name"
              value={sessionName || ""}
              onChange={(e) => setSessionName(e.target.value)}
              style={{
                width: '100%',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '0.5rem',
                padding: '0.6rem 0.85rem',
                fontSize: '0.9rem',
                letterSpacing: '-0.02em',
                height: '42px',
                boxSizing: 'border-box',
                textAlign: 'center'
              }}
              maxLength={100}
              onKeyDown={(e) => {
                if (e.key === "Enter" && sessionName && sessionName.trim().length > 0) {
                  e.preventDefault()
                  handleSetSessionName()
                }
              }}
            />
          </div>
        </div>

        {/* Settings Section */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
          <Card style={{
            width: '50%',
            backgroundColor: '#ffffff',
            borderRadius: '0.5rem',
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
            border: '1px solid #e2e8f0'
          }}>
            <CardContent style={{ padding: '1.5rem' }}>
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', marginBottom: '0.5rem', letterSpacing: '-0.02em' }}>
                Settings
              </h2>
              <p style={{ fontSize: '0.875rem', color: '#64748b', letterSpacing: '-0.02em' }}>
                Configure session setup before starting
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', width: '100%', margin: '0 auto' }}>
              {(
                [
                  { key: "cohortSize", value: cohortSize, setValue: setCohortSize },
                  { key: "sessionLength", value: sessionLength, setValue: setSessionLength },
                  { key: "difficulty", value: difficulty, setValue: setDifficulty },
                ] as const
              ).map(({ key, value, setValue }) => {
                const setting = SETTINGS[key]
                return (
                  <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <div style={{ fontSize: '0.83rem', fontWeight: '600', color: '#334155', letterSpacing: '-0.01em' }}>
                      {setting.label}
                    </div>
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      border: '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      overflow: 'hidden',
                      backgroundColor: '#f8fafc'
                    }}>
                      {setting.options.map((option) => {
                        const isSelected = value === option.id
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => setValue(option.id as never)}
                            onMouseEnter={() => setHoveredInfoKey(`${key}:${option.id}`)}
                            onMouseLeave={() => setHoveredInfoKey(null)}
                            onFocus={() => setHoveredInfoKey(`${key}:${option.id}`)}
                            onBlur={() => setHoveredInfoKey(null)}
                            style={{
                              border: 'none',
                              borderRight: option.id === setting.options[0].id ? '1px solid #e2e8f0' : 'none',
                              padding: '0.62rem 0.55rem',
                              fontSize: '0.84rem',
                              fontWeight: isSelected ? '700' : '500',
                              color: isSelected ? '#ffffff' : '#334155',
                              backgroundColor: isSelected ? '#7c9f2f' : 'transparent',
                              cursor: 'pointer',
                              letterSpacing: '-0.01em',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            {option.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
            <div
              style={{
                marginTop: '0.85rem',
                padding: '0.75rem 0.85rem',
                borderRadius: '0.5rem',
                backgroundColor: '#cbd9ac',
                border: '1px solid #e2e8f0',
                fontSize: '0.8rem',
                lineHeight: 1.5,
                color: '#334155',
                letterSpacing: '-0.01em',
                // Tall enough for the longest text, so the box never changes height.
                // A height change while clicking moved the tick box and the start
                // button away from under the pointer and the click was lost.
                minHeight: '7rem'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                {getHoverInfoLines().map((line, idx) => (
                  <div key={`settings-info-${idx}`}>- {line}</div>
                ))}
              </div>
            </div>
            </CardContent>
          </Card>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.2rem' }}>
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem',
              width: '50%',
              maxWidth: '100%',
              color: '#1f2937',
              fontSize: '0.78rem',
              lineHeight: 1.4,
              letterSpacing: '-0.01em',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={surveyOptIn}
              onChange={(e) => handleSurveyCheckboxChange(e.target.checked)}
              style={{ width: '0.9rem', height: '0.9rem', marginTop: '0.08rem', accentColor: '#0f172a' }}
            />
            <span>
              If you would like to observe the impact of the session, you can opt-in for participating pre and post-game surveys.
            </span>
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '2rem' }}>
          <Button
            type="button"
            onClick={handleSetSessionName}
            disabled={!sessionName || !sessionName.trim() || sessionName.trim().length === 0}
            style={{
              backgroundColor: '#edae49',
              color: '#ffffff',
              border: 'none',
              borderRadius: '0.5rem',
              padding: '0.7rem 1.75rem',
              fontSize: '0.9rem',
              fontWeight: '600',
              cursor: (!sessionName || !sessionName.trim()) ? 'not-allowed' : 'pointer',
              letterSpacing: '-0.02em',
              opacity: (!sessionName || !sessionName.trim()) ? 0.5 : 1,
              width: '220px',
              height: '42px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            Start New Session
          </Button>
        </div>

        {/* Instructor Guidance Button - Bottom */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '3rem', marginBottom: '2rem', gap: '0.7rem' }}>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button
            type="button"
            onClick={() => router.push("/admin/instructions?from=lobby")}
            style={{
              backgroundColor: '#0f172a',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.75rem 1.5rem',
              borderRadius: '0.5rem',
              fontSize: '0.875rem',
              fontWeight: '500',
              cursor: 'pointer',
              border: 'none',
              whiteSpace: 'nowrap',
              letterSpacing: '-0.02em',
              width: '210px',
              justifyContent: 'center'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#1e293b'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#0f172a'
            }}
          >
            <FileText className="h-4 w-4" style={{ width: '1rem', height: '1rem' }} />
            Instructor Guidance
          </Button>
          </div>
          <div style={{ width: '100%', maxWidth: '420px', marginTop: '0.1rem' }}>
            <div style={{ position: 'relative', width: '100%', paddingTop: '56.25%', borderRadius: '0.55rem', overflow: 'hidden', border: '1px solid #e2e8f0', boxShadow: '0 4px 10px rgba(15, 23, 42, 0.08)' }}>
              <iframe
                src={INTRO_VIDEO_EMBED_LINK}
                title="What is Equilibrium? Intro video"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none' }}
              />
            </div>
          </div>
        </div>
      </main>

      {/* Alert Modal */}
      {showAlertModal && alertModalConfig && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'fit-content', minWidth: '400px', maxWidth: '500px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            <CardHeader style={{ padding: '0 0 12px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle className="h-5 w-5" style={{ color: '#f59e0b', width: '1.25rem', height: '1.25rem' }} />
                <CardTitle style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>
                  {alertModalConfig.title}
                </CardTitle>
              </div>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <p style={{ fontSize: '0.875rem', color: '#374151', letterSpacing: '-0.02em', lineHeight: '1.75', whiteSpace: 'pre-line', margin: 0 }}>
                {alertModalConfig.message}
              </p>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                onClick={() => {
                  setShowAlertModal(false)
                  setAlertModalConfig(null)
                }}
                style={{ backgroundColor: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: '500', cursor: 'pointer' }}
              >
                OK
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {showSurveySetupModal && (
        <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <Card className="bg-white shadow-xl relative" style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', width: 'fit-content', minWidth: '420px', maxWidth: '560px', border: '1px solid #e5e7eb', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', zIndex: 10000, position: 'relative', padding: '16px' }}>
            <CardHeader style={{ padding: '0 0 12px 0', textAlign: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.45rem' }}>
                <ImpactSurveyHeaderIcon size={42} />
                <CardTitle style={{ fontWeight: '600', color: '#111827', fontSize: '1.25rem', marginBottom: '4px', letterSpacing: '-0.02em' }}>
                  Impact Survey
                </CardTitle>
              </div>
            </CardHeader>
            <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0' }}></div>
            <CardContent style={{ padding: '0' }}>
              <p style={{ margin: '0 0 0.9rem 0', color: '#374151', fontSize: '0.875rem', lineHeight: '1.65', letterSpacing: '-0.02em' }}>
                Ask teams to scan this pre-game survey QR code. You can optionally add an email address to receive data.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.9rem' }}>
                <QRCodeSVG value={PRE_SURVEY_LINK} size={180} level="H" includeMargin={true} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', gap: '0.45rem' }}>
                <label
                  htmlFor="survey-setup-email"
                  style={{
                    display: 'block',
                    marginBottom: 0,
                    color: '#334155',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    letterSpacing: '-0.02em',
                    textAlign: 'center',
                    maxWidth: '20rem',
                  }}
                >
                  Email for receiving survey data (optional)
                </label>
                <Input
                  id="survey-setup-email"
                  type="email"
                  placeholder="name@example.com"
                  value={surveyEmail}
                  onChange={(e) => setSurveyEmail(e.target.value)}
                  className="max-w-md rounded-lg"
                  style={{ borderRadius: '0.5rem', maxWidth: '20rem', width: '100%', border: '1px solid #e2e8f0', height: '2.25rem' }}
                />
              </div>
            </CardContent>
            <CardFooter style={{ padding: '16px 0 0 0', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <Button
                variant="outline"
                onClick={() => setShowSurveySetupModal(false)}
                disabled={savingSurvey}
                style={{
                  backgroundColor: '#ffffff',
                  color: '#374151',
                  border: '1px solid #e2e8f0',
                  borderRadius: '0.5rem',
                  width: '96px',
                  minHeight: '36px',
                  fontSize: '0.875rem',
                  fontWeight: '500',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                Close
              </Button>
              <Button
                onClick={handleSaveSurveyPreferences}
                disabled={savingSurvey}
                style={{
                  backgroundColor: '#0f172a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '0.5rem',
                  width: '96px',
                  minHeight: '36px',
                  fontSize: '0.875rem',
                  fontWeight: '500',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                {savingSurvey ? "Saving..." : "Save"}
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}
    </div>
  )
}

export default function AdminLobbyPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div style={{ color: "#475569", fontSize: "0.9rem", letterSpacing: "-0.01em" }}>Loading admin lobby...</div>
        </div>
      }
    >
      <AdminLobbyPageContent />
    </Suspense>
  )
}
