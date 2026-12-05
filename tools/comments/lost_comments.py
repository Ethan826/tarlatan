#!/usr/bin/env python3
"""Find comment lines that a restructuring dropped. Standard library only.

Usage:
  lost_comments.py --rev <base> [path ...]   base from git, new = work tree
  lost_comments.py <old dir> <new dir>       compare two directories

Paths default to src and test. Every comment line of the base's .ts
files, normalized, must appear somewhere in the new tree's comment text,
in any file, so a comment moved to another module still counts as kept.
Exit codes: 0 nothing lost, 1 lines lost, 2 could not check.

Blind spots: the scanner reads quotes and comment markers as text, so a
regular expression literal holding a quote or a slash pair can hide or
invent a comment. Lines shorter than MIN_CHARS after normalizing are
not checked. A comment reworded on purpose shows as lost; read the list.
"""
import re
import subprocess
import sys
from pathlib import Path

MIN_CHARS = 12
SHOWN_PER_FILE = 3
DEFAULT_PATHS = ("src", "test")
QUOTES = "\"'`"
WORD = re.compile(r"[A-Za-z0-9_'.@{}()/!-]+")


class CheckError(Exception):
    """The check could not run, which is never the same as a clean result."""


def skip_string(text, start):
    """Return the index just past the quoted string opening at start."""
    quote = text[start]
    index = start + 1
    while index < len(text) and text[index] != quote:
        index += 2 if text[index] == "\\" else 1
    return index + 1


def comment_span(text, start):
    """Return (body, resume index) for the comment opening at start."""
    block = text.startswith("/*", start)
    closer = "*/" if block else "\n"
    end = text.find(closer, start + 2)
    end = len(text) if end < 0 else end
    return text[start + 2 : end], end + len(closer)


def comments(text):
    """Return the body of every // and /* */ comment in text, in order."""
    found = []
    index = 0
    while index < len(text):
        if text[index] in QUOTES:
            index = skip_string(text, index)
        elif text.startswith(("//", "/*"), index):
            body, index = comment_span(text, index)
            found.append(body)
        else:
            index += 1
    return found


def unlinked(word):
    """Drop a TypeDoc link's module path, which a moved declaration changes.

    The path ends at the last "!", as in "../domain/events!SessionEvent".
    """
    return word.rsplit("!", 1)[-1].strip(".,;:()")


def normalize(line):
    """Reduce a comment line to its words, so rewrapping does not count."""
    words = (unlinked(word) for word in WORD.findall(line.replace("*", " ")))
    return " ".join(word for word in words if word)


def comment_lines(text):
    """Return each normalized comment line of text long enough to check."""
    lines = (
        normalize(line)
        for body in comments(text)
        for line in body.splitlines()
    )
    return [line for line in lines if len(line) >= MIN_CHARS]


def sources(root, paths):
    """Map each .ts file under root's paths to its text."""
    files = (
        file
        for path in paths
        if (root / path).exists()
        for file in sorted((root / path).rglob("*.ts"))
    )
    return {str(file.relative_to(root)): file.read_text() for file in files}


def lost_lines(old, new):
    """Map each old file to its comment lines found nowhere in new."""
    stream = " ".join(
        normalize(body) for text in new.values() for body in comments(text)
    )
    lost = {
        name: [line for line in comment_lines(text) if line not in stream]
        for name, text in old.items()
    }
    return {name: lines for name, lines in lost.items() if lines}


def git(*arguments, stdin=None):
    """Run git, returning its stdout bytes or raising CheckError."""
    result = subprocess.run(
        ["git", *arguments], input=stdin, capture_output=True)
    if result.returncode != 0:
        message = result.stderr.decode(errors="replace").strip()
        raise CheckError("git %s failed: %s" % (arguments[0], message))
    return result.stdout


def read_blobs(batch_output):
    """Split git cat-file --batch output into the blobs' texts."""
    texts = []
    index = 0
    while index < len(batch_output):
        header_end = batch_output.index(b"\n", index)
        size = int(batch_output[index:header_end].split()[2])
        body = batch_output[header_end + 1 : header_end + 1 + size]
        texts.append(body.decode(errors="replace"))
        index = header_end + 2 + size
    return texts


def sources_at(rev, paths):
    """Map each .ts file under paths at revision rev to its text."""
    listing = git("ls-tree", "-r", "-z", "--name-only", rev, "--", *paths)
    names = [
        name for name in listing.decode().split("\0") if name.endswith(".ts")
    ]
    requests = "".join("%s:%s\n" % (rev, name) for name in names)
    output = git("cat-file", "--batch", stdin=requests.encode())
    return dict(zip(names, read_blobs(output)))


def report(lost, checked):
    """Print the lost lines, most first, and return the exit code."""
    total = sum(len(lines) for lines in lost.values())
    print("comments: %d old file(s), %d line(s) lost in %d file(s)"
          % (checked, total, len(lost)))
    ranked = sorted(lost.items(), key=lambda item: -len(item[1]))
    for name, lines in ranked:
        print("%4d %s" % (len(lines), name))
        for line in lines[:SHOWN_PER_FILE]:
            print("       " + line[:72])
    return 1 if lost else 0


def compare(old, new):
    """Compare two maps of file texts and return the exit code."""
    if not old:
        raise CheckError("the base has no .ts files under the paths")
    return report(lost_lines(old, new), len(old))


def main(arguments):
    """Run the check named by the command line."""
    if arguments[:1] == ["--rev"] and len(arguments) >= 2:
        paths = tuple(arguments[2:]) or DEFAULT_PATHS
        return compare(sources_at(arguments[1], paths),
                       sources(Path.cwd(), paths))
    if len(arguments) == 2:
        old, new = (Path(argument) for argument in arguments)
        return compare(sources(old, DEFAULT_PATHS),
                       sources(new, DEFAULT_PATHS))
    raise CheckError(__doc__.split("\n\n")[1])


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (CheckError, OSError) as error:
        print("comments: %s" % error, file=sys.stderr)
        sys.exit(2)
