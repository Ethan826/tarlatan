"""The form of evidence.py's evidence file (dogfood-58 ruling 7).

<evidence.json> is {"check": <path>, "required": [{"name", "output",
"lines"}, ...]}: `check` is an output of ci-check.sh, each `output` one of
ci_mutants.py, and a relative path starts at the file's folder. This module
checks the whole file's form and opens no output. It also holds `Refused`,
the reason to refuse that every part of evidence.py raises, and the JSON
reader that refuses a repeated key, NaN, Infinity and -Infinity, and
nesting too deep, for the evidence file and for `tl`.
"""
import json
import os

TOP_KEYS = {'check', 'required'}
ENTRY_KEYS = {'name', 'output', 'lines'}


class Refused(Exception):
    """A reason to refuse: nothing that writes has run."""


def unique_keys(what):
    """A JSON reader's hook that refuses a repeated key, naming `what`."""
    def checked(pairs):
        keys = [key for key, _ in pairs]
        if len(set(keys)) != len(keys):
            raise Refused(f'{what}: a key is given twice in {keys}')
        return dict(pairs)
    return checked


def no_constant(name):
    """A JSON reader's hook that rejects NaN, Infinity and -Infinity."""
    raise ValueError(f'{name} is not JSON')


def strict_json(data, what):
    """The JSON document in the bytes `data`; a repeated key is refused.

    NaN, Infinity, -Infinity and nesting too deep for Python raise
    ValueError, as any other text that is not JSON does.
    """
    try:
        return json.loads(data.decode('utf-8'),
                          object_pairs_hook=unique_keys(what),
                          parse_constant=no_constant)
    except RecursionError:
        raise ValueError('the JSON is nested too deeply')


def text(value, what):
    """`value` when it is a string of at least one character in UTF-8."""
    if not isinstance(value, str) or not value:
        raise Refused(f'evidence: {what} is not a nonempty string')
    try:
        value.encode('utf-8')
    except UnicodeEncodeError:
        raise Refused(f'evidence: {what} cannot be written as UTF-8')
    return value


def path_of(value, what, folder):
    """The path `value`, from `folder` when relative; no NUL."""
    if '\0' in text(value, what):
        raise Refused(f'evidence: {what} has a NUL')
    return os.path.join(folder, value)


def keys_checked(value, keys, what):
    """`value` when it is an object with exactly `keys`."""
    if not isinstance(value, dict) or set(value) != keys:
        raise Refused(f'evidence: {what} needs exactly the keys '
                      f'{sorted(keys)}')
    return value


def entry_of(value, index, folder):
    """One entry of `required`: its name, output path and lines."""
    what = f'required[{index}]'
    keys_checked(value, ENTRY_KEYS, what)
    lines = value['lines']
    if not isinstance(lines, list) or not lines:
        raise Refused(f'evidence: {what}.lines is not a nonempty list')
    for line in lines:
        if '\n' in text(line, f'{what}.lines'):
            raise Refused(f'evidence: {what}.lines has a line feed')
    return {'name': text(value['name'], f'{what}.name'),
            'output': path_of(value['output'], f'{what}.output', folder),
            'lines': [line.encode('utf-8') for line in lines]}


def evidence_of(path):
    """The evidence file at `path`, checked for form; no output opened."""
    try:
        with open(path, 'rb') as file:
            raw = strict_json(file.read(), 'evidence')
    except (OSError, UnicodeDecodeError, ValueError) as error:
        raise Refused(f'evidence: {path} is not a readable JSON file: '
                      f'{error}')
    # Not abspath: it drops `link/..` from the text of the path, and the
    # folder is then another one than the system opened the file in.
    folder = os.path.dirname(path)
    keys_checked(raw, TOP_KEYS, 'the file')
    if not isinstance(raw['required'], list):
        raise Refused('evidence: required is not a list')
    required = [entry_of(value, index, folder)
                for index, value in enumerate(raw['required'])]
    names = [entry['name'] for entry in required]
    if len(set(names)) != len(names):
        raise Refused(f'evidence: a name repeats in {names}')
    return path_of(raw['check'], 'check', folder), required
