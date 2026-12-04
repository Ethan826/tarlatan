import {
  type Fixture,
  makeFixture,
  scriptOf,
  unitCommand,
} from "./tl-test-harness.ts"

/** A fixture whose one test file, `t/a.test.mjs`, has `body` after the usual
 * imports. */
export const fixtureRunning = (
  body: string,
  command = unitCommand(),
): Fixture => makeFixture({ "t/a.test.mjs": scriptOf(body) }, [command])

/** The bound on each test here, in milliseconds. */
export const testMillis = 30_000
