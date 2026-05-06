import scenariosData from "@/data/scenarios.json"

export default function ScenariosPreviewPage() {
  const scenarios = Array.isArray(scenariosData) ? scenariosData : []

  return (
    <main style={{ minHeight: "100vh", backgroundColor: "#f8fafc", padding: "1.25rem" }}>
      <div style={{ maxWidth: "980px", margin: "0 auto" }}>
        <h1 style={{ margin: 0, fontSize: "1.6rem", fontWeight: 700, color: "#0f172a" }}>Scenario Boxes Preview</h1>
        <p style={{ marginTop: "0.5rem", marginBottom: "1rem", color: "#475569", lineHeight: 1.5 }}>
          This page shows all scenario headlines and briefing texts as they appear in-game.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
          {scenarios.map((scenario: any) => (
            <section
              key={String(scenario.id)}
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "0.6rem",
                padding: "0.9rem 1rem",
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.45rem", marginBottom: "0.45rem" }}>
                <span style={{ fontSize: "0.78rem", color: "#334155", backgroundColor: "#e2e8f0", borderRadius: "9999px", padding: "0.16rem 0.56rem" }}>
                  {String(scenario.id).toUpperCase()}
                </span>
                <span style={{ fontSize: "0.78rem", color: "#334155", backgroundColor: "#e2e8f0", borderRadius: "9999px", padding: "0.16rem 0.56rem" }}>
                  Round {scenario.round}
                </span>
                {scenario.roundLong ? (
                  <span style={{ fontSize: "0.78rem", color: "#334155", backgroundColor: "#e2e8f0", borderRadius: "9999px", padding: "0.16rem 0.56rem" }}>
                    Long round {scenario.roundLong}
                  </span>
                ) : null}
              </div>
              <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 700, color: "#111827" }}>{scenario.headline}</h2>
              <p style={{ marginTop: "0.25rem", marginBottom: "0.45rem", color: "#334155", fontWeight: 600 }}>{scenario.name}</p>
              <p style={{ margin: 0, whiteSpace: "pre-line", color: "#475569", lineHeight: 1.55 }}>{scenario.briefing}</p>
            </section>
          ))}
        </div>
      </div>
    </main>
  )
}
