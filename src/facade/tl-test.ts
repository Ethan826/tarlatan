// `tl-test`'s entry statement (design, "The runner, `tl-test`"; dogfood-10
// rulings 1 and 10): run by Node by absolute path, never by Bun, as
// `node <release>/src/facade/tl-test.ts <launch file> <name> <file>...`
// (A5). Like src/facade/main.ts it may reference `process` only as
// `process.argv`, `process.env` and `process.exit` (the process gate's
// entry table), and it runs one Effect. It passes its argv and
// environment to Program's `runTestEntry`, which decides and prints
// everything, and exits with the code it returns. It imports Program
// only, and nothing in its graph imports a `bun:` module.
import { Effect } from "effect"
import { runTestEntry } from "../program/test-run.ts"

const status = await Effect.runPromise(runTestEntry(process.argv, process.env))
process.exit(status)
