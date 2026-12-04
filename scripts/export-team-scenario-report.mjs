import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();
dotenv.config({ path: ".env.local" });

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error(
    "Missing Supabase credentials. Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY " +
      "(or NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY)."
  );
  process.exit(1);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ROLE_KEYS = ["control", "coercive", "mimetic", "publicGoods", "rewardPooling"];
const ROUND_COUNT = 8;

function parseArgs(argv) {
  const result = {
    sessionName: null,
    out: null,
    mode: "best-effort",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--session-name" && argv[i + 1]) {
      result.sessionName = String(argv[i + 1]).trim();
      i += 1;
      continue;
    }
    if (token === "--out" && argv[i + 1]) {
      result.out = path.resolve(process.cwd(), argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--mode" && argv[i + 1]) {
      const mode = String(argv[i + 1]).trim().toLowerCase();
      if (mode === "recorded" || mode === "best-effort") {
        result.mode = mode;
      }
      i += 1;
      continue;
    }
  }

  if (!result.out) {
    const fileName =
      result.mode === "recorded" ? "team-scenario-report-recorded.csv" : "team-scenario-report-best-effort.csv";
    result.out = path.resolve(__dirname, "..", "exports", fileName);
  }

  return result;
}

function normalizeStrategyInput(rawProfile) {
  const profile = String(rawProfile || "").trim().toLowerCase();
  if (!profile) return null;
  if (profile === "sust" || profile.includes("sust") || profile.includes("sustain")) return "sust";
  if (profile === "balanced" || profile.includes("balanc") || profile === "bal") return "balanced";
  if (profile === "eco" || profile.includes("eco") || profile.includes("econom") || profile.includes("environmentalist")) {
    return "eco";
  }
  return null;
}

function extractStrategyFromSessionNotes(rawNotes) {
  const notes = String(rawNotes || "").trim();
  if (!notes) return null;

  if (notes.startsWith("{")) {
    try {
      const parsed = JSON.parse(notes);
      const fromJson = normalizeStrategyInput(parsed?.strategy_profile || parsed?.strategy || parsed?.dominance);
      if (fromJson) return fromJson;
    } catch {
      // fall through to regex marker
    }
  }

  const lowerNotes = notes.toLowerCase();
  const markerMatch = lowerNotes.match(/strategy(?:_profile)?\s*[:=]\s*(eco|sust|sustainable|balanced|bal)/);
  if (!markerMatch) return null;
  return normalizeStrategyInput(markerMatch[1]);
}

function getTeamStrategyProfile(team) {
  const persisted = normalizeStrategyInput(team.strategy_profile);
  if (persisted) return persisted;
  return extractStrategyFromSessionNotes(team.session_notes);
}

function teamDominanceFromPoints(team) {
  const eco = Number(team.eco_points || 0);
  const env = Number(team.env_points || 0);
  const soc = Number(team.soc_points || 0);
  if (eco >= env && eco >= soc) return "eco";
  if (env + soc > eco) return "sust";
  return "balanced";
}

function teamDominanceFromProfileOrPoints(team) {
  const profile = getTeamStrategyProfile(team);
  if (profile) return profile;
  return teamDominanceFromPoints(team);
}

