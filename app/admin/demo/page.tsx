"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Leaf, Users, Coins, ArrowLeft, Trophy } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import type { Order, Investment } from "@/lib/game-utils"
import { getRequirementDisplay } from "@/lib/game-utils"
import ordersData from "@/data/orders.json"
import investmentsData from "@/data/investments.json"
import { shouldShowInvestment } from "@/lib/game-mode-utils"

export default function AdminDemoPage() {
  const router = useRouter()

  const [activeTab, setActiveTab] = useState("investments")
  const [credits, setCredits] = useState(20)
  const [ecoPoints, setEcoPoints] = useState(0)
  const [envPoints, setEnvPoints] = useState(0)
  const [socPoints, setSocPoints] = useState(0)
  const [purchasedInvestments, setPurchasedInvestments] = useState<Set<string>>(new Set())
  const [bidInputs, setBidInputs] = useState<Record<string, string>>({})
  const [submittedBids, setSubmittedBids] = useState<Record<string, number>>({})
  const [demoMessage, setDemoMessage] = useState<string | null>(null)

  const demoRound = 1
  const demoGameMode = "executive"
  const hasAnyBid = Object.keys(submittedBids).length > 0

  const availableInvestments = useMemo(() => {
    return (investmentsData as Investment[]).filter((inv) => shouldShowInvestment(inv, demoRound, demoGameMode))
  }, [])

  const currentRoundOrders = useMemo(() => {
    return (ordersData as Order[])
      .filter((order) => !order.id.startsWith("P") && order.round === demoRound)
      .slice(0, 4)
  }, [])

  const resetDemo = () => {
    setCredits(20)
    setEcoPoints(0)
    setEnvPoints(0)
    setSocPoints(0)
    setPurchasedInvestments(new Set())
    setBidInputs({})
    setSubmittedBids({})
    setDemoMessage("Demo reset to default values.")
    setTimeout(() => setDemoMessage(null), 1800)
  }

  const handleToggleInvestment = (investment: Investment) => {
    const alreadyPurchased = purchasedInvestments.has(investment.id)
    if (!alreadyPurchased && credits < investment.cost) {
      setDemoMessage("Not enough credits for this demo purchase.")
      setTimeout(() => setDemoMessage(null), 1800)
      return
    }

    if (alreadyPurchased) {
      const next = new Set(purchasedInvestments)
      next.delete(investment.id)
      setPurchasedInvestments(next)
      setCredits((prev) => prev + investment.cost)
      setEcoPoints((prev) => Math.max(0, prev - investment.eco_points))
      setEnvPoints((prev) => Math.max(0, prev - investment.env_points))
      setSocPoints((prev) => Math.max(0, prev - investment.soc_points))
      return
    }

    setPurchasedInvestments((prev) => new Set(prev).add(investment.id))
    setCredits((prev) => prev - investment.cost)
    setEcoPoints((prev) => prev + investment.eco_points)
    setEnvPoints((prev) => prev + investment.env_points)
    setSocPoints((prev) => prev + investment.soc_points)
  }

  const handleSubmitBid = (order: Order) => {
    const rawValue = bidInputs[order.id] || ""
    const bid = Number(rawValue)
    const minBid = Math.ceil(order.min_bid)

    if (!rawValue || Number.isNaN(bid)) {
      setDemoMessage("Enter a bid amount first.")
      setTimeout(() => setDemoMessage(null), 1800)
      return
    }
    if (bid < minBid) {
      setDemoMessage(`Bid must be at least ${minBid} Cr.`)
      setTimeout(() => setDemoMessage(null), 1800)
      return
    }
    if (hasAnyBid && !submittedBids[order.id]) {
      setDemoMessage("Only one bid per round in this demo.")
      setTimeout(() => setDemoMessage(null), 1800)
      return
    }

    setSubmittedBids({ [order.id]: bid })
    setDemoMessage("Demo bid submitted.")
    setTimeout(() => setDemoMessage(null), 1800)
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc" }}>
      <header style={{ backgroundColor: "#ffffff", borderBottom: "1px solid #e2e8f0", padding: "1rem 1.25rem" }}>
        <div style={{ maxWidth: "1200px", margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <Image src="/equilibrium-logo-small.png" alt="Equilibrium Logo" width={34} height={34} style={{ objectFit: "contain" }} />
            <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "#0f172a", letterSpacing: "-0.02em" }}>Demo Dashboard</div>
            <Badge style={{ backgroundColor: "#0f172a", color: "#fff" }}>Round {demoRound} of 8</Badge>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <Badge style={{ backgroundColor: "#fef3c7", color: "#92400e", display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Coins className="h-4 w-4" /> Credits: {credits}
            </Badge>
            <Badge style={{ backgroundColor: "#fefce8", color: "#a16207", display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Trophy className="h-4 w-4" /> Eco: {ecoPoints}
            </Badge>
            <Badge style={{ backgroundColor: "#ecfdf5", color: "#047857", display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Leaf className="h-4 w-4" /> Env: {envPoints}
            </Badge>
            <Badge style={{ backgroundColor: "#fff7ed", color: "#c2410c", display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Users className="h-4 w-4" /> Soc: {socPoints}
            </Badge>
            <Button variant="outline" onClick={resetDemo}>Reset Demo</Button>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: "1200px", margin: "0 auto", padding: "1.25rem" }}>
        {demoMessage && (
          <div style={{ marginBottom: "0.75rem", color: "#475569", fontSize: "0.875rem", fontWeight: 500 }}>
            {demoMessage}
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList style={{ marginBottom: "1rem" }}>
            <TabsTrigger value="investments">Strategic Investments</TabsTrigger>
            <TabsTrigger value="opportunities">Market Opportunities</TabsTrigger>
          </TabsList>

          <TabsContent value="investments">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: "1rem" }}>
              {availableInvestments.map((investment) => {
                const purchased = purchasedInvestments.has(investment.id)
                const blocked = !purchased && credits < investment.cost
                return (
                  <Card key={investment.id} style={{ border: `4px solid ${(investment as any).color || "#e2e8f0"}` }}>
                    <CardContent style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem", minHeight: "185px" }}>
                      <div style={{ fontWeight: 600, color: "#1e293b", textAlign: "center" }}>{investment.id}. {investment.name}</div>
                      <div style={{ color: "#64748b", textAlign: "center", fontWeight: 500 }}>{investment.cost} Cr</div>
                      <div style={{ display: "flex", justifyContent: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                        {investment.eco_points > 0 && <Badge style={{ backgroundColor: "#fef9c3", color: "#a16207" }}>+{investment.eco_points} Eco</Badge>}
                        {investment.env_points > 0 && <Badge style={{ backgroundColor: "#ecfdf5", color: "#047857" }}>+{investment.env_points} Env</Badge>}
                        {investment.soc_points > 0 && <Badge style={{ backgroundColor: "#fff7ed", color: "#c2410c" }}>+{investment.soc_points} Soc</Badge>}
                      </div>
                      <div style={{ marginTop: "auto", display: "flex", justifyContent: "center" }}>
                        <Button
                          onClick={() => handleToggleInvestment(investment)}
                          disabled={blocked}
                          style={{
                            backgroundColor: purchased ? "#059669" : "#ffffff",
                            color: purchased ? "#ffffff" : (blocked ? "#6b7280" : "#059669"),
                            border: purchased ? "none" : "1px solid #059669",
                          }}
                        >
                          {purchased ? "Purchased" : "Purchase"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </TabsContent>

          <TabsContent value="opportunities">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: "1rem" }}>
              {currentRoundOrders.map((order) => {
                const hasBid = submittedBids[order.id] !== undefined
                const disabled = hasAnyBid && !hasBid
                return (
                  <Card key={order.id} style={{ border: hasBid ? "1px solid #3b82f6" : "1px solid #e2e8f0" }}>
                    <CardHeader style={{ padding: "1rem 1rem 0.75rem 1rem" }}>
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "0.5rem" }}>
                        <CardTitle style={{ fontSize: "1.05rem" }}>{order.id}. {order.name}</CardTitle>
                        <Badge style={{ backgroundColor: "#d1fae5", color: "#047857" }}>{order.revenue} Cr</Badge>
                      </div>
                    </CardHeader>
                    <CardContent style={{ padding: "0 1rem 1rem 1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                      <CardDescription style={{ minHeight: "42px" }}>{order.description}</CardDescription>
                      <div>
                        <div style={{ fontSize: "0.875rem", fontWeight: 500, marginBottom: "0.45rem" }}>Requirements</div>
                        <Badge variant="outline">{getRequirementDisplay(order)}</Badge>
                      </div>
                      {hasBid && <Badge style={{ backgroundColor: "#2563eb", color: "#ffffff", width: "fit-content" }}>Bid Submitted: {submittedBids[order.id]} Cr</Badge>}
                    </CardContent>
                    <CardFooter style={{ display: "flex", alignItems: "center", gap: "0.5rem", borderTop: "1px solid #f1f5f9", padding: "1rem" }}>
                      <span style={{ fontSize: "0.875rem", color: "#64748b", whiteSpace: "nowrap" }}>Min Bid: {Math.ceil(order.min_bid)} Cr</span>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginLeft: "auto" }}>
                        <Input
                          type="number"
                          placeholder="Bid"
                          value={bidInputs[order.id] || ""}
                          onChange={(e) => setBidInputs((prev) => ({ ...prev, [order.id]: e.target.value }))}
                          disabled={disabled || hasBid}
                          style={{ width: "6rem" }}
                        />
                        <Button
                          onClick={() => handleSubmitBid(order)}
                          disabled={disabled || hasBid}
                          style={{ backgroundColor: disabled || hasBid ? "#9ca3af" : "#059669", color: "#ffffff", whiteSpace: "nowrap" }}
                        >
                          {hasBid ? "Bid Submitted" : "Submit Bid"}
                        </Button>
                      </div>
                    </CardFooter>
                  </Card>
                )
              })}
            </div>
          </TabsContent>
        </Tabs>
      </main>

      <div style={{ position: "fixed", left: "1rem", bottom: "1rem", zIndex: 20 }}>
        <Button
          onClick={() => router.push("/admin/lobby")}
          style={{ backgroundColor: "#0f172a", color: "#ffffff", display: "flex", alignItems: "center", gap: "0.4rem" }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Main Screen
        </Button>
      </div>
    </div>
  )
}

