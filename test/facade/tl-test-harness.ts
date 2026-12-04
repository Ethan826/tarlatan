// Test helper for running `tl-test` end to end under Node (dogfood-10,
// step 3): Node is found once on PATH and must be Node 26 or later and not
// Bun (`bun --bun` puts a `node` that is Bun first on PATH), and every run
// spawns it by that absolute path on src/facade/tl-test.ts. A fixture is a
// fresh directory under the system's temporary directory holding a
// worktree, the launch's temporary directory, a launch file written by
// hand and a directory for markers. Inside the agent's sandbox the
// temporary directory lies under /private/tmp/claude-<uid>, so these runs
// come back DID NOT START there; the owner's check runs them.
//
// Each fixture's test file is a small `.mjs` script that `node` runs as
// the command, built from the pieces in tl-test-scripts.ts, which this
// module re-exports. A test sends a signal only to the `tl-test` it
// started.

export {
  baseEnv,
  hardKill,
  node,
  runBoundMillis,
  tlTestScript,
} from "./tl-test-environment.ts"
export {
  makeFixture,
  unitCommand,
  writeLaunch,
  writeUnder,
  type Fixture,
} from "./tl-test-fixture.ts"
export {
  finished,
  linesOf,
  runBounded,
  runTlTest,
  startTlTest,
  type Finished,
  type Started,
} from "./tl-test-running.ts"
export {
  beatHere,
  beatTimes,
  beats,
  beatsAcross,
  faultOwnGroupByParent,
  hang,
  heartbeatSource,
  killOwnGroupByParent,
  leaveDeafHeartbeat,
  leaveHeartbeat,
  leaveStubbornHeartbeat,
  lingerMillis,
  mark,
  scriptOf,
  signalOwnGroupByParent,
} from "./tl-test-scripts.ts"
