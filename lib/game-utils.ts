// Game utility functions

export type Order = {
  id: string;
  round: number;
  name: string;
  description: string;
  revenue: number;
  requirement_type: string;
  requirement_value: string | number;
  min_bid: number;
};

export type Investment = {
  id: string;
  name: string;
  tier: number;
  cost: number;
  eco_points: number;
  env_points: number;
  soc_points: number;
  prereq: string | null;
};

export type Bid = {
  orderId: string;
  bidAmount: number;
  teamId?: string; // Add team ID to track which team made the bid
  teamStats: {
    eco: number;
    env: number;
    soc: number;
  };
};

// Parse investment benefits from string format like "+2 Eco" or "+3 Soc"
export function parseInvestmentBenefits(benefit: string): { eco: number; env: number; soc: number } {
  const eco = benefit.match(/\+(\d+)\s*Eco/i)?.[1] || "0";
  const env = benefit.match(/\+(\d+)\s*Env/i)?.[1] || "0";
  const soc = benefit.match(/\+(\d+)\s*Soc/i)?.[1] || "0";
  return {
    eco: parseInt(eco),
    env: parseInt(env),
    soc: parseInt(soc),
  };
}

// Check if a bid is eligible (meets requirements and minimum bid)
export function isBidEligible(order: Order, bidAmount: number, teamStats: { eco: number; env: number; soc: number }): boolean {
  // Must bid at least equal to minimum bid amount (accepts equal or greater)
  if (bidAmount < order.min_bid) {
    return false;
  }

  // Handle special requirement values
  const reqValueStr = typeof order.requirement_value === "string" 
    ? order.requirement_value.toUpperCase()
    : order.requirement_value.toString();
  
  // Must meet requirement thresholds
  if (order.requirement_type === "eco_points") {
    if (reqValueStr === "MAX") {
      // For MAX requirements, any team can bid (winner determined by highest stat)
      return true;
    }
    const reqValue = parseFloat(reqValueStr);
    return !isNaN(reqValue) && teamStats.eco >= reqValue;
  } else if (order.requirement_type === "env_points") {
    if (reqValueStr === "MAX") {
      // For MAX requirements, any team can bid (winner determined by highest stat)
      return true;
    }
    const reqValue = parseFloat(reqValueStr);
    return !isNaN(reqValue) && teamStats.env >= reqValue;
  } else if (order.requirement_type === "soc_points") {
    if (reqValueStr === "MAX") {
      // For MAX requirements, any team can bid (winner determined by highest stat)
      return true;
    }
    const reqValue = parseFloat(reqValueStr);
    return !isNaN(reqValue) && teamStats.soc >= reqValue;
  }
  
  // min_investments or other types - only need to meet minimum bid
  return true;
}

// Calculate winner for an order based on bidding rules
// Priority: 1) Lowest bid, 2) Highest requirement stat, 3) Highest total points, 4) Random
// If prioritizationType is provided, teams with higher scores in that category get priority after step 1
export function calculateOrderWinner(order: Order, bids: Bid[], prioritizationType?: "eco_points" | "env_points" | "soc_points"): Bid | null {
  if (bids.length === 0) return null;

  // Filter eligible bids (meet requirements AND bid over minimum)
  const eligibleBids = bids.filter((bid) => {
    return isBidEligible(order, bid.bidAmount, bid.teamStats);
  });

  if (eligibleBids.length === 0) return null;

  // Step 1: Find lowest bid
  const lowestBidAmount = Math.min(...eligibleBids.map((b) => b.bidAmount));
  let lowestBids = eligibleBids.filter((b) => b.bidAmount === lowestBidAmount);

  // If prioritization is active, prioritize teams with higher scores in that category
  if (prioritizationType && lowestBids.length > 1) {
    let prioritizedBids = lowestBids;
    
    if (prioritizationType === "eco_points") {
      const maxEco = Math.max(...prioritizedBids.map(b => b.teamStats.eco));
      prioritizedBids = prioritizedBids.filter(b => b.teamStats.eco === maxEco);
    } else if (prioritizationType === "env_points") {
      const maxEnv = Math.max(...prioritizedBids.map(b => b.teamStats.env));
      prioritizedBids = prioritizedBids.filter(b => b.teamStats.env === maxEnv);
    } else if (prioritizationType === "soc_points") {
      const maxSoc = Math.max(...prioritizedBids.map(b => b.teamStats.soc));
      prioritizedBids = prioritizedBids.filter(b => b.teamStats.soc === maxSoc);
    }
    
    // If prioritization breaks the tie, return the winner
    if (prioritizedBids.length === 1) {
      return prioritizedBids[0];
    }
    // If still tied after prioritization, continue with normal tie-breaker logic
    // Update lowestBids to the prioritized subset
    lowestBids = prioritizedBids;
  }

  // If only one lowest bid, they win
  if (lowestBids.length === 1) {
    return lowestBids[0];
  }

  // Step 2: If tie, highest stat in requirement category wins
  const reqValueStr = typeof order.requirement_value === "string" 
    ? order.requirement_value.toUpperCase()
    : order.requirement_value.toString();
  
  let tiedBids = lowestBids;
  
  if (order.requirement_type === "eco_points") {
    const maxEco = Math.max(...tiedBids.map(b => b.teamStats.eco));
    tiedBids = tiedBids.filter(b => b.teamStats.eco === maxEco);
  } else if (order.requirement_type === "env_points") {
    const maxEnv = Math.max(...tiedBids.map(b => b.teamStats.env));
    tiedBids = tiedBids.filter(b => b.teamStats.env === maxEnv);
  } else if (order.requirement_type === "soc_points") {
    const maxSoc = Math.max(...tiedBids.map(b => b.teamStats.soc));
    tiedBids = tiedBids.filter(b => b.teamStats.soc === maxSoc);
  }
  
  // For "MAX" requirements, we already filtered by highest stat above
  // If requirement is "MAX", all eligible bidders are considered, winner is highest stat

  // If only one after requirement stat check, they win
  if (tiedBids.length === 1) {
    return tiedBids[0];
  }

  // Step 3: If still tie, highest total (eco+env+soc) wins
  const maxTotal = Math.max(...tiedBids.map(b => b.teamStats.eco + b.teamStats.env + b.teamStats.soc));
  tiedBids = tiedBids.filter(b => 
    (b.teamStats.eco + b.teamStats.env + b.teamStats.soc) === maxTotal
  );

  // If only one after total points check, they win
  if (tiedBids.length === 1) {
    return tiedBids[0];
  }

  // Step 4: If still tie, random selection
  const randomIndex = Math.floor(Math.random() * tiedBids.length);
  return tiedBids[randomIndex];
}

// Get requirement display string
export function getRequirementDisplay(order: Order): string {
  if (order.requirement_type === "min_investments") {
    return "No requirements";
  }
  
  const reqValue = typeof order.requirement_value === "string" 
    ? order.requirement_value 
    : order.requirement_value.toString();
  
  if (order.requirement_type === "eco_points") {
    return `Min Eco: ${reqValue}`;
  } else if (order.requirement_type === "env_points") {
    return `Min Env: ${reqValue}`;
  } else if (order.requirement_type === "soc_points") {
    return `Min Soc: ${reqValue}`;
  }
  
  return `Requires: ${reqValue}`;
}

