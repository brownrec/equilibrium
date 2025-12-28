# Apparel Sustainability Game

A multiplayer web-based game for teaching sustainable supply chain management in the apparel industry.

## Features

- **Multiplayer Game Sessions**: Teams compete in real-time rounds
- **Admin Control Room**: Manage sessions, rounds, and view analytics
- **Player Dashboard**: Teams make decisions on investments, orders, and bidding
- **Game Modes**: Executive, Educative, Champions League, and Executive Series
- **Scenario-Based Learning**: External pressures and institutional forces
- **Comprehensive Debrief**: Analytics and scenario-based analysis

## Tech Stack

- **Frontend**: Next.js 14, React, TypeScript
- **Styling**: Tailwind CSS
- **Backend**: Supabase (PostgreSQL database)
- **Charts**: Recharts
- **Deployment**: Vercel

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- A Supabase account and project

### Installation

1. Clone the repository:
```bash
git clone https://github.com/YOUR_USERNAME/sustainable-apparel-game.git
cd sustainable-apparel-game
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables:
```bash
cp .env.example .env.local
```

Edit `.env.local` and add your Supabase credentials:
- `NEXT_PUBLIC_SUPABASE_URL` - Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Your Supabase anonymous key

4. Set up the database:
- Go to your Supabase project SQL Editor
- Run the SQL scripts in the `lib/` folder (start with `db-schema.sql`)

5. Run the development server:
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for detailed deployment instructions to Vercel.

## Project Structure

```
├── app/                    # Next.js app directory
│   ├── admin/             # Admin pages
│   ├── dashboard/            # Player dashboard
│   └── lobby/            # Game lobby
├── components/           # React components
│   ├── debrief/         # Debrief analysis components
│   └── ui/              # UI components
├── lib/                  # Utilities and database operations
├── public/               # Static assets
└── data/                 # Game data (orders, scenarios, investments)
```

## License

[Add your license here]

