// The project has no Bun type package; this declares the parts of Bun
// 1.3.6 that test/program/await-heap.test.ts uses to sample the heap
// while `await`'s loop runs (dogfood-22 ruling 13): the `Bun` global's
// `gc`, and `memoryUsage`, merged into the `Process` that
// src/facade/process.d.ts declares. The tests run under Bun (`bun --bun
// vitest`), which provides both.

/** The part of Bun's global object the heap probe uses. */
interface BunHeapGlobal {
  /** Runs the garbage collector; synchronously when `force` is true. */
  gc(force: boolean): void
}

/** Bun's global object, limited to {@link BunHeapGlobal}. */
declare const Bun: BunHeapGlobal

/** The test-only member of the `process` global the heap probe reads. */
interface Process {
  /**
   * The process's memory now, as Node and Bun report it: `heapUsed`, the
   * bytes of the JavaScript heap in use.
   */
  memoryUsage(): { readonly heapUsed: number }
}
