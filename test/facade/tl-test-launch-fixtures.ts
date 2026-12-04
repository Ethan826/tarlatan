// Shared steps of the `tl-test` launch tests: a fixture whose one test file
// runs a given body, and the bound on each test.
// Split from tl-test-launch.test.ts; its full header is in
// tl-test-launch.test.ts.
import { scriptOf } from "./tl-test-harness.ts"
import { type Fixture, makeFixture, unitCommand } from "./tl-test-fixture.ts"

/** A fixture whose one test file, `t/a.test.mjs`, has `body` after the usual
 * imports. */
export const fixtureRunning = (
  body: string,
  command = unitCommand(),
): Fixture => makeFixture({ "t/a.test.mjs": scriptOf(body) }, [command])

/** The bound on each test here, in milliseconds. */
export const testMillis = 30_000
