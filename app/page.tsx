import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ArrowRight, Globe, Settings } from "lucide-react"

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-white p-4">
      <div className="max-w-2xl text-center space-y-8">
        
        {/* Icon & Title */}
        <div className="flex justify-center mb-6">
          <div className="bg-emerald-500/10 p-4 rounded-full">
            <Globe className="w-16 h-16 text-emerald-500" />
          </div>
        </div>
        
        <h1 className="text-5xl font-extrabold tracking-tight lg:text-6xl">
          Sustainable Apparel <span className="text-emerald-500">Game</span>
        </h1>
        
        <p className="text-xl text-slate-400">
          The Executive Edition. Manage your supply chain, balance profitability with sustainability, and compete for the future of fashion.
        </p>

        {/* Start Button */}
        <div className="pt-4 space-y-4">
          <Link href="/lobby">
            <Button size="lg" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-6 px-8 text-lg rounded-full shadow-lg transition-all hover:scale-105">
              Join Game <ArrowRight className="ml-2 w-5 h-5" />
            </Button>
          </Link>
          <div>
            <Link href="/admin">
              <Button variant="outline" size="sm" className="text-slate-400 border-slate-700 hover:bg-slate-800">
                <Settings className="mr-2 h-4 w-4" />
                Admin Control Room
              </Button>
            </Link>
          </div>
        </div>

        {/* Footer Stats */}
        <div className="grid grid-cols-3 gap-8 pt-12 border-t border-slate-800 mt-12">
          <div>
            <div className="text-3xl font-bold text-white">6</div>
            <div className="text-sm text-slate-500 uppercase tracking-wider">Rounds</div>
          </div>
          <div>
            <div className="text-3xl font-bold text-white">3</div>
            <div className="text-sm text-slate-500 uppercase tracking-wider">Metrics</div>
          </div>
          <div>
            <div className="text-3xl font-bold text-white">1</div>
            <div className="text-sm text-slate-500 uppercase tracking-wider">Winner</div>
          </div>
        </div>

      </div>
    </div>
  )
}