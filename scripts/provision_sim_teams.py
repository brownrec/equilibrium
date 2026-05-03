#!/usr/bin/env python3
"""
Create N teams for a Supabase-backed session so simulate_cursortrial.py can run.

Example (after .env.local has NEXT_PUBLIC_SUPABASE_URL + anon key):
  python3 scripts/provision_sim_teams.py \\
    --session-name SimUk30 \\
    --game-mode executive-series \\
    --replace-session

Then run the simulator with the same --session-name and --game-mode.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import uuid
from pathlib import Path

import urllib.parse
import urllib.request
from urllib.error import HTTPError


def load_env(path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    if not path.is_file():
        return env
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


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
            with urllib.request.urlopen(req, timeout=60) as response:
                raw = response.read().decode()
                return json.loads(raw) if raw else []
        except HTTPError as err:
            payload_body = err.read().decode() if err.fp else ""
            raise RuntimeError(f"HTTP {err.code} {err.reason} on {method} {path}: {payload_body}") from err


def has_strategy_profile_column(sb: SupabaseRest) -> bool:
    try:
        sb.request_json("GET", "/teams", {"select": "strategy_profile", "limit": "1"})
        return True
    except RuntimeError as err:
        msg = str(err).lower()
        if "strategy_profile" in msg and ("column" in msg or "schema cache" in msg):
            return False
        raise


def universe_for_slot(index_zero: int, per_universe: int) -> str:
    return chr(65 + index_zero // per_universe)  # A, B, C, ...


def main() -> None:
    parser = argparse.ArgumentParser(description="Bulk-provision numbered teams for executive-series simulations")
    parser.add_argument("--session-name", required=True, help="Must match lobby session (same string used in simulator)")
    parser.add_argument(
        "--game-mode",
        default="executive-series",
        choices=["executive-series", "champions-league", "executive", "educative"],
    )
    parser.add_argument("--count", type=int, default=30, help="Number of teams Team 01 .. Team N")
    parser.add_argument(
        "--per-universe",
        type=int,
        default=10,
        help="Split teams across universes (A,B,...) blocks of this size (for 30: 10+10+10)",
    )
    parser.add_argument(
        "--starting-credits",
        type=float,
        default=50.0,
        help="Matches educative start in simulator (simulate uses default from difficulty)",
    )
    parser.add_argument(
        "--replace-session",
        action="store_true",
        help="DELETE existing teams rows for this session_name+game_mode (cascades child rows)",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=20260503,
        help="Random seed for strategy profile assignment",
    )
    parser.add_argument(
        "--sync-game-state",
        action="store_true",
        help="PATCH the most recently updated game_state row to set session_name (optional dev shortcut)",
    )
    parser.add_argument(
        "--env-file",
        type=Path,
        default=Path(__file__).resolve().parent.parent / ".env.local",
    )
    args = parser.parse_args()

    env = load_env(args.env_file)
    supabase_url = env.get("NEXT_PUBLIC_SUPABASE_URL")
    supabase_key = env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") or env.get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY")
    if not supabase_url or not supabase_key:
        print(f"Missing Supabase vars in {args.env_file}", file=sys.stderr)
        sys.exit(1)

    sb = SupabaseRest(supabase_url, supabase_key)
    supports_strategy_profile = has_strategy_profile_column(sb)
    session = args.session_name.strip()
    if not session:
        print("--session-name must be non-empty", file=sys.stderr)
        sys.exit(1)

    if args.replace_session:
        existing = sb.request_json(
            "GET",
            "/teams",
            {
                "select": "id",
                "game_mode": f"eq.{args.game_mode}",
                "session_name": f"eq.{session}",
            },
        )
        sb.request_json(
            "DELETE",
            "/teams",
            {
                "game_mode": f"eq.{args.game_mode}",
                "session_name": f"eq.{session}",
            },
            prefer="return=minimal",
        )
        print(f"Cleared team rows for session_name={session!r} game_mode={args.game_mode!r} (had {len(existing)} fetched)")

    rng = random.Random(args.seed)
    strategy_options = ["eco", "sust", "balanced"]
    strategy_counts = {key: 0 for key in strategy_options}
    base = args.count // 3
    remainder = args.count % 3
    strategy_pool = ["eco"] * base + ["sust"] * base + ["balanced"] * base
    # Distribute any remainder while guaranteeing balanced gets at least a third for 30-team runs.
    for extra in ["balanced", "eco", "sust"][:remainder]:
        strategy_pool.append(extra)
    rng.shuffle(strategy_pool)
    rows = []
    for i in range(1, args.count + 1):
        team_name = f"Team {i:02d}"
        uniq = uuid.uuid4().hex[:10]
        team_log_id = f"simprov-{uniq}-t{i:02d}"
        strategy_profile = strategy_pool[i - 1]
        strategy_counts[strategy_profile] += 1
        rows.append(
            {
                "team_name": team_name,
                "team_log_id": team_log_id,
                "game_mode": args.game_mode,
                "universe": universe_for_slot(i - 1, args.per_universe),
                "session_name": session,
                "credits": args.starting_credits,
                "eco_points": 0,
                "env_points": 0,
                "soc_points": 0,
                "current_round": 1,
                "consecutive_rounds_without_progress": 0,
                "is_bankrupt": False,
            }
        )
        if supports_strategy_profile:
            rows[-1]["strategy_profile"] = strategy_profile

    sb.request_json(
        "POST",
        "/teams",
        {},
        rows,
        prefer="return=minimal",
    )
    print(f"Inserted {len(rows)} teams: {session!r} / {args.game_mode!r}")
    if not supports_strategy_profile:
        print("Strategy profile column not present on this database; persisted team profile writes were skipped.")
    print(
        "Strategy profile distribution: "
        f"eco={strategy_counts['eco']}, sust={strategy_counts['sust']}, balanced={strategy_counts['balanced']}"
    )

    if args.sync_game_state:
        game_state_rows = sb.request_json(
            "GET",
            "/game_state",
            {"select": "id,session_name,updated_at", "order": "updated_at.desc"},
        )
        if not game_state_rows:
            print("--sync-game-state: no game_state rows", file=sys.stderr)
        else:
            gid = game_state_rows[0]["id"]
            sb.request_json(
                "PATCH",
                "/game_state",
                {"id": f"eq.{gid}"},
                {"session_name": session, "session_end_time": None},
                prefer="return=minimal",
            )
            print(f"Synced game_state {gid} session_name -> {session!r}")

    print()
    print("Debrief: https://equigame.uk/admin/debrief")
    print(f"Select game mode '{args.game_mode}' and session '{session}'.")


if __name__ == "__main__":
    main()
