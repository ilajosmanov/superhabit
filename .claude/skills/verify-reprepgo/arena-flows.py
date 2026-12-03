#!/usr/bin/env python3
"""Run whole arena lifecycles against the STAGING Worker and its D1 in about two minutes.

It signs in throwaway accounts, publishes, lists, joins by link, trains and leaves through the real API,
moves an arena into the past with SQL instead of waiting days, lets the server judge, and compares
the answer with the rules. It deletes what it made. Usage: arena-flows.py [scenario ...]
"""

import datetime as dt
import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from zoneinfo import ZoneInfo

BASE = "https://staging.reprepgo.app"
DATABASE = "reprepgo-staging"
DAY_MS = 86_400_000
STAKE = 5
PLAN = [{"steps": [{"exercise": "squat", "goal": {"type": "reps", "n": 10}}], "rounds": 1}]
RESTING = {"type": "scheduled", "session": PLAN, "schedule": ["training", "rest"]}
FIRST_SEASON = dt.date(2026, 11, 1)

HERE = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.normpath(os.path.join(HERE, "..", "..", "..", "server"))
COMMON = subprocess.run(
    ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
    cwd=HERE, capture_output=True, text=True, check=True,
).stdout.strip()
ENV_FILE = os.path.join(os.path.dirname(COMMON), ".env")

failures = []
made = {"users": [], "arenas": []}


def today():
    return dt.datetime.now(dt.timezone.utc).date()


def d1(sql):
    with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False) as file:
        file.write(sql)
    try:
        out = subprocess.run(
            ["bash", "-ac", f'. "{ENV_FILE}" && CLOUDFLARE_ENV=staging vp exec wrangler d1 execute '
             f"{DATABASE} --remote --json --file {file.name}"],
            cwd=SERVER, capture_output=True, text=True,
        )
    finally:
        os.unlink(file.name)
    if out.returncode != 0:
        raise SystemExit(f"D1 refused:\n{sql}\n{out.stdout[-600:]}{out.stderr[-600:]}")
    return json.loads(out.stdout[out.stdout.index("["):])


def http(who, method, path, body=None, date=True):
    headers = {"content-type": "application/json", "user-agent": "arena-flows"}
    if who:
        headers["cookie"] = who["cookie"]
    if date:
        headers["x-phone-date"] = today().isoformat()
    data = json.dumps(body).encode() if body is not None else (b"{}" if method != "GET" else None)
    for _ in range(4):
        request = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                raw, status, got = response.read(), response.status, response.headers
        except urllib.error.HTTPError as error:
            raw, status, got = error.read(), error.code, error.headers
        if status != 429:
            break
        time.sleep(20)
    try:
        parsed = json.loads(raw) if raw else None
    except ValueError:
        parsed = raw.decode(errors="replace")[:200]
    return status, parsed, got


def person(label, signed_in=True, named=True):
    status, body, got = http(None, "POST", "/api/auth/sign-in/anonymous", {}, date=False)
    if status != 200:
        raise SystemExit(f"anonymous sign-in answered {status}: {body}")
    cookie = "; ".join(c.split(";")[0] for c in got.get_all("set-cookie") or [])
    who = {"id": body["user"]["id"], "cookie": cookie, "label": label, "nickname": None}
    made["users"].append(who["id"])
    if signed_in:
        d1(f"update user set is_anonymous = 0, name = 'Flow {label}' where id = '{who['id']}';")
    if signed_in and named:
        who["nickname"] = f"flow{secrets.token_hex(3)}{label}"
        status, body, _ = http(who, "PUT", "/nickname", {"name": who["nickname"]})
        check(f"{label} takes a nickname", status, 204, body)
    return who


def check(what, got, want, detail=None):
    ok = got == want
    print(f"  {'ok  ' if ok else 'FAIL'} {what}" + ("" if ok else f": got {got!r}, want {want!r} {detail or ''}"))
    if not ok:
        failures.append(what)
    return ok


