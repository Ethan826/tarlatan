// Child fixture (dogfood-38 gate mxjwh3kh-ye3ger F3): flushes the files at
// argv[0] and argv[1] through one full flush built over production's calls
// with only the loader replaced, by a native whose `fcntl` fails with
// ENOTSUP. Both flushes fall back to fsync, and the first writes its notice
// through production's own warning sink, so the parent reads the process's
// real stderr.
import { closeSync, openSync } from "node:fs"
import {
  fullFlushWith,
  productionFlushCalls,
} from "../../../src/runtime/full-flush.ts"
import { enotsup, failingWith } from "../flush-spies.ts"
import { withArgs } from "./child-args.ts"

withArgs((first, second) => {
  const flush = fullFlushWith({
    ...productionFlushCalls,
    load: () => failingWith(enotsup),
  })
  ;[first, second].forEach((path) => {
    const descriptor = openSync(path, "w")
    flush(descriptor, path)
    closeSync(descriptor)
  })
})
