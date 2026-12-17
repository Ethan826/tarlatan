# Wave 1 frozen scripts

Frozen before the first draw (amendment 1, "Code and freeze"): the
measurement repository at commit `e1f36754712a67771401573209efc226c232115c`. Codex wrote the scripts;
Claude wrote the Round 2 E fixtures from the interface and checked them
with mutants. Any later change to these files is a deviation that the
report names.

| File | SHA-256 |
|---|---|
| `scripts/enroll.py` | `ae89ac1459142f0c616b0c75e01ef3663b7b2c8731ed64a09f0fb67dc472ff9a` |
| `scripts/analyze.py` | `45e25b10f8c90661399f29aa7459ff264b326b8ee8fc1100f33453b1c3cf83f6` |
| `study.json` | `8f19a27c2e94ebec2e3f3864a48c04483a409f50fd717d0fbdc57ce1bda9f805` |
| `tests/test_enroll.py` | `c1ef8f7b927997eb99b33b728156e096a5df7ce3c08e11bf4d2ad40fdbb0f1b6` |
| `tests/test_analyze.py` | `e1af3e711ffe9876a31dca14589ece7ac8b606dd3ff380e571e0e67ff1f9ec76` |
| `tests/test_fixtures_claude_live.py` | `6782b6c85ce075e93f6289513d92c1c473b67cdb1abdb5d25131ecc7b7814f1e` |

## Changed before the second draw (2026-12-16)

A second Claude review, on 2026-12-16, found that the live path wrote a
draw to the local log before pushing its anchor (amendment 1, "Anchor").
It also found smaller gaps: the coordinator could never complete an
unresolved outcome (item 8), the live path accepted unknown targets at
screening (item 11), and `analyze.py` read the stored success flag
instead of recomputing it from the evidence. Codex changed the scripts
and their tests, and tightened outcome updates and anchor matching after
checking this text; Claude checked the changes with the reviewer's
probes and four mutants. The coordinator discloses this mid-wave change
as a deviation in the report. The live path logged Fourth Out's V01 draw
and outcome under the earlier scripts. The changed scripts read the
existing live log as it stands, those two events included, and do not
rewrite it. The measurement repository is now at commit
`505558179b90ef113fa6f0f41ec1df67a3a9a9d3`.

| File | SHA-256 |
|---|---|
| `scripts/enroll.py` | `b90d0577f337d1192e9f97904ff557ffa3ebee70a1f39f50cc117bd30e714d20` |
| `scripts/analyze.py` | `719c3f702ebb150b8133aecb53fcfb83bf5e18e19b8de4420b8db67c3db7f34d` |
| `study.json` | `8f19a27c2e94ebec2e3f3864a48c04483a409f50fd717d0fbdc57ce1bda9f805` (unchanged) |
| `tests/test_enroll.py` | `cf05fdac48de886c292f3bc0088614239081a1ad538e8475f6e27a8f7bddce7c` |
| `tests/test_analyze.py` | `515eb2eab8fa5af94f776c10f5391fd19bf617fc61ce6a6e518d4e19da612838` |
| `tests/test_fixtures_claude_live.py` | `6782b6c85ce075e93f6289513d92c1c473b67cdb1abdb5d25131ecc7b7814f1e` (unchanged) |

## `study.json` changed at the panel freeze (2026-12-17)

The seeded panel's freeze changed `study.json` only in
`models.review.codex` and `models.judge.codex`, from `gpt-6.3-astra` to
`gpt-6.2-sol` (owner). The live path does not read those keys; the
wave's models are recorded in its freeze event. `scripts/enroll.py` and
`scripts/analyze.py` are unchanged, so the hashes above still hold for
them. The measurement repository is now at commit
`0e75ee4e97d1173c186f2ea39755e95de634aa82`.

| File | SHA-256 |
|---|---|
| `study.json` | `e830403f65db8eaca072052fb0a28daba8abee56589982dfa8072a0f3f1d84a3` |