def overview(who):
    status, body, _ = http(who, "GET", "/arenas")
    if status != 200:
        raise SystemExit(f"GET /arenas answered {status}: {body}")
    return body


def publish(owner, days=1, start=None, expect=200, arena_id=None, endless=False, public=True, plan=PLAN):
    body = {
        "id": arena_id or str(uuid.uuid4()), "name": "Flow squats", "plan": plan, "days": days,
        "dailyTotal": False, "endless": endless, "public": public,
        "startsOn": (start or today()).isoformat(), "stake": STAKE, "size": 5,
    }
    status, answer, _ = http(owner, "POST", "/arenas", body)
    if status == 200:
        made["arenas"].append(answer["id"])
    if expect is not None:
        check(f"{owner['label']} publishes", status, expect, answer)
    return status, answer


def season_start():
    return 10 if today().replace(day=1) == FIRST_SEASON else 100


def join(who, arena):
    status, answer, _ = http(who, "POST", f"/arenas/invite/{arena['code']}/join")
    check(f"{who['label']} joins", status, 200, answer)


def train(who, arena, tz="UTC"):
    offset = int(dt.datetime.now(ZoneInfo(tz)).utcoffset().total_seconds() // 60)
    now = int(time.time() * 1000)
    day, run, workout = today().isoformat(), f"flow-run-{arena['id']}", str(uuid.uuid4())
    changes = [
        {"entity": "run", "entityId": run, "op": "join", "payload": {
            "id": run, "challengeId": f"flow-{arena['id']}", "pinnedVersionId": None,
            "groupChallengeId": arena["id"], "startedOn": day, "endedOn": None, "endReason": None}},
        {"entity": "workout", "entityId": workout, "op": "done", "payload": {"workout": {
            "id": workout, "runId": run, "versionId": None, "day": day,
            "startedAt": now - 240_000, "endedAt": now - 60_000, "tzOffsetMin": offset, "tz": tz,
            "appVersion": "1.0.0", "sets": [{
                "id": str(uuid.uuid4()), "workoutId": workout, "planStep": 0, "exercise": "squat",
                "goal": {"type": "reps", "n": 10}, "reps": 10, "noReps": 0, "heldMs": 0,
                "startedAt": now - 240_000, "endedAt": now - 120_000, "counterVersion": "1.1.0",
                "attempts": [], "metrics": None}]}}},
    ]
    status, answer, _ = http(who, "POST", "/sync", {"changes": changes})
    took = status == 200 and all(result["ok"] for result in answer["results"])
    check(f"{who['label']} trains and the workout syncs", took, True, answer)


def rewind(arena, days):
    ms, a = days * DAY_MS, arena["id"]
    mine = f"(select user_id, id from runs where group_challenge_id = '{a}')"
    d1(f"""
update sets set started_at = started_at - {ms}, ended_at = ended_at - {ms}, received_at = received_at - {ms}
  where (user_id, workout_id) in (select user_id, id from workouts where (user_id, run_id) in {mine});
update workouts set day = date(day, '-{days} days'), started_at = started_at - {ms}, ended_at = ended_at - {ms},
  proof_until = proof_until - {ms}, received_at = received_at - {ms} where (user_id, run_id) in {mine};
update runs set started_on = date(started_on, '-{days} days') where group_challenge_id = '{a}';
update arenas set starts_on = date(starts_on, '-{days} days') where id = '{a}';
update arena_people set joined_on = date(joined_on, '-{days} days'), joined_at = joined_at - {ms} where arena_id = '{a}';
""")


def result_for(who, arena):
    overview(who)
    status, body, _ = http(who, "GET", f"/arenas/{arena['id']}")
    if status != 200 or body.get("result") is None:
        check(f"{who['label']} gets a result", (status, bool(body and body.get("result"))), (200, True), body)
        return {}
    return body["result"]


def outcome(who, arena, payout, out_day, cancelled=None):
    result = result_for(who, arena)
    got = (result.get("payout"), result.get("outDay"), result.get("cancelled"))
    check(f"{who['label']}: paid {payout}, out on day {out_day}", got, (payout, out_day, cancelled), result)


def one_trains(a, b, c):
    before_a, before_b = overview(a)["free"], overview(b)["free"]
    _, arena = publish(a)
    join(b, arena)
    check("the stake is reserved on joining", overview(b)["reserved"], STAKE)
    train(a, arena)
    rewind(arena, 3)
    outcome(a, arena, 2 * STAKE, None)
    outcome(b, arena, 0, 1)
    if (today() - dt.timedelta(days=3)).month != today().month:
        return print("  skip karma: the rewound result landed last month, before this month's reset")
    after_a, after_b = overview(a), overview(b)
    check("the winner's karma grew by at least the stake", after_a["free"] >= before_a + STAKE, True, after_a["free"])
    check("the loser lost the stake, never below 10", after_b["free"], max(10, before_b - STAKE))
    check("nothing stays reserved", (after_a["reserved"], after_b["reserved"]), (0, 0))


def all_train(a, b, c):
    _, arena = publish(a)
    join(b, arena)
    train(a, arena)
    train(b, arena)
    rewind(arena, 3)
    outcome(a, arena, STAKE, None)
    outcome(b, arena, STAKE, None)


def nobody_trains(a, b, c):
    _, arena = publish(a)
    join(b, arena)
    rewind(arena, 10)
    d1(f"update arenas set days = 7 where id = '{arena['id']}';")
    outcome(a, arena, 0, 1)
    outcome(b, arena, 0, 1)
    status, body, _ = http(a, "GET", f"/arenas/{arena['id']}")
    check("a 7-day arena closed on day 1, when nobody was left", body["result"]["endedOn"], body["startsOn"], body)
    check("the stakes are released", overview(a)["reserved"], 0)


def leave_before_start(a, b, c):
    later = today() + dt.timedelta(days=2)
    _, arena = publish(a, start=later)
    join(b, arena)
    status, body, _ = http(b, "POST", f"/arenas/{arena['id']}/leave", {"refund": True})
    check("leaving before the start is accepted", status, 204, body)
    check("and returns the stake", overview(b)["reserved"], 0)
    status, body, _ = http(b, "POST", f"/arenas/{arena['id']}/cancel")
    check("someone who left cannot cancel", status, 404, body)
    before = overview(a)["free"]
    status, body, _ = http(a, "POST", f"/arenas/{arena['id']}/leave", {"refund": True})
    check("the organizer leaves before the start", status, 204, body)
    after = overview(a)
    check("and gets the stake back at once", (after["free"], after["reserved"]), (before + STAKE, 0))


def leave_after_start(a, b, c):
    _, arena = publish(a)
    join(b, arena)
    status, body, _ = http(b, "POST", f"/arenas/{arena['id']}/leave", {"refund": True})
    check("a promised refund after the start is refused", (status, body), (409, {"problem": "started"}))
    check("and the stake stays reserved", overview(b)["reserved"], STAKE)
    status, body, _ = http(a, "POST", f"/arenas/{arena['id']}/cancel")
    check("the organizer cannot cancel after the start", (status, body), (409, {"problem": "started"}))
    status, body, _ = http(b, "POST", f"/arenas/{arena['id']}/leave", {"refund": False})
    check("leaving without a refund is accepted", status, 204, body)
    train(a, arena)
    rewind(arena, 3)
    outcome(a, arena, 2 * STAKE, None)
    outcome(b, arena, 0, 1)
    check("the result says b left rather than missed a day", result_for(b, arena).get("left"), True)


def last_one_standing(a, b, c):
    _, arena = publish(a, days=7, endless=True)
    join(b, arena)
    join(c, arena)
    for trainers in ([a, b, c], [a, b], [a]):
        for who in trainers:
            train(who, arena)
        rewind(arena, 1)
    rewind(arena, 2)
    outcome(a, arena, 3 * STAKE, None)
    outcome(b, arena, 0, 3)
    outcome(c, arena, 0, 2)


def rest_day(a, b, c):
    _, arena = publish(a, days=2, plan=RESTING)
    join(b, arena)
    train(a, arena)
    train(b, arena)
    rewind(arena, 1)
    status, body, _ = http(a, "GET", f"/arenas/{arena['id']}")
    check("day 2 of the challenge reads as rest", (status, body.get("day"), body.get("you", {}).get("today")), (200, 2, "rest"), body)
    rewind(arena, 2)
    outcome(a, arena, STAKE, None)
    outcome(b, arena, STAKE, None)


def endless_month_turn(a, b, c):
    first = today().replace(day=1)
    if today().day < 5:
        return print("  skip: the day after the month turn is not judged before the 5th")
    _, arena = publish(a, days=2, endless=True, plan=RESTING)
    join(b, arena)
    for day in range(1, 6):
        if day % 2 == 1:
            train(a, arena)
            if day < 5:
                train(b, arena)
        rewind(arena, 1)
    start = first - dt.timedelta(days=3)
    rewind(arena, (today() - dt.timedelta(days=5) - start).days)
    outcome(a, arena, 2 * STAKE, None)
    outcome(b, arena, 0, 5)
    ended = result_for(a, arena).get("endedOn")
    check("the ∞ arena ran across the month turn to day 5", ended, (start + dt.timedelta(days=4)).isoformat())


def reset_keeps_reserved_stake(a, b, c):
    if today().replace(day=1) <= FIRST_SEASON:
        return print("  skip: last month is before the first season, so no reset has happened yet")
    x, y = person("x"), person("y")
    _, arena = publish(x, start=today() + dt.timedelta(days=3))
    join(y, arena)
    last_month = today().replace(day=1) - dt.timedelta(days=1)
    d1(f"update arena_people set joined_on = '{last_month.isoformat()}' where arena_id = '{arena['id']}';")
    got = overview(y)
    check("a stake from last month stays reserved, and the reset set free karma to 100", (got["free"], got["reserved"]), (100, STAKE), got)
    z = person("z")
    join(z, arena)
    d1(f"update arena_people set joined_on = '{last_month.isoformat()}' where arena_id = '{arena['id']}' and user_id = '{z['id']}';")
    status, body, _ = http(z, "POST", f"/arenas/{arena['id']}/leave", {"refund": True})
    check("someone who staked last month leaves before the start", status, 204, body)
    got = overview(z)
    check("and gets the stake on top of the reset karma", (got["free"], got["reserved"]), (100 + STAKE, 0), got)
    status, body, _ = http(x, "POST", f"/arenas/{arena['id']}/cancel")
    check("the organizer cancels before the start", status, 204, body)
    got = overview(y)
    check("the refund lands on top of the reset karma at once", (got["free"], got["reserved"]), (100 + STAKE, 0), got)


def own_deadline(a, b, c):
    if not 12 <= dt.datetime.now(dt.timezone.utc).hour < 22:
        return print("  skip: runs from 12:00 to 22:00 UTC, after Berlin's noon and before its midnight")
    _, arena = publish(a, days=3)
    join(b, arena)
    train(a, arena)
    train(b, arena, "Europe/Berlin")
    rewind(arena, 1)
    train(a, arena)
    rewind(arena, 1)
    status, body, _ = http(a, "GET", f"/arenas/{arena['id']}")
    people = {p["name"]: (p["status"], p["outDay"]) for p in body.get("people", [])}
    check("b in Berlin missed yesterday and is out since Berlin's noon, before the day settles everywhere",
          people.get(b["nickname"]), ("out", 2), body)
    check("a, who trained every day, is still in", people.get(a["nickname"]), ("in", None), body)
    _, mine, _ = http(b, "GET", f"/arenas/{arena['id']}")
    check("b's own page says out", mine.get("you", {}).get("status"), "out", mine)
    rewind(arena, 3)
    outcome(a, arena, 0, 3)
    outcome(b, arena, 0, 2)


def public_list(a, b, c):
    _, shown = publish(a, start=today() + dt.timedelta(days=2))
    _, hidden = publish(b, start=today() + dt.timedelta(days=2), public=False)
    listed = [row["code"] for row in overview(c)["listed"]]
    check("a public arena is listed for others", shown["code"] in listed, True, listed)
    check("a private one is not", hidden["code"] in listed, False, listed)
    check("nor is your own", shown["code"] in [row["code"] for row in overview(a)["listed"]], False)
    join(c, shown)
    check("joined, it leaves the list", shown["code"] in [row["code"] for row in overview(c)["listed"]], False)
    status, body, _ = http(None, "GET", "/arenas/public")
    listed = [row["code"] for row in body.get("listed", [])] if status == 200 else body
    check("a fresh install with no session sees the public list", (shown["code"] in listed, hidden["code"] in listed), (True, False), listed)
    check("without the challenge plan in a row", any("plan" in row for row in body.get("listed", [])), False)
    status, body, _ = http(c, "GET", f"/arenas/invite/{hidden['code']}")
    check("the private link opens for anyone with it", (status, body.get("public"), body.get("problem")), (200, False, None), body)
    join(c, hidden)
    for who, arena in ((a, shown), (b, hidden)):
        status, body, _ = http(who, "POST", f"/arenas/{arena['id']}/cancel")
        check(f"{who['label']} cancels", status, 204, body)


def anonymous_aliases(a, b, c):
    _, arena = publish(a, start=today() + dt.timedelta(days=2), public=False)
    join(b, arena)
    guest = person("guest", signed_in=False)
    status, raw, _ = http(guest, "GET", f"/arenas/invite/{arena['code']}")
    text = json.dumps(raw)
    leaks = [s for s in (a["nickname"], b["nickname"], a["id"], b["id"]) if s in text]
    check("an anonymous reader opens the arena", status, 200, raw)
    check("and sees no nickname or account id", leaks, [], text[:300])
    people = raw.get("people", []) if isinstance(raw, dict) else []
    check("everyone shows under an alias", [p["alias"] for p in people], [True, True], people)
    check("the aliases differ", len({p["name"] for p in people}), 2, people)
    _, again, _ = http(person("guest2", signed_in=False), "GET", f"/arenas/invite/{arena['code']}")
    check("and stay the same for another reader", [p["name"] for p in again.get("people", [])], [p["name"] for p in people])
    check("it is asked to sign in to join", raw.get("problem"), "signIn", raw)
    status, bare, _ = http(None, "GET", f"/arenas/invite/{arena['code']}")
    check("a fresh install with no session opens the same page", (status, bare.get("people"), bare.get("problem"), bare.get("free")), (200, people, "signIn", 0), bare)
    status, body, _ = http(guest, "POST", f"/arenas/invite/{arena['code']}/join")
    check("and cannot join", (status, body), (403, {"problem": "signIn"}))
    status, body, _ = http(c, "GET", f"/arenas/invite/{arena['code']}")
    check("a signed-in reader sees nicknames", [p["name"] for p in body.get("people", [])], [a["nickname"], b["nickname"]], body)
    status, body, _ = http(a, "POST", f"/arenas/{arena['id']}/cancel")
    check("the organizer cancels", status, 204, body)


def result_after_month_turn(a, b, c):
    first = today().replace(day=1)
    if today().day < 4:
        return print("  skip: last month's final day is not judged before the 4th")
    if first <= FIRST_SEASON:
        return print("  skip: last month is before the first season, so its arenas count for nothing")
    before_a, before_b = overview(a)["free"], overview(b)["free"]
    _, arena = publish(a)
    join(b, arena)
    train(a, arena)
    rewind(arena, (today() - (first - dt.timedelta(days=1))).days)
    outcome(a, arena, 2 * STAKE, None)
    outcome(b, arena, 0, 1)
    check("the win counts in the month the result arrived", overview(a)["free"], before_a + STAKE)
    check("and so does the loss", overview(b)["free"], max(10, before_b - STAKE))


def refusals(a, b, c):
    _, arena = publish(a)
    status, again = publish(a, arena_id=arena["id"], expect=None)
    check("a retried publish returns the same arena", (status, again.get("id")), (200, arena["id"]))
    check("and reserves one stake only", overview(a)["reserved"], STAKE)
    status, body, _ = http(a, "GET", "/arenas", date=False)
    check("an arena request without the phone's date is refused", (status, body), (400, {"problem": "clock"}))
    status, body = publish(a, start=today() + dt.timedelta(days=61), expect=None)
    check("a start more than 60 days ahead is refused", (status, body), (409, {"problem": "start"}))
    status, body, _ = http(a, "POST", f"/arenas/{arena['id']}/leave", {"refund": False})
    check("the organizer leaves on day 1", status, 204, body)
    guest = person("guest", signed_in=False)
    status, body = publish(guest, expect=None)
    check("an anonymous account cannot publish", (status, body), (403, {"problem": "signIn"}))
    status, body, _ = http(guest, "PUT", "/nickname", {"name": f"flow{secrets.token_hex(3)}"})
    check("or take a nickname", (status, body), (403, {"problem": "signIn"}))
    check("but still reads its karma", overview(guest)["free"], season_start())
    nameless = person("nameless", named=False)
    status, body, _ = http(nameless, "GET", f"/arenas/invite/{arena['code']}")
    check("a signed-in account without a nickname is asked for one", (status, body.get("problem")), (200, "nickname"), body)
    status, body, _ = http(nameless, "POST", f"/arenas/invite/{arena['code']}/join")
    check("and cannot join without it", (status, body), (409, {"problem": "nickname"}))


def old_build(a, b, c):
    status, body, _ = http(a, "GET", "/leaderboard", date=False)
    alone = status == 200 and [row["you"] for row in body["rows"]] == [True] and body["others"] == []
    check("the League tab of an installed build gets a board with only you", alone, True, body)
    status, body, _ = http(a, "PUT", "/leaderboard/visibility", {"visible": True}, date=False)
    check("its visibility switch is accepted", status, 204, body)
    leaver = person("leaver")
    status, body, _ = http(leaver, "DELETE", "/account", date=False)
    check("Delete my data works without the phone's date", status, 204, body)


SCENARIOS = [one_trains, all_train, nobody_trains, leave_before_start, leave_after_start,
             last_one_standing, rest_day, own_deadline, endless_month_turn, reset_keeps_reserved_stake,
             public_list, anonymous_aliases, result_after_month_turn, refusals, old_build]


def clean_up():
    users = ", ".join(f"'{u}'" for u in made["users"]) or "''"
    owned = f"(select id from arenas where owner_id in ({users}))"
    d1(f"""
delete from sets where user_id in ({users});
delete from workouts where user_id in ({users});
delete from runs where user_id in ({users});
delete from arena_people where user_id in ({users}) or arena_id in {owned};
delete from stake_refunds where user_id in ({users});
delete from arenas where owner_id in ({users});
delete from nicknames where user_id in ({users});
delete from deletions where user_id in ({users});
delete from session where user_id in ({users});
delete from user where id in ({users});
""")


def main():
    wanted = sys.argv[1:]
    unknown = set(wanted) - {s.__name__ for s in SCENARIOS}
    if unknown:
        raise SystemExit(f"no scenario called {sorted(unknown)}; there are {[s.__name__ for s in SCENARIOS]}")
    started = time.time()
    try:
        a, b, c = person("a"), person("b"), person("c")
        for scenario in SCENARIOS:
            if not wanted or scenario.__name__ in wanted:
                print(scenario.__name__)
                scenario(a, b, c)
    finally:
        clean_up()
    print(f"\n{'FAILED: ' + '; '.join(failures) if failures else 'all passed'} ({time.time() - started:.0f}s, on {BASE})")
    sys.exit(1 if failures else 0)


main()
