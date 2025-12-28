# Multiplayer Game Setup Guide

## Database Setup

1. **Run the SQL Schema**
   - Go to your Supabase project dashboard
   - Navigate to SQL Editor
   - Copy and paste the contents of `lib/db-schema.sql`
   - Run the SQL to create all necessary tables

2. **Verify Tables Created**
   - You should see these tables:
     - `teams` - Stores team information and stats
     - `team_investments` - Tracks purchased investments
     - `team_bids` - Stores submitted bids
     - `team_won_orders` - Records won orders
     - `game_state` - Tracks overall game state

## How It Works

### Lobby System
- Teams visit `/lobby` to join
- They enter their team name and select a slot (1-10)
- Default team names: Alpha, Beta, Gamma, Delta, Epsilon, Zeta, Eta, Theta, Iota, Kappa
- Team data is stored in Supabase

### Game Flow
1. **Team Joins** → Creates team record in Supabase
2. **Purchase Investments** → Saved to `team_investments`, stats updated in `teams`
3. **Submit Bids** → Saved to `team_bids` table
4. **End Round** → Calculates winners across all teams, updates credits
5. **Next Round** → Advances round number, adds base income

### Data Persistence
- All team actions are saved to Supabase in real-time
- Game state syncs every 3 seconds
- Teams can refresh and continue where they left off

## Features

✅ **10 Team Slots** - Up to 10 teams can play simultaneously
✅ **Team Identification** - Teams can set custom names
✅ **Real-time Sync** - Game state updates automatically
✅ **Multiplayer Bidding** - Winner calculation considers all teams
✅ **Persistent Data** - All progress saved to Supabase

## Testing

1. Open multiple browser windows/incognito tabs
2. Join as different teams from each window
3. Make investments and submit bids
4. Verify data appears in Supabase tables
5. Test round progression and winner calculation

