// The project has no Bun type package; this declares the parts of Bun
// 1.3.6 that test/program/await-heap.test.ts uses to sample the heap
// while `await`'s loop runs (dogfood-22 ruling 13): the `Bun` global's
// `gc`, and `memoryUsage`, merged into the `Process` that
// src/facade/process.d.ts declares. It also declares `Bun.YAML.parse`,
// with which test/docs/check-workflow.test.ts reads `check.yml`
// (dogfood-39 ruling 6) and test/docs/check-parallel-workflow.test.ts
// reads `check-parallel.yml`, returning `unknown` for a Schema to decode. The
// tests run under Bun (`bun --bun vitest`), which provides all three.

/** The part of Bun's global object the heap probe uses. */
interface BunHeapGlobal {
  /** Runs the garbage collector; synchronously when `force` is true. */
  gc(force: boolean): void
}

/** The part of Bun's global object the workflow test uses. */
interface BunYamlGlobal {
  /** Bun's YAML module. */
  readonly YAML: {
    /** Parses YAML text; the value is unknown until a Schema decodes it. */
    parse(text: string): unknown
  }
}

/** Bun's global object, limited to the members the tests declare. */
declare const Bun: BunHeapGlobal & BunYamlGlobal

/** The test-only member of the `process` global the heap probe reads. */
interface Process {
  /**
   * The process's memory now, as Node and Bun report it: `heapUsed`, the
   * bytes of the JavaScript heap in use.
   */
  memoryUsage(): { readonly heapUsed: number }
}
