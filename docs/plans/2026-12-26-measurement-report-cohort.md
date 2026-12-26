# Launches in the historical cohort

This table goes with `2026-12-26-measurement-report.md`. It counts the
cohort's 1,118 session launches by client, role, scope, position, family
of task, and client version. Any combination not listed had no launches.
The 70 reviews of task files, all by Codex, are not counted here.

"First usable" is the place in a session before any usable review, and
counts attempts there that turned out unusable. After that, "gate" is a
whole-tree review by the client that the session's policy named for its
gate, and "between" is any other review. "Unlabeled" means that the two
labelers disagreed on the family.

| Client | Role | Scope | Position | Family | Version | Launches |
|---|---|---|---|---|---|---:|
| Claude | corrector | n/a | n/a | documentation | 2.1.331 | 26 |
| Claude | corrector | n/a | n/a | formal | 2.1.331 | 3 |
| Claude | corrector | n/a | n/a | software-tooling | 2.1.331 | 326 |
| Claude | corrector | n/a | n/a | unlabeled | 2.1.331 | 14 |
| Claude | corrector | n/a | n/a | unlabeled | not recorded | 1 |
| Claude | implementer | n/a | n/a | documentation | 2.1.331 | 4 |
| Claude | implementer | n/a | n/a | formal | 2.1.331 | 1 |
| Claude | implementer | n/a | n/a | software-tooling | 2.1.331 | 116 |
| Claude | implementer | n/a | n/a | software-tooling | not recorded | 2 |
| Claude | implementer | n/a | n/a | unlabeled | 2.1.331 | 4 |
| Claude | reviewer | since-last | between | documentation | 2.1.331 | 24 |
| Claude | reviewer | since-last | between | formal | 2.1.331 | 3 |
| Claude | reviewer | since-last | between | software-tooling | 2.1.331 | 136 |
| Claude | reviewer | since-last | between | unlabeled | 2.1.331 | 13 |
| Claude | reviewer | whole | between | software-tooling | 2.1.331 | 6 |
| Claude | reviewer | whole | first usable | software-tooling | 2.1.331 | 8 |
| Claude | reviewer | whole | gate | software-tooling | 2.1.331 | 3 |
| Codex | corrector | n/a | n/a | software-tooling | 0.174.0 | 2 |
| Codex | implementer | n/a | n/a | software-tooling | 0.174.0 | 1 |
| Codex | reviewer | whole | first usable | documentation | 0.170.0 | 3 |
| Codex | reviewer | whole | first usable | documentation | 0.174.0 | 1 |
| Codex | reviewer | whole | first usable | formal | 0.170.0 | 1 |
| Codex | reviewer | whole | first usable | software-tooling | 0.170.0 | 49 |
| Codex | reviewer | whole | first usable | software-tooling | 0.174.0 | 21 |
| Codex | reviewer | whole | first usable | software-tooling | not recorded | 37 |
| Codex | reviewer | whole | first usable | unlabeled | 0.170.0 | 2 |
| Codex | reviewer | whole | first usable | unlabeled | 0.174.0 | 1 |
| Codex | reviewer | whole | first usable | unlabeled | not recorded | 1 |
| Codex | reviewer | whole | gate | documentation | 0.170.0 | 9 |
| Codex | reviewer | whole | gate | documentation | 0.174.0 | 4 |
| Codex | reviewer | whole | gate | formal | 0.170.0 | 2 |
| Codex | reviewer | whole | gate | software-tooling | 0.170.0 | 170 |
| Codex | reviewer | whole | gate | software-tooling | 0.174.0 | 46 |
| Codex | reviewer | whole | gate | software-tooling | not recorded | 66 |
| Codex | reviewer | whole | gate | unlabeled | 0.170.0 | 6 |
| Codex | reviewer | whole | gate | unlabeled | 0.174.0 | 5 |
| Codex | reviewer | whole | gate | unlabeled | not recorded | 1 |

Missing records:

| Record | Claude | Codex |
|---|---:|---:|
| Client version | 3 | 105 |
| Raw output | 3 | 1 |
| Handoff | 3 | 1 |
| Running time | 3 | 1 |
| Cost or tokens | 3 | 5 |

The logs have no rollout file for any Claude launch, or for 105 of
Codex's.
