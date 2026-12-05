import json, sys, glob, math
files = [f for d in sys.argv[1:] for f in glob.glob(d + "/*.raw.jsonl")]
stats = dict(files=0, claude=0, multi=0, falls=0, since_mismatch=0, tok_mismatch=0, codex=0, codex_multi=0, no_result=0)
bad = []
for f in files:
    stats["files"] += 1
    results, turns = [], []
    with open(f, "rb") as h:
        for raw in h:
            try: e = json.loads(raw)
            except Exception: continue
            if not isinstance(e, dict): continue
            if e.get("type") == "result": results.append(e)
            if e.get("type") == "turn.completed": turns.append(e)
    if turns:
        stats["codex"] += 1; stats["codex_multi"] += len(turns) > 1
    if not results:
        stats["no_result"] += not turns; continue
    stats["claude"] += 1
    if len(results) > 1: stats["multi"] += 1
    totals = [r.get("total_cost_usd") for r in results]
    if any(b is not None and a is not None and b < a - 1e-9 for a, b in zip(totals, totals[1:])):
        stats["falls"] += 1; bad.append(("falls", f, totals))
    since = [r.get("model_usage_since_last_result") for r in results]
    if len(results) > 1 and all(s is not None for s in since):
        ssum = sum(v.get("costUSD", 0) for s in since for v in s.values())
        if not math.isclose(ssum, totals[-1], rel_tol=1e-6, abs_tol=1e-6):
            stats["since_mismatch"] += 1; bad.append(("since", f, ssum, totals[-1]))
    mu = results[-1].get("modelUsage") or {}
    out_last = sum(v.get("outputTokens", 0) for v in mu.values())
    out_sum = sum((r.get("usage") or {}).get("output_tokens", 0) for r in results)
    if mu and out_last != out_sum:
        stats["tok_mismatch"] += 1; bad.append(("tokens", f, out_last, out_sum, len(results)))
print(stats)
for b in bad[:12]: print(b)
