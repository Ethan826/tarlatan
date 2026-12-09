# A model the login does not offer (2026-12-09)

Dogfood-31 ruling 9, owner-authorized. One run each of Codex 0.170.0 and
0.174.0 with the review argv (`--sandbox read-only`,
`--ignore-user-config`, `--strict-config` and the tool switches) and
`-m gpt-not-offered-probe`, in a scratch repository with a fresh `HOME`
and `CODEX_HOME` holding a copy of tarlatan's reviewer login (a ChatGPT
login), deleted after each run. Script:
`~/Desktop/tarlatan-runs/model-refused/run.sh`. The `--json` streams are
beside this file (`model-refused-2026-12-09/codex-0.170.0.jsonl`,
`codex-0.174.0.jsonl`); they hold no credential.

Both versions wrote the same events and exited 1, with nothing on stderr
but Codex's stdin notice:

1. `thread.started`;
2. an `item.completed` of type `error`: "Model metadata for
   `gpt-not-offered-probe` not found. Defaulting to fallback metadata;
   this can degrade performance and cause issues.";
3. `turn.started`;
4. an `error` event and a `turn.failed`, both with the message "The
   'gpt-not-offered-probe' model is not supported when using Codex with
   a ChatGPT account."

No turn completed and no tokens were reported. The words that identify
the case are "model is not supported when using Codex with", in the
`error` and the `turn.failed`, with the model's name quoted before them;
the earlier metadata item also appears for a model Codex does not know
but the login may still offer, so it is not the signal. GitHub #1's
`Unclassified` task review on the work machine fits this stream.
