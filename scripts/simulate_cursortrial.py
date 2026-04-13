import json
import random
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.error import HTTPError
from pathlib import Path


SESSION_NAME = "CursorTrial"
GAME_MODE = "champions-league"  # long + large
TOTAL_ROUNDS = 11
RANDOM_SEED = 20260413
SIM_STARTING_CREDITS = 220.0
SIM_STARTING_POINTS = 12
DIFFICULTY = "educative"
MAX_BIDS_PER_ROUND = 2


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
        return current_round >= 5
    if tier == 3:
        return current_round >= 9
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
            return 15
        if stage == 2:
            return 10
        return 5
    # educative
    if stage == 1:
        return 20
    if stage == 2:
        return 15
    return 10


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


def main() -> None:
    random.seed(RANDOM_SEED)

    env = load_env(Path(".env.local"))
    supabase_url = env.get("NEXT_PUBLIC_SUPABASE_URL")
    supabase_key = env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") or env.get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY")
    if not supabase_url or not supabase_key:
        raise RuntimeError("Missing Supabase env in .env.local")

    sb = SupabaseRest(supabase_url, supabase_key)

    investments = json.loads(Path("data/investments.json").read_text())
    orders = json.loads(Path("data/orders.json").read_text())
    investment_map = {inv["id"]: inv for inv in investments}

    # Load teams for CursorTrial
    team_rows = sb.request_json(
        "GET",
        "/teams",
        {
            "select": "id,team_name,universe,credits,eco_points,env_points,soc_points",
            "session_name": f"eq.{SESSION_NAME}",
            "game_mode": f"eq.{GAME_MODE}",
            "order": "team_name.asc",
        },
    )
    if len(team_rows) != 30:
        raise RuntimeError(f"Expected 30 teams in {SESSION_NAME}, got {len(team_rows)}")

    teams: dict[str, TeamState] = {}
    for row in team_rows:
        teams[row["id"]] = TeamState(
            id=row["id"],
            team_name=row["team_name"],
            universe=row.get("universe") or "A",
            credits=float(row.get("credits", 35)),
            eco=int(row.get("eco_points", 0)),
            env=int(row.get("env_points", 0)),
            soc=int(row.get("soc_points", 0)),
        )

    team_ids = list(teams.keys())
    id_filter = "in.(" + ",".join(team_ids) + ")"

    # Clean previous sim data for this session
    sb.request_json("DELETE", "/team_investments", {"team_id": id_filter}, prefer="return=minimal")
    sb.request_json("DELETE", "/team_bids", {"team_id": id_filter}, prefer="return=minimal")
    sb.request_json("DELETE", "/team_won_orders", {"team_id": id_filter}, prefer="return=minimal")
    sb.request_json("DELETE", "/team_round_stats", {"team_id": id_filter}, prefer="return=minimal")

    # Reset team baseline
    for t in teams.values():
        t.credits, t.eco, t.env, t.soc, t.purchased = (
            SIM_STARTING_CREDITS,
            SIM_STARTING_POINTS,
            SIM_STARTING_POINTS,
            SIM_STARTING_POINTS,
            set(),
        )
        sb.request_json(
            "PATCH",
            "/teams",
            {"id": f"eq.{t.id}"},
            {
                "id": t.id,
                "credits": SIM_STARTING_CREDITS,
                "eco_points": SIM_STARTING_POINTS,
                "env_points": SIM_STARTING_POINTS,
                "soc_points": SIM_STARTING_POINTS,
                "current_round": 1,
                "consecutive_rounds_without_progress": 0,
                "is_bankrupt": False,
            },
            prefer="return=minimal",
        )

    now = datetime.now(timezone.utc).isoformat()
    game_state = sb.request_json("GET", "/game_state", {"select": "id", "order": "updated_at.desc", "limit": "1"})
    if not game_state:
        raise RuntimeError("game_state row not found")
    game_state_id = game_state[0]["id"]

    scenario_expected_rounds = [3, 6, 9]
    scenario_observed_rounds: list[int] = []
    round_reports = []

    for round_no in range(1, TOTAL_ROUNDS + 1):
        # Round start
        sb.request_json(
            "PATCH",
            "/game_state",
            {"id": f"eq.{game_state_id}"},
            {
                "current_round": round_no,
                "round_ended": False,
                "round_start_time": datetime.now(timezone.utc).isoformat(),
                "session_name": SESSION_NAME,
                "session_end_time": None,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            prefer="return=minimal",
        )

        if round_no in scenario_expected_rounds:
            scenario_observed_rounds.append(round_no)

        # Investment purchases
        new_investments_rows = []
        for team in teams.values():
            available = []
            for inv in investments:
                inv_id = inv["id"]
                if inv_id in team.purchased:
                    continue
                if not investment_available(inv, round_no):
                    continue
                # Avoid destructive investments in simulator runs to keep signal quality.
                if int(inv.get("eco_points", 0)) < 0 or int(inv.get("env_points", 0)) < 0 or int(inv.get("soc_points", 0)) < 0:
                    continue
                prereq = inv.get("prereq")
                if prereq and prereq not in team.purchased:
                    continue
                cost = float(inv.get("cost", 0))
                if cost <= team.credits:
                    available.append(inv)

            random.shuffle(available)
            buy_count = random.randint(0, min(1, len(available)))
            bought = 0
            for inv in available:
                if bought >= buy_count:
                    break
                cost = float(inv.get("cost", 0))
                if cost > team.credits:
                    continue
                team.credits -= cost
                team.eco += int(inv.get("eco_points", 0))
                team.env += int(inv.get("env_points", 0))
                team.soc += int(inv.get("soc_points", 0))
                team.purchased.add(inv["id"])
                new_investments_rows.append({"team_id": team.id, "investment_id": inv["id"]})
                bought += 1

        if new_investments_rows:
            sb.request_json("POST", "/team_investments", None, new_investments_rows, prefer="return=minimal")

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
            eligible_orders = []
            for order in round_orders:
                if not has_requirement(order, team):
                    continue
                min_bid = float(order.get("min_bid", 0))
                if team.credits < min_bid:
                    continue
                eligible_orders.append(order)

            if not eligible_orders:
                continue

            max_bids_this_round = min(MAX_BIDS_PER_ROUND, len(eligible_orders))
            if round_no == 1:
                # Full-fidelity opening: every eligible team attempts the maximum allowed bids.
                target_bid_count = max_bids_this_round
            else:
                # Later rounds stay probabilistic to preserve divergence across teams.
                if random.random() > 0.9:
                    continue
                target_bid_count = random.randint(1, max_bids_this_round)
            chosen_orders = random.sample(eligible_orders, target_bid_count)

            for order in chosen_orders:
                order_id = order["id"]
                min_bid = float(order.get("min_bid", 0))
                max_extra = min(40.0, max(0.0, team.credits - min_bid))
                bid_amount = round(min_bid + random.uniform(0, max_extra), 2)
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
            for universe in ["A", "B", "C"]:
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

        if winners_rows:
            sb.request_json(
                "POST",
                "/team_won_orders",
                {"on_conflict": "team_id,order_id,round"},
                winners_rows,
                prefer="resolution=merge-duplicates,return=minimal",
            )

        # Round income applies when advancing to the next round (mirrors dashboard logic)
        if round_no < TOTAL_ROUNDS:
            income = get_round_income(round_no + 1, DIFFICULTY)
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
                "bids_submitted": len(bids_rows),
                "winners_recorded": winners_this_round,
            }
        )

    # Final session complete marker
    sb.request_json(
        "PATCH",
        "/game_state",
        {"id": f"eq.{game_state_id}"},
        {"session_end_time": datetime.now(timezone.utc).isoformat(), "updated_at": datetime.now(timezone.utc).isoformat()},
        prefer="return=minimal",
    )

    leaderboard = sorted(
        teams.values(),
        key=lambda t: (t.credits, t.eco + t.env + t.soc),
        reverse=True,
    )[:8]

    print("=== CursorTrial Simulation Complete ===")
    print(f"Rounds simulated: {TOTAL_ROUNDS}")
    print(f"Teams: {len(teams)} (A/B/C universes)")
    print("Scenario timing check (long game expected [3, 6, 9]):")
    print(f"  observed round starts: {scenario_observed_rounds}")
    print("Round activity summary:")
    for item in round_reports:
        print(
            f"  R{item['round']:>2}: orders={item['orders_considered']}, bids={item['bids_submitted']}, winners={item['winners_recorded']}"
        )
    print("Top teams by credits:")
    for idx, t in enumerate(leaderboard, start=1):
        print(
            f"  #{idx} {t.team_name} ({t.universe}) -> Credits {t.credits:.2f}, Eco {t.eco}, Env {t.env}, Soc {t.soc}"
        )


if __name__ == "__main__":
    main()
