# Paired ordinary-work reviews: not run (plan and cost, 2026-12-23)

Status: closed. The owner chose option 1 on 2026-12-23: the paired
reviews of protocol item 3 are not run, for the reason below. Nothing
here was built or launched. Written by Claude; Codex has not read it.

The owner also ruled on 2026-12-23 that the live draws end with wave w2,
and that no wave w3 is opened. The study's report is written after w2's
last outcome is recorded, from the cohort, the seeded panel and the live
draws. Under protocol item 10 it makes no production recommendation.

## Recommendation: do not run it as designed

The design can hardly ever answer its own question. The decision rule
(item 10) needs a 15-point lead whose exact 95% interval excludes zero.
With 12 pairs, the frozen `paired_difference_interval` excludes zero only
when one client leads by 7 among the pairs where the two differ: 7 to 0,
8 to 1, and so on. The chance that 12 pairs get there:

| If the true rates are | Chance |
|---|---|
| those the seeded panel saw (Codex only 6 of 19, Claude only 1 of 19) | 4% |
| Codex only 45%, Claude only 5% | 20% |
| Codex only 50%, Claude only never | 39% |
| Codex only 60%, Claude only never | 67% |

These count the interval alone. The rule also requires the lead to
survive dropping any one target and the unfavorable scoring of unresolved
claims, so the real chances are no higher. The likely report is "open".

The protocol was signed and approved without this calculation. It should
have been made then, and again before Claude recommended this arm on
2026-12-23.

An open result would leave practice as it is: both clients review, and
Codex holds the gate. The seeded panel already gives weak support for
that, and it found the clients partly complementary: either one alone
missed bugs that the other caught (17 of 19 found by at least one).

## Options

1. **Stop here (recommended).** Finish w2, write the study's report from
   the cohort, the panel and the live draws, and record this arm as not
   run, with the reason. No more review launches.
2. **Run it as designed, as description only.** Agree in advance that it
   will not decide anything. It would show what each client finds on
   ordinary work, and how `whole` compares with `since-last`.
3. **A second seeded panel.** A rough normal approximation at the first
   panel's rates gives about 40 pairs for 80% power; the exact interval
   needs more. It supports a claim about planted bugs only, unless the
   protocol is amended, which needs Codex's signature.

## What option 2 takes

Already written: launch caps, the evidence ledger, packets, the matcher,
the analysis, checkpoint slots and review order. `run_panel.py` rebuilds
briefs and hides the study from reviewers, and can be adapted.

Still to write, test and freeze:

- enrollment of a session into a checkpoint slot before implementation;
- the freeze of a snapshot at its checkpoint: tree, task, brief, checks;
- a runner for paired launches, `whole` and `since-last`;
- the ledger's adapter, which runs the frozen checks and the witnesses;
- the rules for who writes a witness, how materiality is judged, and when
  two clients' claims are the same defect. The protocol sets the
  principles, not the procedure.

Codex and Claude check each other's scripts on fixtures before the
freeze (Round 2 E).

| Cost | Amount |
|---|---|
| Review launches | at most 32: 24 `whole` and 8 `since-last`, 16 per client (approved 2026-12-14) |
| Claude reviews | about $12 at the panel's mean of $0.73; $26 if each cost the panel's maximum of $1.62 |
| Codex reviews | 16, on the plan |
| Witness and judge launches | extra; needs its own cap, not yet estimated |
| Owner | up to 30 minutes a week of spot checks |
| Targets | 12 distinct sessions, each enrolled before it starts |

The cutoff is 2027-01-10, 18 days away, and the scripts come first, so 12
sessions may not arrive.

Two choices would need the owner: keep `claude-opus-5-5` and
`gpt-6.2-sol`, as the panel used (recommended, for comparison), or move
to newer models; and the witness and judge cap.

To disclose in any report: deviation 2 unmasked the panel early, so
whoever writes the witnesses may already know which client did better.
