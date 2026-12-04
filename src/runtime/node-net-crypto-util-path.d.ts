// The ambient declarations of `node:net`, `node:crypto`, `node:util` and
// `node:path` that the Runtime layer uses: the `Socket` over an inherited
// descriptor, the digest, the text decoder and encoder, and `dirname`.
// node-child-process.d.ts says why the project declares them itself.
declare module "node:net" {
  /**
   * A socket over a descriptor the process inherited: the holder's fd 3
   * to `tl-test` (dogfood-10 ruling 5). Only the members the holder uses.
   */
  export class Socket {
    /**
     * Wraps the inherited descriptor `fd`: the holder's fd 3, for reading
     * and writing, or `tl-test`'s stdout, for writing only (`readable:
     * false`), as Node wraps its own `process.stdout`, which puts the
     * descriptor in nonblocking mode and writes from the event loop (the
     * owner's ruling R4(b)). Throws when `fd` is not a pipe or a socket,
     * such as a regular file or a terminal.
     */
    constructor(options: {
      readonly fd: number
      readonly readable: boolean
      readonly writable: true
    })
    /** Delivers what arrives as UTF-8 text rather than bytes. */
    setEncoding(encoding: "utf8"): Socket
    /** Calls `listener` with each chunk of text as it arrives, in order. */
    on(event: "data", listener: (chunk: string) => void): Socket
  }
}

declare module "node:net" {
  export interface Socket {
    /**
     * Emitted on a failure of the socket, and once it has closed, as when
     * `tl-test` died.
     */
    on(event: "error" | "close", listener: () => void): Socket
    /**
     * Queues `text` to be sent, as UTF-8; false when the buffer is full.
     * With `callback`, calls it once `text` was written to the
     * descriptor, with no error, or with the error that stopped it, such
     * as EPIPE; never while the reader does not drain (ruling R4(b)).
     */
    write(
      text: string,
      callback?: (error?: { readonly message: string } | null) => void,
    ): boolean
  }
}

declare module "node:crypto" {
  /**
   * A running digest; feed it with {@link Hash.update}, then read it once with
   * {@link Hash.digest}.
   */
  export interface Hash {
    /**
     * Adds `data` to the digest: bytes as they are, a string as its UTF-8
     * bytes. Returns the same digest.
     */
    update(data: string | Uint8Array): Hash
    /** The finished digest's raw bytes; the digest cannot be updated after. */
    digest(): Uint8Array
    /** The finished digest as lower-case hexadecimal. */
    digest(encoding: "hex"): string
  }
  /**
   * Starts a digest with the platform's implementation of `algorithm`:
   * "sha1" for git's blob ids (plan A2), "sha256" for state-file hashes
   * (plan A1).
   */
  export function createHash(algorithm: "sha1" | "sha256"): Hash
}

declare module "node:util" {
  /**
   * The WHATWG text decoder. With `fatal: true` {@link TextDecoder.decode}
   * throws a TypeError on bytes that are not valid UTF-8 instead of
   * replacing them with U+FFFD, as it does with `fatal: false` (the
   * lenient read of `ps` and the version output, dogfood-15, and of
   * `tl-test`'s output tail, dogfood-10); with `ignoreBOM: true` a leading
   * byte order mark is kept as U+FEFF instead of being dropped.
   */
  export class TextDecoder {
    /**
     * With `fatal: false`, the lenient decoder `tl-test` reads its
     * output's tail with (dogfood-10 ruling 12) and `ps` and the version
     * read read their output with (dogfood-15): bytes that are not UTF-8
     * become U+FFFD.
     */
    constructor(
      label: "utf-8",
      options: { readonly fatal: boolean; readonly ignoreBOM: true },
    )
    /** The text of `bytes`; throws as the constructor's options say. */
    decode(bytes: Uint8Array): string
  }
}

declare module "node:util" {
  /**
   * The WHATWG text encoder, for the bytes `tl-test` writes to stdout
   * (dogfood-10 ruling 12).
   */
  export class TextEncoder {
    /** The UTF-8 bytes of `text`. */
    encode(text: string): Uint8Array
  }
}

declare module "node:path" {
  /** The directory part of `path`: everything before its last segment. */
  export function dirname(path: string): string
}
