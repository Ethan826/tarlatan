// Shared steps of the test-launch run tests: the schema decoding a launch file
// and a launch file read at a path.
// Split from test-launch-run.test.ts; its full header is in
// test-launch-writes.test.ts.
import { Schema } from "effect"
import { readFileSync } from "node:fs"
import { TestLaunch } from "../../src/domain/test-runs.ts"

export const DecodedLaunch = Schema.fromJsonString(TestLaunch)

/** The launch file at `path`, decoded as Domain's `TestLaunch`. */
export const launchAt = (path: string) =>
  Schema.decodeUnknownEffect(DecodedLaunch)(readFileSync(path, "utf8"))
