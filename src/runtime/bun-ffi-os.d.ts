// The parts of Bun's built-in `bun:ffi` and of `node:os` that the full
// flush uses (Bun 1.4.5; docs/dependency-intake.md, "bun:ffi"), declared
// here because the project installs no Bun or Node type package
// (bun-sqlite.d.ts). `bun:ffi` is marked experimental by Bun; the
// declarations cover two C types and two calls, and
// test/program/production-flush.test.ts loads and calls the real binding.
declare module "bun:ffi" {
  /** The C types this project binds: a 32-bit `int` and a pointer. */
  export type FfiType = "i32" | "ptr"

  /** One C function's fixed arguments and its return type. */
  export interface FfiSignature {
    readonly args: ReadonlyArray<FfiType>
    readonly returns: FfiType
  }

  /** An opened library: each bound symbol as a function. */
  export interface Library<Name extends string> {
    /**
     * The bound functions. An `i32` comes back as a number; a `ptr` as the
     * address, or null for a null pointer.
     */
    readonly symbols: Readonly<
      Record<Name, (...args: ReadonlyArray<number>) => number | null>
    >
  }
}

declare module "bun:ffi" {
  /**
   * Opens the shared library `name` with dlopen(3) and binds each of
   * `symbols`; throws when the library cannot be opened or a symbol is
   * not in it.
   */
  export function dlopen<Name extends string>(
    name: string,
    symbols: Readonly<Record<Name, FfiSignature>>,
  ): Library<Name>

  /** Reads of native memory at an address. */
  export const read: {
    /** The 32-bit signed integer at `pointer` plus `offset` bytes. */
    i32(pointer: number, offset: number): number
  }
}

declare module "node:os" {
  /**
   * The operating system's name as Node reports it: "darwin" on macOS,
   * "linux" on Linux. The full flush's mechanism is chosen from it
   * (dogfood-38 ruling 2).
   */
  export function platform(): string
}
