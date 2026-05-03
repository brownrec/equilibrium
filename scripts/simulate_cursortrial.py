import json
import random
import re
import urllib.parse
import urllib.request
import argparse
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.error import HTTPError
from pathlib import Path


SESSION_NAME = "CursorTrial"
GAME_MODE = "champions-league"  # long + large
TOTAL_ROUNDS = 11
RANDOM_SEED = 20260413
SIM_STARTING_POINTS = 0
DIFFICULTY = "educative"
MAX_BIDS_PER_ROUND = 2


def is_long_mode(game_mode: str) -> bool:
    return game_mode in {"educative", "champions-league"}


def scenario_rounds_for_mode(game_mode: str) -> list[int]:
    return [3, 5, 7, 9, 10] if is_long_mode(game_mode) else [3, 5, 6]


@dataclass
class TeamState:
    id: str
    team_name: str
    universe: str
    credits: float
    eco: int
    env: int
    soc: int
    purchased: set[str] = field(default_factory=set)
    archetype: str = "balanced"
    opted_in: bool = False
    badge_group: str | None = None
    greenwashing_penalized: bool = False


def load_env(path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


def has_requirement(order: dict, team: TeamState) -> bool:
    min_eco = order.get("min_eco_points")
    min_env = order.get("min_env_points")
    min_soc = order.get("min_soc_points")
    if isinstance(min_eco, (int, float)) and team.eco < min_eco:
        return False
    if isinstance(min_env, (int, float)) and team.env < min_env:
        return False
    if isinstance(min_soc, (int, float)) and team.soc < min_soc:
        return False
    return True


def investment_available(investment: dict, current_round: int) -> bool:
    tier = int(investment.get("tier", 1))
    if tier == 1:
        return True
    if tier == 2:
        return current_round >= 4
    if tier == 3:
        return current_round >= 8
    return False


def premium_available(order_id: str, current_round: int) -> bool:
    if order_id == "P1":
        return 1 <= current_round <= 4
    if order_id == "P2":
        return 5 <= current_round <= 8
    if order_id == "P3":
        return 9 <= current_round <= 11
    return False


def get_stage_for_round(round_no: int) -> int:
    if round_no >= 9:
        return 3
    if round_no >= 5:
        return 2
    return 1


def get_round_income(next_round: int, difficulty: str = DIFFICULTY) -> float:
    stage = get_stage_for_round(next_round)
    if difficulty == "challenging":
        if stage == 1:
            return 18
        if stage == 2:
            return 14
        return 11
    # educative
    if stage == 1:
        return 24
    if stage == 2:
        return 20
    return 16


def get_starting_credits(difficulty: str) -> float:
    return 40.0 if difficulty == "challenging" else 50.0


def get_team_number(team_name: str) -> int:
    match = re.search(r"(\d+)", team_name)
    return int(match.group(1)) if match else -1


def choose_archetype() -> str:
    draw = random.random()
    if draw < 0.25:
        return "eco_dominant"
    if draw < 0.50:
        return "env_dominant"
    if draw < 0.75:
        return "soc_dominant"
    return "balanced"


def strategy_profile_to_archetype(strategy_profile: str, rng: random.Random) -> str:
    normalized = (strategy_profile or "").strip().lower()
    if normalized == "eco":
        return "eco_dominant"
    if normalized == "sust":
        return "env_dominant" if rng.random() < 0.5 else "soc_dominant"
    return "balanced"


def archetype_to_strategy_profile(archetype: str) -> str:
    if archetype == "eco_dominant":
        return "eco"
    if archetype in {"env_dominant", "soc_dominant"}:
        return "sust"
    return "balanced"


def stratified_three_way_archetypes(team_count: int, rng: random.Random) -> list[str]:
    """
    ~1/3 eco_dominant, ~1/3 balanced, ~1/3 SUST-ish (each team randomly env_dominant or soc_dominant).
    Handles remainders when team_count % 3 != 0 by giving extra seats to sust bucket.
    """
    if team_count <= 0:
        return []
    n_eco = team_count // 3
    n_bal = team_count // 3
    n_sust = team_count - n_eco - n_bal
    sust_roles = ["env_dominant" if rng.random() < 0.5 else "soc_dominant" for _ in range(n_sust)]
    parts = ["eco_dominant"] * n_eco + ["balanced"] * n_bal + sust_roles
    rng.shuffle(parts)
    return parts


def should_opt_in_badge(archetype: str, difficulty: str) -> bool:
    base_rates = {
        "eco_dominant": 0.84,
        "env_dominant": 0.88,
        "soc_dominant": 0.92,
        "balanced": 0.7,
    }
    adjust = -0.08 if difficulty == "challenging" else 0.0
    return random.random() < max(0.05, min(0.98, base_rates.get(archetype, 0.6) + adjust))


def get_investment_priority(archetype: str, inv: dict) -> float:
    eco = int(inv.get("eco_points", 0))
    env = int(inv.get("env_points", 0))
    soc = int(inv.get("soc_points", 0))
    cost = max(1.0, float(inv.get("cost", 1)))

    if archetype == "eco_dominant":
        weighted = 2.5 * eco + 0.7 * env + 0.7 * soc
    elif archetype == "env_dominant":
        weighted = 0.7 * eco + 2.5 * env + 0.7 * soc
    elif archetype == "soc_dominant":
        weighted = 0.7 * eco + 0.7 * env + 2.5 * soc
    else:
        weighted = eco + env + soc

    return weighted / cost


def get_order_priority(archetype: str, order: dict, team: TeamState) -> float:
    req = str(order.get("requirement_type", ""))
    eco_min = float(order.get("min_eco_points", 0) or 0)
    env_min = float(order.get("min_env_points", 0) or 0)
    soc_min = float(order.get("min_soc_points", 0) or 0)
    bid_floor = float(order.get("min_bid", 0))

    if archetype == "eco_dominant":
        focus = team.eco - eco_min
        req_match = 6.0 if req == "eco_points" else 1.5
    elif archetype == "env_dominant":
        focus = team.env - env_min
        req_match = 6.0 if req == "env_points" else 1.5
    elif archetype == "soc_dominant":
        focus = team.soc - soc_min
        req_match = 6.0 if req == "soc_points" else 1.5
    else:
        total_gap = (team.eco - eco_min) + (team.env - env_min) + (team.soc - soc_min)
        focus = total_gap / 3.0
        req_match = 2.5

    return req_match + focus - (0.015 * bid_floor)


class SupabaseRest:
    def __init__(self, base_url: str, api_key: str):
        self.base_url = base_url.rstrip("/") + "/rest/v1"
        self.api_key = api_key

    def request_json(self, method: str, path: str, params: dict | None = None, body=None, prefer: str | None = None):
        query = ""
        if params:
            query = "?" + urllib.parse.urlencode(params, safe="(),.*")

        headers = {
            "apikey": self.api_key,
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer

        payload = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.base_url + path + query, data=payload, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=45) as response:
                raw = response.read().decode()
                return json.loads(raw) if raw else []
        except HTTPError as err:
            payload = err.read().decode() if err.fp else ""
            raise RuntimeError(f"HTTP {err.code} {err.reason} on {method} {path}: {payload}") from err


def has_strategy_profile_column(sb: SupabaseRest) -> bool:
    try:
        sb.request_json("GET", "/teams", {"select": "strategy_profile", "limit": "1"})
        return True
    except RuntimeError as err:
        msg = str(err).lower()
        if "strategy_profile" in msg and ("column" in msg or "schema cache" in msg):
            return False
        raise


def main() -> None:
    parser = argparse.ArgumentParser(description="Run full-fidelity CursorTrial simulator")
    parser.add_argument("--difficulty", choices=["educative", "challenging"], default=DIFFICULTY)
    parser.add_argument("--seed", type=int, default=RANDOM_SEED)
    parser.add_argument(
        "--game-mode",
        choices=["executive", "educative", "champions-league", "executive-series"],
        default=GAME_MODE,
    )
    parser.add_argument("--session-name", default=SESSION_NAME)
    parser.add_argument(
        "--uniform-archetypes",
        action="store_true",
        help="Legacy random archetype mix; default is stratified eco / balanced / SUST-split thirds",
    )
    parser.add_argument(
        "--expected-team-count",
        type=int,
        default=0,
        help="Fail if fetched team rows do not match this count (0 = disable)",
    )
    args = parser.parse_args()

    difficulty = args.difficulty
    game_mode = args.game_mode
    session_name = args.session_name.strip() or SESSION_NAME
    total_rounds = 11 if is_long_mode(game_mode) else 8
    random.seed(args.seed)

    env = load_env(Path(".env.local"))
    supabase_url = env.get("NEXT_PUBLIC_SUPABASE_URL")
    supabase_key = env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") or env.get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY")
    if not supabase_url or not supabase_key:
        raise RuntimeError("Missing Supabase env in .env.local")

    sb = SupabaseRest(supabase_url, supabase_key)
    supports_strategy_profile = has_strategy_profile_column(sb)

    investments = json.loads(Path("data/investments.json").read_text())
    orders = json.loads(Path("data/orders.json").read_text())
    investment_map = {inv["id"]: inv for inv in investments}

    # Load teams for requested session and mode
    team_select = "id,team_name,universe,credits,eco_points,env_points,soc_points"
    if supports_strategy_profile:
        team_select += ",strategy_profile"
    team_rows = sb.request_json(
        "GET",
        "/teams",
        {
            "select": team_select,
            "session_name": f"eq.{session_name}",
            "game_mode": f"eq.{game_mode}",
            "order": "team_name.asc",
        },
    )
    if len(team_rows) < 6:
        raise RuntimeError(f"Expected at least 6 teams in {session_name} ({game_mode}), got {len(team_rows)}")
    if args.expected_team_count > 0 and len(team_rows) != args.expected_team_count:
        raise RuntimeError(f"Team count mismatch: expected {args.expected_team_count}, got {len(team_rows)}")

    assign_rng = random.Random(args.seed)
    sorted_team_rows = sorted(team_rows, key=lambda r: get_team_number(str(r.get("team_name") or "")))
    fallback_archetypes = (
        [choose_archetype() for _ in sorted_team_rows]
        if args.uniform_archetypes
        else stratified_three_way_archetypes(len(sorted_team_rows), assign_rng)
    )
    arche_by_id = {}
    for index, row in enumerate(sorted_team_rows):
        raw_profile = str(row.get("strategy_profile") or "").strip().lower()
        if raw_profile in {"eco", "sust", "balanced"}:
            arche_by_id[row["id"]] = strategy_profile_to_archetype(raw_profile, assign_rng)
        else:
            arche_by_id[row["id"]] = fallback_archetypes[index]

    teams: dict[str, TeamState] = {}
    for row in sorted_team_rows:
        tid = row["id"]
        archetype = arche_by_id[tid]
        teams[tid] = TeamState(
            id=tid,
            team_name=row["team_name"],
            universe=row.get("universe") or "A",
            credits=float(row.get("credits", 35)),
            eco=int(row.get("eco_points", 0)),
            env=int(row.get("env_points", 0)),
            soc=int(row.get("soc_points", 0)),
            archetype=archetype,
            opted_in=should_opt_in_badge(archetype, difficulty),
        )

    team_ids = list(teams.keys())
    investments_bought_totals: dict[str, int] = {tid: 0 for tid in team_ids}
    id_filter = "in.(" + ",".join(team_ids) + ")"

    # Clean previous sim data for this session
    sb.request_json("DELETE", "/team_investments", {"team_id": id_filter}, prefer="return=minimal")
    sb.request_json("DELETE", "/team_bids", {"team_id": id_filter}, prefer="return=minimal")
    sb.request_json("DELETE", "/team_won_orders", {"team_id": id_filter}, prefer="return=minimal")
    sb.request_json("DELETE", "/team_round_stats", {"team_id": id_filter}, prefer="return=minimal")
    sb.request_json("DELETE", "/team_badge_path", {"team_id": id_filter}, prefer="return=minimal")

    # Reset team baseline (matches real Round 1 reset behavior)
    starting_credits = get_starting_credits(difficulty)
    for t in teams.values():
        t.credits, t.eco, t.env, t.soc, t.purchased = (
            starting_credits,
            SIM_STARTING_POINTS,
            SIM_STARTING_POINTS,
            SIM_STARTING_POINTS,
            set(),
        )
        sb.request_json(
            "PATCH",
            "/teams",
            {"id": f"eq.{t.id}"},
            (
                {
                    "id": t.id,
                    "strategy_profile": archetype_to_strategy_profile(t.archetype),
                    "credits": starting_credits,
                    "eco_points": SIM_STARTING_POINTS,
                    "env_points": SIM_STARTING_POINTS,
                    "soc_points": SIM_STARTING_POINTS,
                    "current_round": 1,
                    "consecutive_rounds_without_progress": 0,
                    "is_bankrupt": False,
                }
                if supports_strategy_profile
                else {
                    "id": t.id,
                    "credits": starting_credits,
                    "eco_points": SIM_STARTING_POINTS,
                    "env_points": SIM_STARTING_POINTS,
                    "soc_points": SIM_STARTING_POINTS,
                    "current_round": 1,
                    "consecutive_rounds_without_progress": 0,
                    "is_bankrupt": False,
                }
            ),
            prefer="return=minimal",
        )
        if t.opted_in:
            sb.request_json(
                "POST",
                "/team_badge_path",
                {"on_conflict": "team_id"},
                {
                    "team_id": t.id,
                    "opted_in": True,
                    "group_type": None,
                    "greenwashing_penalized": False,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                },
                prefer="resolution=merge-duplicates,return=minimal",
            )

    universe_labels = sorted({str(team.universe) for team in teams.values()})
    team_number_lookup = {team_id: get_team_number(team.team_name) for team_id, team in teams.items()}
    winners_by_team_total: dict[str, int] = {team_id: 0 for team_id in teams}
    badge_opted_teams = {team_id for team_id, team in teams.items() if team.opted_in}

    game_state_rows = sb.request_json(
        "GET",
        "/game_state",
        {"select": "id,session_name,updated_at", "order": "updated_at.desc"},
    )
    game_state_id = None
    for row in game_state_rows:
        if str(row.get("session_name") or "").strip() == session_name:
            game_state_id = row["id"]
            break
    if game_state_id is None and game_state_rows:
        game_state_id = game_state_rows[0]["id"]
    if game_state_id is None:
        raise RuntimeError("game_state row not found")

    scenario_expected_rounds = scenario_rounds_for_mode(game_mode)
    scenario_observed_rounds: list[int] = []
    collective_round = 9 if is_long_mode(game_mode) else 3
    round_reports = []
    behavior_summary = {
        "badge_opted": len(badge_opted_teams),
        "greenwash_penalized": 0,
        "threatening_group": 0,
        "incentivizing_group": 0,
        "collective_contributors": 0,
    }

    archetype_counts = Counter(team.archetype for team in teams.values())

    for round_no in range(1, total_rounds + 1):
        # Round start
        sb.request_json(
            "PATCH",
            "/game_state",
            {"id": f"eq.{game_state_id}"},
            {
                "current_round": round_no,
                "round_ended": False,
                "round_start_time": datetime.now(timezone.utc).isoformat(),
                "session_name": session_name,
                "session_end_time": None,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            prefer="return=minimal",
        )

        if round_no in scenario_expected_rounds:
            scenario_observed_rounds.append(round_no)

        coercive_active = round_no in (3, 4)
        mimetic_active = round_no in (5, 6)
        collective_action_active = round_no == collective_round
        greenwashing_active = round_no == (7 if is_long_mode(game_mode) else 6)
        reward_pool_trigger_round = 10 if is_long_mode(game_mode) else 5

        coercive_team_numbers = {2, 7}
        mimetic_team_numbers = {3, 8}

        # Investment purchases
        new_investments_rows = []
        for team in teams.values():
            available = []
            team_number = team_number_lookup.get(team.id, -1)
            for inv in investments:
                inv_id = inv["id"]
                if inv_id in team.purchased:
                    continue
                if not investment_available(inv, round_no):
                    continue
                # Keep mostly positive trajectories, but allow occasional risky moves for scenario realism.
                if (
                    int(inv.get("eco_points", 0)) < 0
                    or int(inv.get("env_points", 0)) < 0
                    or int(inv.get("soc_points", 0)) < 0
                ) and random.random() > 0.12:
                    continue
                prereq = inv.get("prereq")
                if prereq and prereq not in team.purchased:
                    continue
                cost = float(inv.get("cost", 0))
                if cost <= team.credits:
                    available.append(inv)

            # Scenario reaction: coercive teams prioritize C1 in pressure rounds.
            if coercive_active and team_number in coercive_team_numbers:
                c1 = next((inv for inv in available if inv.get("id") == "C1"), None)
                if c1 is not None and c1.get("id") not in team.purchased and float(c1.get("cost", 0)) <= team.credits:
                    team.credits -= float(c1.get("cost", 0))
                    team.eco += int(c1.get("eco_points", 0))
                    team.env += int(c1.get("env_points", 0))
                    team.soc += int(c1.get("soc_points", 0))
                    team.purchased.add("C1")
                    new_investments_rows.append({"team_id": team.id, "investment_id": "C1"})
                    available = [inv for inv in available if inv.get("id") != "C1"]

            # Scenario reaction: mimetic teams copy one investment from top performers when possible.
            if mimetic_active and team_number in mimetic_team_numbers and available:
                top_performers = sorted(
                    teams.values(), key=lambda t: (t.eco + t.env + t.soc, t.credits), reverse=True
                )[:5]
                copied_ids = []
                for leader in top_performers:
                    copied_ids.extend([inv_id for inv_id in leader.purchased if inv_id not in team.purchased])
                copied_pick = next((inv for inv in available if inv["id"] in copied_ids), None)
                if copied_pick and float(copied_pick.get("cost", 0)) <= team.credits and random.random() < 0.8:
                    team.credits -= float(copied_pick.get("cost", 0))
                    team.eco += int(copied_pick.get("eco_points", 0))
                    team.env += int(copied_pick.get("env_points", 0))
                    team.soc += int(copied_pick.get("soc_points", 0))
                    team.purchased.add(copied_pick["id"])
                    new_investments_rows.append({"team_id": team.id, "investment_id": copied_pick["id"]})
                    available = [inv for inv in available if inv.get("id") != copied_pick["id"]]

            # Competitive mode: prioritize by category strategy and buy as much as possible.
            available.sort(key=lambda inv: get_investment_priority(team.archetype, inv), reverse=True)
            for inv in available:
                cost = float(inv.get("cost", 0))
                if cost > team.credits:
                    continue
                team.credits -= cost
                team.eco += int(inv.get("eco_points", 0))
                team.env += int(inv.get("env_points", 0))
                team.soc += int(inv.get("soc_points", 0))
                team.purchased.add(inv["id"])
                new_investments_rows.append({"team_id": team.id, "investment_id": inv["id"]})

        for row_inv in new_investments_rows:
            tid = row_inv.get("team_id")
            if tid:
                investments_bought_totals[tid] = investments_bought_totals.get(tid, 0) + 1

        if new_investments_rows:
            sb.request_json(
                "POST",
                "/team_investments",
                {"on_conflict": "team_id,investment_id"},
                new_investments_rows,
                prefer="resolution=merge-duplicates,return=minimal",
            )

        # Scenario 2a (long mode): one-round collective action in R9.
        if collective_action_active:
            contribution_cap = 6 if difficulty == "educative" else 5
            base_contribution_bias = 0.75 if difficulty == "educative" else 0.55
            contribution_bias_by_archetype = {
                "eco_dominant": 0.7,
                "env_dominant": 0.82,
                "soc_dominant": 0.9,
                "balanced": 0.78,
            }
            total_contribution = 0.0
            for team in teams.values():
                contribution_bias = contribution_bias_by_archetype.get(team.archetype, base_contribution_bias)
                if random.random() <= contribution_bias:
                    amount = min(team.credits, random.randint(1, contribution_cap))
                    team.credits -= amount
                    total_contribution += amount
                    behavior_summary["collective_contributors"] += 1
            target = round(len(teams) * 4.5)
            if total_contribution >= target:
                for team in teams.values():
                    team.soc += 6

        # Scenario 3 (long mode): greenwashing penalty and temporary D-order restriction in R7.
        if greenwashing_active:
            # Assign badge groups when media pressure starts.
            for team in teams.values():
                if not team.opted_in:
                    continue
                if team.badge_group is None:
                    if team.archetype in {"soc_dominant", "balanced"}:
                        team.badge_group = "incentivizing" if random.random() < 0.65 else "threatening"
                    else:
                        team.badge_group = "threatening" if random.random() < 0.65 else "incentivizing"
                    behavior_summary[f"{team.badge_group}_group"] += 1
                    sb.request_json(
                        "POST",
                        "/team_badge_path",
                        {"on_conflict": "team_id"},
                        {
                            "team_id": team.id,
                            "opted_in": True,
                            "group_type": team.badge_group,
                            "greenwashing_penalized": team.greenwashing_penalized,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        },
                        prefer="resolution=merge-duplicates,return=minimal",
                    )

            for team in teams.values():
                explicit_greenwash = "A3" in team.purchased and "J1" in team.purchased
                behavioral_greenwash = False
                opportunistic_greenwash = False
                if explicit_greenwash or behavioral_greenwash or opportunistic_greenwash:
                    team.soc = max(0, team.soc - 6)
                    team.greenwashing_penalized = True
                    behavior_summary["greenwash_penalized"] += 1
                    sb.request_json(
                        "POST",
                        "/team_badge_path",
                        {"on_conflict": "team_id"},
                        {
                            "team_id": team.id,
                            "opted_in": bool(team.opted_in),
                            "group_type": team.badge_group,
                            "greenwashing_penalized": True,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        },
                        prefer="resolution=merge-duplicates,return=minimal",
                    )

        # Determine current orders
        round_orders = []
        for order in orders:
            oid = str(order["id"])
            if oid.startswith("P"):
                if premium_available(oid, round_no):
                    round_orders.append(order)
            else:
                if int(order.get("round", -1)) == round_no:
                    round_orders.append(order)

        bids_rows = []
        bids_cache: dict[tuple[str, str], list[dict]] = {}
        for team in teams.values():
            team_number = team_number_lookup.get(team.id, -1)
            eligible_orders = []
            for order in round_orders:
                order_type = str(order["id"])[-1] if not str(order["id"]).startswith("P") else ""
                if not has_requirement(order, team):
                    continue
                if coercive_active and order_type in {"C", "D"} and team_number in coercive_team_numbers and "C1" not in team.purchased:
                    continue
                if greenwashing_active and order_type == "D" and team.greenwashing_penalized:
                    continue
                eligible_orders.append(order)

            if not eligible_orders:
                continue

            # Competitive mode: always bid on the maximum allowed number of orders.
            prioritized_orders = sorted(
                eligible_orders,
                key=lambda order: get_order_priority(team.archetype, order, team),
                reverse=True,
            )
            target_bid_count = min(MAX_BIDS_PER_ROUND, len(prioritized_orders))
            chosen_orders = prioritized_orders[:target_bid_count]

            for order in chosen_orders:
                order_id = order["id"]
                min_bid = float(order.get("min_bid", 0))
                # Lowest bid wins; competitive teams stay close to minimum and use strategic fit.
                if team.archetype == "balanced":
                    bid_amount = round(min_bid + random.uniform(0.4, 1.1), 2)
                else:
                    bid_amount = round(min_bid + random.uniform(0.1, 0.8), 2)
                bids_rows.append(
                    {
                        "team_id": team.id,
                        "order_id": order_id,
                        "round": round_no,
                        "bid_amount": bid_amount,
                    }
                )
                key = (team.universe, order_id)
                bids_cache.setdefault(key, []).append(
                    {
                        "team_id": team.id,
                        "bid_amount": bid_amount,
                        "eco": team.eco,
                        "env": team.env,
                        "soc": team.soc,
                        "credits": team.credits,
                    }
                )

        if bids_rows:
            sb.request_json(
                "POST",
                "/team_bids",
                {"on_conflict": "team_id,order_id,round"},
                bids_rows,
                prefer="resolution=merge-duplicates,return=minimal",
            )

        # Calculate winner candidates per universe/order using app tie-breaker sequence
        provisional_winners = []
        winners_this_round = 0
        winners_per_team: dict[str, int] = {}
        for order in round_orders:
            order_id = order["id"]
            req_type = order.get("requirement_type")
            for universe in universe_labels:
                key = (universe, order_id)
                candidate_bids = bids_cache.get(key, [])
                if not candidate_bids:
                    continue

                # Eligible only
                eligible = []
                min_bid = float(order.get("min_bid", 0))
                for bid in candidate_bids:
                    if bid["bid_amount"] < min_bid:
                        continue
                    team_state = teams[bid["team_id"]]
                    if not has_requirement(order, team_state):
                        continue
                    eligible.append(bid)
                if not eligible:
                    continue

                # Scenario 1b: mimetic pressure prioritizes specific teams on C/D orders.
                order_type = str(order_id)[-1] if not str(order_id).startswith("P") else ""
                if mimetic_active and order_type in {"C", "D"}:
                    prioritized = [
                        bid
                        for bid in eligible
                        if team_number_lookup.get(bid["team_id"], -1) in mimetic_team_numbers
                    ]
                    if prioritized:
                        eligible = prioritized

                # 1) lowest bid
                lowest = min(b["bid_amount"] for b in eligible)
                tied = [b for b in eligible if b["bid_amount"] == lowest]

                # 2) highest requirement-category stat
                if len(tied) > 1:
                    if req_type == "eco_points":
                        mx = max(b["eco"] for b in tied)
                        tied = [b for b in tied if b["eco"] == mx]
                    elif req_type == "env_points":
                        mx = max(b["env"] for b in tied)
                        tied = [b for b in tied if b["env"] == mx]
                    elif req_type == "soc_points":
                        mx = max(b["soc"] for b in tied)
                        tied = [b for b in tied if b["soc"] == mx]

                # 3) highest liquidity
                if len(tied) > 1:
                    mx_credit = max(b["credits"] for b in tied)
                    tied = [b for b in tied if b["credits"] == mx_credit]

                # final deterministic fallback by id
                winner = sorted(tied, key=lambda b: b["team_id"])[0]
                provisional_winners.append(
                    {
                        "team_id": winner["team_id"],
                        "order_id": order_id,
                        "round": round_no,
                        "revenue": float(order.get("revenue", 0)),
                        "bid_amount": float(winner["bid_amount"]),
                    }
                )

        # Enforce one win per team: keep the highest-income (highest bid amount) order.
        selected_by_team: dict[str, dict] = {}
        for candidate in sorted(provisional_winners, key=lambda item: item["bid_amount"], reverse=True):
            if candidate["team_id"] not in selected_by_team:
                selected_by_team[candidate["team_id"]] = candidate

        winners_rows = []
        for winner in selected_by_team.values():
            winner_team = teams[winner["team_id"]]
            winner_team.credits += winner["bid_amount"]
            winners_rows.append(
                {
                    "team_id": winner_team.id,
                    "order_id": winner["order_id"],
                    "round": round_no,
                    "revenue": winner["revenue"],
                }
            )
            winners_this_round += 1
            winners_per_team[winner_team.id] = winners_per_team.get(winner_team.id, 0) + 1
            winners_by_team_total[winner_team.id] = winners_by_team_total.get(winner_team.id, 0) + 1

        if winners_rows:
            sb.request_json(
                "POST",
                "/team_won_orders",
                {"on_conflict": "team_id,order_id,round"},
                winners_rows,
                prefer="resolution=merge-duplicates,return=minimal",
            )

        # Scenario 2b (long mode): reward pool distribution in R10 based on ENV ranking.
        if round_no == reward_pool_trigger_round:
            top_env_teams = sorted(teams.values(), key=lambda t: (t.env, t.credits), reverse=True)[:3]
            reward_distribution = [25, 20, 15]
            for rank, team in enumerate(top_env_teams):
                team.credits += reward_distribution[rank]

        # Round income applies when advancing to the next round (mirrors dashboard logic)
        if round_no < total_rounds:
            income = get_round_income(round_no + 1, difficulty)
            for t in teams.values():
                t.credits += income

        # Persist team state to DB
        for t in teams.values():
            sb.request_json(
                "PATCH",
                "/teams",
                {"id": f"eq.{t.id}"},
                {
                    "credits": round(t.credits, 2),
                    "eco_points": t.eco,
                    "env_points": t.env,
                    "soc_points": t.soc,
                    "current_round": round_no,
                },
                prefer="return=minimal",
            )

        # Record round stats for debrief charts
        round_stats_rows = []
        for t in teams.values():
            round_stats_rows.append(
                {
                    "team_id": t.id,
                    "round": round_no,
                    "credits": round(t.credits, 2),
                    "eco_points": t.eco,
                    "env_points": t.env,
                    "soc_points": t.soc,
                    "orders_won": winners_per_team.get(t.id, 0),
                }
            )
        sb.request_json(
            "POST",
            "/team_round_stats",
            {"on_conflict": "team_id,round"},
            round_stats_rows,
            prefer="resolution=merge-duplicates,return=minimal",
        )

        # End round
        sb.request_json(
            "PATCH",
            "/game_state",
            {"id": f"eq.{game_state_id}"},
            {
                "current_round": round_no,
                "round_ended": True,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            prefer="return=minimal",
        )

        round_reports.append(
            {
                "round": round_no,
                "orders_considered": len(round_orders),
                "order_slots": len(round_orders) * len(universe_labels),
                "bids_submitted": len(bids_rows),
                "winners_recorded": winners_this_round,
                "investments_recorded": len(new_investments_rows),
            }
        )

    # Keep session active for UI observation after simulation.
    sb.request_json(
        "PATCH",
        "/game_state",
        {"id": f"eq.{game_state_id}"},
        {"session_end_time": None, "updated_at": datetime.now(timezone.utc).isoformat()},
        prefer="return=minimal",
    )

    # Optional badge path outcomes at game end.
    for team_id, team in teams.items():
        if team_id not in badge_opted_teams:
            continue
        reached_target = team.soc >= 55
        if team.badge_group == "incentivizing":
            team.credits += 40 if reached_target else 0
        elif team.badge_group == "threatening":
            team.credits += 0 if reached_target else -15
        else:
            # Fallback behavior if group was not assigned for any reason.
            team.credits += 40 if reached_target else -15

    for team in teams.values():
        sb.request_json(
            "PATCH",
            "/teams",
            {"id": f"eq.{team.id}"},
            {"credits": round(team.credits, 2), "eco_points": team.eco, "env_points": team.env, "soc_points": team.soc},
            prefer="return=minimal",
        )

    best_team_id, best_team_wins = max(winners_by_team_total.items(), key=lambda item: item[1])
    best_team_ratio = best_team_wins / total_rounds
    final_report = round_reports[-1] if round_reports else {"order_slots": 1, "winners_recorded": 0}
    final_round_fill = final_report["winners_recorded"] / max(1, final_report["order_slots"])

    leaderboard = sorted(teams.values(), key=lambda t: (t.eco, t.credits, t.env + t.soc), reverse=True)[:8]

    best_team_name = teams[best_team_id].team_name if best_team_id in teams else best_team_id

    print("=== Simulation Complete ===")
    print(f"Session: {session_name}")
    print(f"Game mode: {game_mode}")
    print(f"Difficulty: {difficulty}")
    print(f"Strategy profile persistence enabled: {'yes' if supports_strategy_profile else 'no'}")
    print(f"Rounds simulated: {total_rounds}")
    print(f"Teams: {len(teams)} (A/B/C universes)")
    print(f"Scenario timing check (expected {scenario_expected_rounds}):")
    print(f"  observed round starts: {scenario_observed_rounds}")
    print("Behavior profile mix:")
    for archetype, count in sorted(archetype_counts.items()):
        print(f"  - {archetype}: {count}")
    print("Scenario behavior outcomes:")
    print(f"  - Badge opt-in teams: {behavior_summary['badge_opted']}")
    print(f"  - Incentivized group teams: {behavior_summary['incentivizing_group']}")
    print(f"  - Threatened group teams: {behavior_summary['threatening_group']}")
    print(f"  - Greenwashing penalties applied: {behavior_summary['greenwash_penalized']}")
    print(f"  - Collective-action contributors (R{collective_round}): {behavior_summary['collective_contributors']}")
    print("Round activity summary:")
    for item in round_reports:
        fill_rate = item["winners_recorded"] / max(1, item["order_slots"])
        inv_n = item.get("investments_recorded", 0)
        print(
            f"  R{item['round']:>2}: orders={item['orders_considered']}, slots={item['order_slots']}, bids={item['bids_submitted']}, winners={item['winners_recorded']} ({fill_rate:.1%} fill), investments={inv_n}"
        )

    last3 = round_reports[-3:] if len(round_reports) >= 3 else round_reports
    if last3:
        r_low = last3[0]["round"]
        r_high = last3[-1]["round"]
        inv_last3 = sum(x.get("investments_recorded", 0) for x in last3)
        bids_won_last3 = sum(x["winners_recorded"] for x in last3)
        print(f"\nAggregates rounds {r_low}-{r_high} ({len(last3)} rounds):")
        print(f"  - Total new investments booked: {inv_last3}")
        print(f"  - Total order wins awarded (all teams): {bids_won_last3}")

    print("\nOrder wins ranking (teams):")
    order_rank = sorted(winners_by_team_total.items(), key=lambda kv: kv[1], reverse=True)
    best_w_team, best_w_n = order_rank[0]
    worst_w_team, worst_w_n = order_rank[-1]
    print(f"  - Most wins: {teams[best_w_team].team_name} [{teams[best_w_team].archetype}] -> {best_w_n}")
    print(f"  - Fewest wins: {teams[worst_w_team].team_name} [{teams[worst_w_team].archetype}] -> {worst_w_n}")
    print("  - Top 5 by wins:")
    for tid, wn in order_rank[:5]:
        print(f"      + {teams[tid].team_name}: {wn}")

    print("\nInvestments purchased ranking (lifetime over simulation, after DB seed reset):")
    inv_rank = sorted(investments_bought_totals.items(), key=lambda kv: kv[1], reverse=True)
    bi_team, bi_n = inv_rank[0]
    wi_team, wi_n = inv_rank[-1]
    print(f"  - Most purchases: {teams[bi_team].team_name} [{teams[bi_team].archetype}] -> {bi_n}")
    print(f"  - Fewest purchases: {teams[wi_team].team_name} [{teams[wi_team].archetype}] -> {wi_n}")
    print("  - Lowest 5 by purchases:")
    for tid, invc in sorted(inv_rank[-5:], key=lambda kv: kv[1]):
        print(f"      - {teams[tid].team_name}: {invc}")

    print("\nDebrief URL: https://equigame.uk/admin/debrief")
    print(f"Final-round order fill: {final_round_fill:.1%}")
    print(f"Best-team round-win ratio: {best_team_ratio:.1%} ({best_team_name} with {best_team_wins} round wins)")
    print("Top teams by ECO (tie-break by credits):")
    for idx, t in enumerate(leaderboard, start=1):
        print(
            f"  #{idx} {t.team_name} ({t.universe}) [{t.archetype}] -> Credits {t.credits:.2f}, Eco {t.eco}, Env {t.env}, Soc {t.soc}"
        )
    print("Team category tags:")
    for t in sorted(teams.values(), key=lambda team: get_team_number(team.team_name)):
        print(f"  - {t.team_name} ({t.universe}): {t.archetype}")


if __name__ == "__main__":
    main()
