// Which mechanism flushes a file to stable storage on a platform
// (dogfood-38 ruling 2). On macOS fsync(2) hands data to the drive but does
// not flush the drive's cache; only fcntl(2) with F_FULLFSYNC does. So macOS
// gets the full flush, with a fallback to fsync when the file system
// refuses it, and every other platform gets fsync. The choice is this one
// pure function of the platform's name; Runtime reads the name and
// supplies the mechanisms, and Program passes them here.

/** The two mechanisms a platform chooses between, as the caller holds them. */
export interface FlushMechanisms<A> {
  /** fcntl(2) F_FULLFSYNC, falling back to fsync(2) when it fails. */
  readonly fullFlushWithFallback: A
  /** fsync(2) alone. */
  readonly fsync: A
}

/** macOS as Node's `os.platform()` names it. */
export const macosPlatform = "darwin"

/**
 * The mechanism for `platform`, a name as Node's `os.platform()` gives it:
 * the full flush with fallback on macOS, fsync on every other platform and
 * for any name that is not exactly macOS's (ruling 2).
 */
export const flushMechanismFor = <A>(
  platform: string,
  mechanisms: FlushMechanisms<A>,
): A =>
  platform === macosPlatform
    ? mechanisms.fullFlushWithFallback
    : mechanisms.fsync
