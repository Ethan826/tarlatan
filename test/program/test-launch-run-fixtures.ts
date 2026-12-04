import { Schema } from "effect"
import { readFileSync } from "node:fs"
import { TestLaunch } from "../../src/domain/test-runs.ts"

export const DecodedLaunch = Schema.fromJsonString(TestLaunch)

/** The launch file at `path`, decoded as Domain's `TestLaunch`. */
export const launchAt = (path: string) =>
  Schema.decodeUnknownEffect(DecodedLaunch)(readFileSync(path, "utf8"))
