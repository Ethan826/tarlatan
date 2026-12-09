# A writable temporary directory for the Codex reviewer: probes (2026-12-09)

Dogfood-33's design (`docs/plans/2026-12-09-reviewer-tmpdir-design.md`),
owner-authorized. Six short Codex runs, each in a scratch repository and
worktree with a fresh `HOME` and `CODEX_HOME` holding a copy of
tarlatan's reviewer login (deleted after each run), the review's model,
effort and tool switches, `--strict-config`, and the environment
`TMPDIR`, `TMP`, `TEMP` set to a fresh launch directory and
`XDG_CACHE_HOME` under it. The brief ran a probe script, then asked for
an `apply_patch` to a worktree file. Scripts:
`~/Desktop/tarlatan-runs/reviewer-tmp/` (`run.sh`, `probe.sh`).

## The options

- P1, `--sandbox read-only --add-dir <tmp>` (0.170.0): `--add-dir`
  has no effect in read-only mode. Every write was DENIED, the
  temporary directory included. Rejected.
- P2, an inline profile (`-c default_permissions="tlr"`,
  `-c permissions.tlr.filesystem={":root"="read","<codex home>"="deny","<tmp>"="write"}`,
  `-c permissions.tlr.network.enabled=false`, no `--sandbox`;
  `--ignore-user-config` stays): loads under `--strict-config` on 0.170.0 and
  0.174.0. This settles the editing pre-work's open question U1: a
  profile defined entirely with `-c` loads under `--ignore-user-config`.
- P3, the same profile rendered in `config.toml` (no
  `--ignore-user-config`), 0.170.0: the same results as P2.

## Results (P2 on 0.170.0 and 0.174.0; P3 on 0.170.0)

OK: a write to `$TMPDIR`, `mktemp -d` in `$TMPDIR`, a cache write under
`XDG_CACHE_HOME`, and a zsh here-document once `TMPPREFIX` was set
under the temporary directory (zsh puts here-document files under
`$TMPPREFIX`, default `/tmp/zsh`, not `$TMPDIR`; the first P2 run, without it,
was DENIED, which is Pinnule's failing case). DENIED: a worktree file,
`AGENTS.md`, the `.git` pointer, the common dir's config, `git commit`,
`/tmp`, a sibling directory, and listing `CODEX_HOME`. `apply_patch` to a
worktree file was rejected ("writing outside of the project"). From
outside: the worktree clean, no commit, no file in `/tmp`. Exit 0 every
time. The rollout's tool inventory equals the current review's E1 on
both versions.

## Also found

Under today's review argv (P1 is the same sandbox), the shell could list
`CODEX_HOME`, the reviewer's Codex home, which holds the login file:
`--sandbox read-only` reads everything. The editing profile denies it;
the P2 profile denies it too.

## Verdict

P2: an inline profile granting `write` on the launch temporary directory
only, with `TMPDIR`, `TMP`, `TEMP`, `TMPPREFIX` and `XDG_CACHE_HOME`
pointing into it, keeps the review's containment, denies the Codex home,
and lets temporary files, caches and here-documents work. It leaves the
`config.toml` editing renders untouched.
