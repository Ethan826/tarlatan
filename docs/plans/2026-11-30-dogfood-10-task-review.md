# Review of the dogfood-10 task draft (2026-11-30)

A fresh Opus review agent read the first draft of the dogfood-10 task
(`tl-test` on its own) against 293aae5, read-only, with no git, no test
runs and no client runs, and with Node 26.6.0 experiments in a scratch
directory (160,765 tokens). The coordinator checked B1, B3, B4, B5 and
I1 against the code (`eslint.rules.js` `mayImport` and `cliEntrypoint`,
`test/runtime/process-gate-scan.ts` `entryModule`, the design's
"Network reach", `test/lint/fixtures.test.ts`).

Blocking: B1, the command's environment held no `PATH`, `HOME` or proxy
variables, so no real runner could start, contrary to the design's
"Network reach" (owner decision); B2, re-raising the signal is a `kill`
of `tl-test`'s own pid, outside the guard and outside ruling 7 of the
design (owner decision); B3, the facade may not import Runtime, so a
Program module wires the run; B4, only `src/facade/main.ts` may run an
Effect (`cliEntrypoint`), so the coordinator extends it; B5, joining the
process gate's list does not allow `process.kill`, `pid` or `on`: the
scanner has one entry module and one member list, and the type
declarations (`process.d.ts`, `node-child-process.d.ts`) must widen.

Important: I1, the coordinator's lint change breaks
`test/lint/fixtures.test.ts` until Domain exists, and AGENTS.md's count
of closed names changes; I2, the holder must ignore SIGTERM, report
"could not start", start with a minimal environment, and the case of a
holder killed by the command (`kill(0, SIGKILL)` from inside the group)
has no outcome (owner decision); I3, every run lasts at least the grace
period, since nothing can see that the group is empty (owner decision);
I4, the design's oracle bound (arguments up to 12 characters over five
symbols, about 2.4e8) cannot finish (owner decision on the bound); I5,
the `/private/tmp/claude-` refusal cannot be tested end to end on Linux,
and fixtures under the sandbox's `TMPDIR` would hit it; I6, no seam to
plant a link or FIFO at the output path; I7, three rows whose
counterexample does not separate the fact (SIGTERM ignored, hostile
directory, linked parent); I8, missing facts (the 60-line cut, C5's time
bound, SIGINT and SIGHUP, interruption during cleanup, no arguments,
`ExtraFlag` before decoding); I9, how tests find Node, and
`process.argv[0]` for the holder.

Minor: M1, picomatch `windows: false`; M2, synchronous writes of the
tail and result line; M3, the printed refusal and DID NOT START reasons;
M4, which directory `TMPDIR` names; M5, no `setsid` command on macOS,
SIGSEGV and the crash reporter, a self-sent SIGTERM as the KILLED case;
M6, `a/` as a plain-path case.

Checked and fine: Node 26.6.0 imports every module under
`src/domain`, `features`, `format` and `runtime` with `effect`, without
type-stripping warnings; five Runtime modules import `bun:` and must
stay outside `tl-test`'s graph; picomatch 4.0.7 behaves as the draft
expects; no new vocabulary value collides; Linux CI works once Node is
set up.

The owner's decisions and the coordinator's text fixes are recorded in
the task.
