// Test harness for the production composition (plan "Injected
// capabilities"; batch review B02 to B10): a disposable layout with an
// owner repository, a state directory, a ledger directory and a
// configuration file, and the CLI's `main` run over it exactly as the
// entry runs it. The clients are fake executables on the PATH the test
// passes as tarlatan's environment: `claude` and `codex` answer
// `--version` with the pins, record their argv and what they were given,
// run an optional shell action in their working directory, and print a
// recorded-shape successful run; `codex` also writes its rollout under
// its `CODEX_HOME`. `openedSession` first gives the state directory the
// reviewer's Codex home with a stand-in login (dogfood-9), as the owner's
// one-time login would; a fresh layout has none, so a command refused
// for its layout leaves the state directory empty (finding F10), and
// `openedSessionWithoutHome` leaves the home to the test. No live client
// runs. The harness lives in the `production-harness-*` modules; this one
// keeps every name reachable from its original path.
export { endToEndMillis, pins } from "./production-harness-clients.ts"
export type { CliRun, Layout } from "./production-harness-layout.ts"
export {
  configOf,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
export {
  capturing,
  cli,
  failureTag,
  openedSession,
  openedSessionWithoutHome,
  succeeded,
} from "./production-harness-run.ts"
export type { CliOptions } from "./production-harness-run.ts"
export {
  ledgerPath,
  ledgerRowsAt,
  loggedEvents,
  recorded,
} from "./production-harness-ledger.ts"
