export type MarketOpportunity = {
  id: number;
  name: string;
  revenue: number;
  description: string;
  requirements: string[];
  minBid: number;
};

export type StrategicInvestment = {
  id: number;
  name: string;
  cost: number;
  benefits: string[];
};

export const marketOpportunities: MarketOpportunity[] = [
  {
    id: 1,
    name: 'Sustainable Textile Order',
    revenue: 15,
    description:
      'A major retailer is seeking sustainable cotton suppliers for their new eco-friendly clothing line.',
    requirements: ['Min Eco: 5', 'Min Env: 3'],
    minBid: 12
  },
  {
    id: 2,
    name: 'Green Logistics Contract',
    revenue: 22,
    description: 'Government contract for carbon-neutral shipping solutions across the eastern region.',
    requirements: ['Min Env: 6', 'Requires: A1'],
    minBid: 18
  },
  {
    id: 3,
    name: 'Fair Trade Partnership',
    revenue: 18,
    description: 'Partner with international fair trade organization for ethically sourced materials.',
    requirements: ['Min Soc: 4', 'Min Eco: 2'],
    minBid: 14
  },
  {
    id: 4,
    name: 'Recycled Materials Supply',
    revenue: 12,
    description: 'Supply recycled packaging materials to a growing e-commerce platform.',
    requirements: ['Min Eco: 3'],
    minBid: 8
  }
];

export const strategicInvestments: StrategicInvestment[] = [
  {
    id: 1,
    name: 'Solar Panel Installation',
    cost: 16,
    benefits: ['+2 Eco', '+2 Env']
  },
  {
    id: 2,
    name: 'Worker Training Program',
    cost: 10,
    benefits: ['+3 Soc', '+1 Eco']
  },
  {
    id: 3,
    name: 'Water Recycling System',
    cost: 14,
    benefits: ['+4 Env', '+1 Eco']
  },
  {
    id: 4,
    name: 'Community Partnership Initiative',
    cost: 8,
    benefits: ['+3 Soc']
  }
];

