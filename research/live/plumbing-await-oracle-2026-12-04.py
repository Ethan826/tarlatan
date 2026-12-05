"""Exhaustive interleavings of one launcher and one `await`, bounded.

Launcher: 0 -> append end record (1) -> exit (2); or crash from 0 or 1
(exit without/after end). Zombie: an exited launcher not yet reaped
still shows in ps until reaped (modelled by flag `reap_late`).
Owner may append StepEndedByOwner at any time while no end record.
ps may fail on any check. Await loop per design section 2, polled.
Semantics: success iff an end record exists; LauncherGone iff the
launcher exited and no end record exists (none ever will);
EndedByOwner iff owner record and no end record at that read.
"""
import itertools

def run(schedule, ps_fail, zombie_rule, reap_late):
    log = {"end": False, "owner": False}
    L = {"state": 0, "exited": False, "reaped": False}
    sched = iter(schedule)
    def env_step():
        ev = next(sched, None)
        if ev == "L_end" and L["state"] == 0 and not L["exited"]:
            log["end"] = True; L["state"] = 1
        elif ev == "L_exit" and not L["exited"]:
            L["exited"] = True
            if not reap_late: L["reaped"] = True
        elif ev == "reap" and L["exited"]: L["reaped"] = True
        elif ev == "owner" and not log["end"]: log["owner"] = True
    fails = iter(ps_fail)
    for _ in range(12):
        env_step()
        if log["end"]: return "success", dict(log), dict(L)
        if log["owner"]: return "owner", dict(log), dict(L)
        env_step()
        if next(fails, False): continue  # liveness unknown
        visible = not L["reaped"]
        zombie = L["exited"] and not L["reaped"]
        alive = visible and not (zombie_rule and zombie)
        if not alive:
            env_step()
            if log["end"]: return "success", dict(log), dict(L)
            return "gone", dict(log), dict(L)
    return "waiting", dict(log), dict(L)

def check(zombie_rule):
    events = ["L_end", "L_exit", "reap", "owner", None]
    problems = set(); runs = 0
    for n in range(0, 6):
        for sched in itertools.product(events, repeat=n):
            for fails in itertools.product([False, True], repeat=3):
                for reap_late in (False, True):
                    runs += 1
                    res, log, L = run(sched, fails, zombie_rule, reap_late)
                    if res == "success" and not log["end"]: problems.add(("false success", sched))
                    if res == "gone" and (log["end"] or not L["exited"]): problems.add(("false gone", sched, fails, reap_late))
                    # liveness: launcher exited, schedule exhausted, ps works after -> must not wait forever
                    if res == "waiting" and L["exited"] and not any(fails[1:]) and reap_late is False:
                        problems.add(("waits on exited launcher", sched))
                    if res == "waiting" and L["exited"] and reap_late and zombie_rule and not any(fails):
                        problems.add(("waits on zombie", sched))
                    if res == "waiting" and L["exited"] and reap_late and not zombie_rule and "reap" not in sched:
                        problems.add(("waits on zombie (no rule)", sched))
    return runs, problems

for rule in (True, False):
    runs, p = check(rule)
    kinds = sorted({x[0] for x in p})
    print("zombie_rule" if rule else "no zombie rule", "runs", runs, "problem kinds", kinds, "e.g.", next(iter(p), None))