function hashSeed(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRng(seedText) {
  let state = hashSeed(seedText) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function shuffleWithRng(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function getBalancedScenarioRoleAssignments(gameMode, sessionName, universe, sortedTeams) {
  const byStrategy = { eco: [], sust: [], balanced: [] };
  sortedTeams.forEach((team, idx) => {
    const teamNumber = idx + 1;
    const strategy = teamDominanceFromProfileOrPoints(team);
    byStrategy[strategy].push(teamNumber);
  });

  const seed = `${gameMode || ""}|${sessionName || "no-session"}|${universe || "all"}|${sortedTeams
    .map((t) => t.id)
    .join(",")}`;
  const random = createSeededRng(seed);

  const roleBuckets = {
    control: [],
    coercive: [],
    mimetic: [],
    publicGoods: [],
    rewardPooling: [],
  };

  const eligibleTeams = shuffleWithRng([...byStrategy.eco, ...byStrategy.balanced], random);
  const roleOrder = shuffleWithRng(ROLE_KEYS, random);

  eligibleTeams.forEach((teamNumber, index) => {
    const role = roleOrder[index % roleOrder.length];
    roleBuckets[role].push(teamNumber);
  });

  ROLE_KEYS.forEach((role) => {
    roleBuckets[role] = shuffleWithRng(roleBuckets[role], random);
  });

  return roleBuckets;
}

async function fetchAllTeams(sessionNameFilter) {
  const rows = [];
  const pageSize = 1000;
  let from = 0;
  let includeStrategyProfile = true;

  while (true) {
    let query = supabase
      .from("teams")
      .select(
        includeStrategyProfile
          ? "id, team_name, session_name, game_mode, universe, strategy_profile, session_notes, eco_points, env_points, soc_points, current_round, created_at"
          : "id, team_name, session_name, game_mode, universe, session_notes, eco_points, env_points, soc_points, current_round, created_at"
      )
      .not("session_name", "is", null)
      .order("created_at", { ascending: true })
      .range(from, from + pageSize - 1);

    if (sessionNameFilter) {
      query = query.eq("session_name", sessionNameFilter);
    }

    const { data, error } = await query;
    if (error) {
      const details = `${error.code || ""} ${error.message || ""} ${error.details || ""}`.toLowerCase();
      const missingStrategyProfileColumn =
        includeStrategyProfile &&
        (error.code === "42703" || error.code === "PGRST204") &&
        details.includes("strategy_profile") &&
        (details.includes("column") || details.includes("schema cache") || details.includes("could not find"));

      if (missingStrategyProfileColumn) {
        includeStrategyProfile = false;
        from = 0;
        rows.length = 0;
        continue;
      }
      throw new Error(`Failed to load teams: ${error.message}`);
    }
    if (!data || data.length === 0) break;

    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return rows;
}

function chunk(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function fetchRoundStatsByTeam(teamIds) {
  const map = new Map();
  const idChunks = chunk(teamIds, 200);

  for (const idChunk of idChunks) {
    const { data, error } = await supabase
      .from("team_round_stats")
      .select("team_id, round, eco_points, env_points, soc_points")
      .in("team_id", idChunk);

    if (error) {
      throw new Error(`Failed to load team_round_stats: ${error.message}`);
    }

    (data || []).forEach((row) => {
      const teamId = String(row.team_id);
      const round = Number(row.round);
      if (!Number.isFinite(round)) return;

      if (!map.has(teamId)) map.set(teamId, new Map());
      map.get(teamId).set(round, {
        eco_points: Number(row.eco_points ?? 0),
        env_points: Number(row.env_points ?? 0),
        soc_points: Number(row.soc_points ?? 0),
      });
    });
  }

  return map;
}

async function fetchBidsByTeam(teamIds) {
  const rows = [];
  const idChunks = chunk(teamIds, 200);

  for (const idChunk of idChunks) {
    const { data, error } = await supabase
      .from("team_bids")
      .select("team_id, round, submitted_at")
      .in("team_id", idChunk)
      .order("submitted_at", { ascending: true });

    if (error) {
      throw new Error(`Failed to load team_bids: ${error.message}`);
    }
    rows.push(...(data || []));
  }

  return rows;
}

async function fetchInvestmentsByTeam(teamIds) {
  const rows = [];
  const idChunks = chunk(teamIds, 200);

  for (const idChunk of idChunks) {
    const { data, error } = await supabase
      .from("team_investments")
      .select("team_id, investment_id, purchased_at")
      .in("team_id", idChunk)
      .order("purchased_at", { ascending: true });

    if (error) {
      throw new Error(`Failed to load team_investments: ${error.message}`);
    }
    rows.push(...(data || []));
  }

  return rows;
}

async function fetchWonOrderCounts(teamIds) {
  const counts = new Map();
  teamIds.forEach((id) => counts.set(id, 0));
  const idChunks = chunk(teamIds, 200);

  for (const idChunk of idChunks) {
    const { data, error } = await supabase
      .from("team_won_orders")
      .select("team_id")
      .in("team_id", idChunk);

    if (error) {
      throw new Error(`Failed to load team_won_orders: ${error.message}`);
    }

    (data || []).forEach((row) => {
      const teamId = String(row.team_id);
      counts.set(teamId, (counts.get(teamId) || 0) + 1);
    });
  }

  return counts;
}

async function fetchScenario5RoleByTeam(teamIds) {
  const statusById = new Map();
  const idChunks = chunk(teamIds, 200);

  for (const idChunk of idChunks) {
    const { data, error } = await supabase
      .from("team_badge_path")
      .select("team_id, group_type, greenwashing_penalized")
      .in("team_id", idChunk);

    if (error) {
      const details = `${error.code || ""} ${error.message || ""} ${error.details || ""}`.toLowerCase();
      const missingTable =
        error.code === "42P01" || error.code === "PGRST205" || details.includes("does not exist");
      if (missingTable) {
        return statusById;
      }
      throw new Error(`Failed to load team_badge_path: ${error.message}`);
    }

    (data || []).forEach((row) => {
      const teamId = String(row.team_id || "");
      if (!teamId) return;
      statusById.set(teamId, {
        group_type:
          row.group_type === "threatening" || row.group_type === "incentivizing"
            ? row.group_type
            : null,
        greenwashing_penalized: !!row.greenwashing_penalized,
      });
    });
  }

  return statusById;
}

function csvEscape(value) {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildHeader() {
  const base = [
    "session_name",
    "game_mode",
    "universe",
    "team_id",
    "team_name",
    "team_strategy",
    "round3_scenario_role",
    "round5_scenario_role",
  ];
  const rounds = [];
  for (let round = 1; round <= ROUND_COUNT; round += 1) {
    rounds.push(`r${round}_eco_points`, `r${round}_env_points`, `r${round}_soc_points`);
  }
  return [
    ...base,
    ...rounds,
    "total_won_orders",
    "recorded_rounds_count",
    "reconstructed_rounds_count",
    "missing_rounds_count",
    "round_sources",
  ];
}

async function loadInvestmentPointMap() {
  const dataPath = path.resolve(__dirname, "..", "data", "investments.json");
  const raw = await readFile(dataPath, "utf-8");
  const investments = JSON.parse(raw);
  const map = new Map();
  (investments || []).forEach((item) => {
    map.set(String(item.id), {
      eco_points: Number(item.eco_points || 0),
      env_points: Number(item.env_points || 0),
      soc_points: Number(item.soc_points || 0),
    });
  });
  return map;
}

function buildGroupRoundStartTimes(grouped, bidsRows) {
  const teamToGroup = new Map();
  grouped.forEach((teamsInGroup, groupKey) => {
    teamsInGroup.forEach((team) => teamToGroup.set(String(team.id), groupKey));
  });

  const roundStartByGroup = new Map();
  bidsRows.forEach((bid) => {
    const teamId = String(bid.team_id || "");
    const groupKey = teamToGroup.get(teamId);
    if (!groupKey) return;

    const round = Number(bid.round);
    if (!Number.isFinite(round)) return;
    const submittedAt = Date.parse(String(bid.submitted_at || ""));
    if (!Number.isFinite(submittedAt)) return;

    if (!roundStartByGroup.has(groupKey)) {
      roundStartByGroup.set(groupKey, new Map());
    }
    const groupMap = roundStartByGroup.get(groupKey);
    const existing = groupMap.get(round);
    if (existing === undefined || submittedAt < existing) {
      groupMap.set(round, submittedAt);
    }
  });

  return { teamToGroup, roundStartByGroup };
}

function inferPurchaseRound(purchasedAtRaw, groupRoundStarts) {
  const knownRounds = Array.from(groupRoundStarts.keys()).sort((a, b) => a - b);
  if (knownRounds.length === 0) return 1;

  const purchasedAt = Date.parse(String(purchasedAtRaw || ""));
  if (!Number.isFinite(purchasedAt)) return 1;

  let inferred = knownRounds[0];
  for (const round of knownRounds) {
    const start = groupRoundStarts.get(round);
    if (start !== undefined && purchasedAt >= start) {
      inferred = round;
    }
  }
  return Math.max(1, Math.min(ROUND_COUNT, inferred));
}

function buildReconstructedRoundStats(teams, grouped, bidsRows, investmentsRows, investmentPointMap) {
  const { teamToGroup, roundStartByGroup } = buildGroupRoundStartTimes(grouped, bidsRows);
  const deltaByTeamRound = new Map();
  const teamsWithInvestmentRows = new Set();

  investmentsRows.forEach((row) => {
    const teamId = String(row.team_id || "");
    if (!teamId) return;
    teamsWithInvestmentRows.add(teamId);

    const invId = String(row.investment_id || "");
    const points = investmentPointMap.get(invId);
    if (!points) return;

    const groupKey = teamToGroup.get(teamId);
    const groupRoundStarts = groupKey ? roundStartByGroup.get(groupKey) || new Map() : new Map();
    const round = inferPurchaseRound(row.purchased_at, groupRoundStarts);

    if (!deltaByTeamRound.has(teamId)) deltaByTeamRound.set(teamId, new Map());
    const teamRoundMap = deltaByTeamRound.get(teamId);
    const existing = teamRoundMap.get(round) || { eco_points: 0, env_points: 0, soc_points: 0 };
    teamRoundMap.set(round, {
      eco_points: existing.eco_points + points.eco_points,
      env_points: existing.env_points + points.env_points,
      soc_points: existing.soc_points + points.soc_points,
    });
  });

  const reconstructed = new Map();
  teams.forEach((team) => {
    const teamId = String(team.id);
    const deltas = deltaByTeamRound.get(teamId) || new Map();
    let eco = 0;
    let env = 0;
    let soc = 0;
    const perRound = new Map();
    for (let round = 1; round <= ROUND_COUNT; round += 1) {
      const delta = deltas.get(round);
      if (delta) {
        eco += Number(delta.eco_points || 0);
        env += Number(delta.env_points || 0);
        soc += Number(delta.soc_points || 0);
      }
      perRound.set(round, { eco_points: eco, env_points: env, soc_points: soc });
    }
    reconstructed.set(teamId, perRound);
  });

  return { reconstructed, teamsWithInvestmentRows };
}

async function main() {
  const { sessionName, out, mode } = parseArgs(process.argv.slice(2));
  const teams = await fetchAllTeams(sessionName || null);

  if (teams.length === 0) {
    console.log("No teams found for the selected scope.");
    process.exit(0);
  }

  const grouped = new Map();
  teams.forEach((team) => {
    const key = `${team.session_name || ""}||${team.game_mode || ""}||${team.universe || ""}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(team);
  });

  const roleByTeamId = new Map();
  grouped.forEach((groupTeams) => {
    const sorted = [...groupTeams].sort(
      (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    );
    const first = sorted[0] || {};
    const roles = getBalancedScenarioRoleAssignments(first.game_mode || "", first.session_name || "", first.universe || "", sorted);

    const roleByNumber = new Map();
    ROLE_KEYS.forEach((role) => {
      roles[role].forEach((teamNumber) => roleByNumber.set(teamNumber, role));
    });

    sorted.forEach((team, index) => {
      const teamNumber = index + 1;
      roleByTeamId.set(team.id, roleByNumber.get(teamNumber) || "not_assigned");
    });
  });

  const teamIds = teams.map((team) => team.id);
  const [roundStatsByTeam, wonOrderCounts, bidsRows, investmentsRows, investmentPointMap, scenario5StatusByTeam] = await Promise.all([
    fetchRoundStatsByTeam(teamIds),
    fetchWonOrderCounts(teamIds),
    fetchBidsByTeam(teamIds),
    fetchInvestmentsByTeam(teamIds),
    loadInvestmentPointMap(),
    fetchScenario5RoleByTeam(teamIds),
  ]);
  const { reconstructed: reconstructedRoundStatsByTeam, teamsWithInvestmentRows } = buildReconstructedRoundStats(
    teams,
    grouped,
    bidsRows,
    investmentsRows,
    investmentPointMap
  );

  const header = buildHeader();
  const lines = [header.map(csvEscape).join(",")];

  teams.forEach((team) => {
    const strategy = getTeamStrategyProfile(team) || teamDominanceFromPoints(team);
    const round3Role = roleByTeamId.get(team.id) || "not_assigned";
    const scenario5Status = scenario5StatusByTeam.get(String(team.id)) || null;
    const round5Role =
      scenario5Status?.greenwashing_penalized
        ? "penalized"
        : scenario5Status?.group_type === "threatening"
        ? "threatened"
        : scenario5Status?.group_type === "incentivizing"
        ? "incentivized"
        : strategy === "sust" || strategy === "balanced"
        ? "no_recorded_assignment"
        : "not_targeted";
    const roundMap = roundStatsByTeam.get(team.id) || new Map();
    const reconstructedRoundMap = reconstructedRoundStatsByTeam.get(team.id) || new Map();
    const teamHasInvestmentRows = teamsWithInvestmentRows.has(String(team.id));

    const row = [
      team.session_name || "",
      team.game_mode || "",
      team.universe || "",
      team.id,
      team.team_name || "",
      strategy,
      round3Role,
      round5Role,
    ];

    let recordedRoundsCount = 0;
    let reconstructedRoundsCount = 0;
    let missingRoundsCount = 0;
    const roundSources = [];

    for (let round = 1; round <= ROUND_COUNT; round += 1) {
      const recorded = roundMap.get(round);
      if (recorded) {
        row.push(
          Number(recorded.eco_points ?? 0),
          Number(recorded.env_points ?? 0),
          Number(recorded.soc_points ?? 0)
        );
        recordedRoundsCount += 1;
        roundSources.push(`r${round}=recorded`);
        continue;
      }

      if (mode === "best-effort" && teamHasInvestmentRows) {
        const reconstructed = reconstructedRoundMap.get(round);
        row.push(
          Number(reconstructed?.eco_points ?? 0),
          Number(reconstructed?.env_points ?? 0),
          Number(reconstructed?.soc_points ?? 0)
        );
        reconstructedRoundsCount += 1;
        roundSources.push(`r${round}=reconstructed_investments`);
        continue;
      }

      row.push("", "", "");
      missingRoundsCount += 1;
      roundSources.push(`r${round}=missing`);
    }

    row.push(wonOrderCounts.get(team.id) || 0);
    row.push(recordedRoundsCount, reconstructedRoundsCount, missingRoundsCount, roundSources.join(";"));
    lines.push(row.map(csvEscape).join(","));
  });

  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, `${lines.join("\n")}\n`, "utf-8");

  console.log(`Export complete: ${out}`);
  console.log(`Rows written: ${teams.length}`);
  if (sessionName) {
    console.log(`Session filter: ${sessionName}`);
  } else {
    console.log("Session filter: all recorded sessions");
  }
  console.log(`Mode: ${mode}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
