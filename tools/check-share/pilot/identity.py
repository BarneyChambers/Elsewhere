"""E-TEST.04. Read the exact local pilot inputs, without running any test.

The host supplies its verified pair and pinned native tool installation. Call
prepare() on a clean, isolated reference, then measure() on each checkout.
Use compare() at the point of consumption and retain both original records.
These operations neither acquire a runner slot nor authorize receipt reuse.
An execution owner must exclude writes for the entire lifetime of the view.
A matching snapshot alone cannot rule out an edit followed by a revert.
"""
from dataclasses import dataclass
from hashlib import sha256
import json
import os
from pathlib import Path
import platform
import re
import stat
import subprocess
import sys

SCHEMA = 'tools/check-share/protocol/request.schema.json'
TABLE = 'tools/check-share/pilot/closures.json'
RULES = {
    SCHEMA: '7f59e4daed21500e4b1e2ea5790d37d4f85ecee6e8e94a96f3c369a7be57aced',
    TABLE: '5a58ff971b1c1f8eb080f49e4919fd12a398f92b5c139dfcab0055e32424c7f3',
    'tools/identity.mjs': '3b8f3288b12b3f23ce8d2328df5368f5943d7877b8f42050d0221542e4d2cbdd',
    'tools/acorn.mjs': '7ae995d30aa3613cc5a97642bd65b6fe9416aca8c1f4d2f66bd73b1376360040',
}
# Same set as the reviewed tools/identity.mjs. Keep the raw bytes as well as
# the syntax-based generator ID. Even a line-ending change is observable.
EXCLUDED = {'render.js', 'style.js', 'revision.js', 'saves.js', 'world-contract.js',
            'index.js', 'export.js', 'routing.js'}
FLAGS = ['--test', '--test-concurrency=2']
KNOWN = {'LANG': 'en_US.UTF-8', 'TZ': 'UTC', 'NO_COLOR': '1',
         'npm_config_offline': 'true', 'npm_config_update_notifier': 'false',
         'COREPACK_ENABLE_NETWORK': '0', 'PNPM_DISABLE_SELF_UPDATE_CHECK': 'true'}
TEST = re.compile(r'(atlas|game)/(tests/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.test\.m?js)')
PATH = re.compile(r'(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*')
HEX = re.compile('[0-9a-f]{40}')


class Refusal(ValueError):
    """A bounded diagnostic with no host path, raw environment or git output."""
    def __init__(self, reason, field, path='', **details):
        self.detail = dict(reason=reason, field=field, path=path, **details)
        super().__init__(reason + ' · ' + field + (' · ' + path if path else ''))


def require(condition, *args, **kwargs):
    if not condition:
        raise Refusal(*args, **kwargs)


def units(s):
    return s.encode('utf-16-be', 'surrogatepass')


def canonical(value):
    def clean(v):
        if type(v) is dict:
            require(all(type(k) is str for k in v), 'non_string_key', 'manifest')
            return {k: clean(v[k]) for k in sorted(v, key=units)}
        if type(v) is list:
            return [clean(x) for x in v]
        require(v is None or type(v) in (str, bool) or type(v) is int and abs(v) < 2**53,
                'noncanonical_value', 'manifest')
        return v
    return json.dumps(clean(value), ensure_ascii=False, separators=(',', ':'),
                      allow_nan=False).encode('utf-8', 'backslashreplace')


def digest(value):
    return sha256(canonical(value)).hexdigest()


def label(record):
    if type(record) is dict and 'sha256' in record:
        return record['sha256'][:12]
    if type(record) is str and re.fullmatch(r'[a-f0-9]{40,64}', record):
        return record[:12]
    return digest(record)[:12]


def differ(field, path, old, new, chain=()):
    if old != new:
        raise Refusal('input_changed', field, path, prior=label(old), current=label(new),
                      chain=list(chain))


def ordinary(path, name, directory=False, *, installed=False):
    try:
        info = path.lstat()
    except OSError:
        raise Refusal('missing_input', 'inputs', name) from None
    valid = stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode) and (installed or info.st_nlink == 1)
    require(valid and not getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT,
            'aliased_input', 'inputs', name)
    return info


def physical(path, name, directory=False, *, installed=False):
    path = Path(path).absolute()
    ordinary(path, name, directory, installed=installed)
    try:
        clean = path.resolve(strict=True)
    except (OSError, RuntimeError):
        raise Refusal('aliased_input', 'inputs', name) from None
    require(clean == path and '..' not in path.parts, 'aliased_input', 'inputs', name)
    return clean


def file(root, rel, name):
    require(type(rel) is str and PATH.fullmatch(rel) and all(not t.endswith('.') for t in rel.split('/')),
            'outside_root', 'inputs')
    return physical(root / rel, name)


def read(path, name, *, installed=False):
    before = ordinary(path, name, installed=installed)
    try:
        raw = path.read_bytes()
    except OSError:
        raise Refusal('unreadable_input', 'inputs', name) from None
    after = ordinary(path, name, installed=installed)
    def stamp(st):
        return st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns
    require(len(raw) == before.st_size and stamp(before) == stamp(after), 'input_moved', 'inputs', name)
    return raw


def describe(data):
    return dict(type='file', bytes=len(data), sha256=sha256(data).hexdigest())


def selection(paths):
    require(type(paths) in (list, tuple) and 1 <= len(paths) <= 12, 'explicit_tests_required', 'tests')
    matches = [TEST.fullmatch(s) if type(s) is str else None for s in paths]
    require(all(matches), 'invalid_test_path', 'tests')
    require(len({s.casefold() for s in paths}) == len(paths), 'duplicate_test', 'tests')
    require(len({m[1] for m in matches}) == 1, 'split_by_side', 'side')
    return matches[0][1], [m[2] for m in matches]


def child_env():
    # No inherited Node loaders, git overrides, package credentials or search paths.
    sysroot = os.environ.get('SYSTEMROOT', '')
    env = {**KNOWN, 'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': os.devnull,
           'GIT_OPTIONAL_LOCKS': '0', 'GIT_TERMINAL_PROMPT': '0'}
    if os.name == 'nt':
        require(bool(sysroot), 'missing_system_root', 'environment')
        env.update(SYSTEMROOT=sysroot, WINDIR=sysroot, PATH=str(Path(sysroot) / 'System32'))
    return env


def invoke(root, args, field):
    try:
        r = subprocess.run(args, cwd=root, input=b'', capture_output=True, timeout=45, env=child_env())
    except (OSError, subprocess.TimeoutExpired):
        raise Refusal('observation_failed', field) from None
    require(r.returncode == 0, 'observation_failed', field)
    return r.stdout


def git(root, binary, *args):
    return invoke(root, [binary, '--no-optional-locks', '-c', 'core.fsmonitor=false',
                         '-c', 'core.hooksPath=' + os.devnull, '-C', root, *args], 'pair')


def coordinates(roots, binary, pair):
    for name, path in roots.items():
        # In a recursive checkout, resolving an empty submodule to its parent
        # would silently measure a different repository.
        top = git(path, binary, 'rev-parse', '--show-toplevel').rstrip(b'\r\n')
        require(Path(os.fsdecode(top)) == path, 'wrong_repository', 'pair', name)
    heads = {k: git(p, binary, 'rev-parse', '--verify', 'HEAD^{commit}').strip().decode('ascii')
             for k, p in roots.items()}
    link = git(roots['game'], binary, 'ls-tree', '-z', 'HEAD', '--', 'Elsewhere')
    index = git(roots['game'], binary, 'ls-files', '--stage', '-z', '--', 'Elsewhere')
    pin = re.fullmatch(rb'160000 commit ([a-f0-9]{40})\tElsewhere\x00', link)
    staged = re.fullmatch(rb'160000 ([a-f0-9]{40}) 0\tElsewhere\x00', index)
    require(pin and staged, 'missing_or_conflicted_gitlink', 'pair', 'game/Elsewhere')
    values = dict(game=heads['game'], pin=pin[1].decode(), index=staged[1].decode(),
                  embedded=heads['embedded'], atlas=heads['atlas'])
    for key, actual in values.items():
        differ('pair', key, pair['game' if key == 'game' else 'pin'], actual)
    return values


def runtime(paths, verified):
    """Measure the host's explicitly selected native installation before use."""
    names = {'node', 'pnpm', 'pnpmModule', 'parser', 'launcher', 'git'}
    require(set(paths) == names and type(verified) is dict, 'unknown_toolset', 'tools')
    # Git for Windows ships linked binaries. Read and hash the installed bytes
    # on every pass. The single-link rule remains strict for checkout inputs.
    paths = {k: physical(p, k, installed=True) for k, p in paths.items()}
    facts = {}
    for k, path in sorted(paths.items()):
        row = describe(read(path, k, installed=True))
        if k in ('node', 'pnpm', 'pnpmModule'):
            expected = verified.get(k)
            require(type(expected) is dict, 'missing_tool', 'tools', k)
            differ('tools', k, expected.get('sha256'), row['sha256'])
            differ('tools', k + '.bytes', expected.get('bytes'), row['bytes'])
            if k != 'pnpmModule':
                version = expected.get('version', '')
                require(type(version) is str and re.fullmatch(r'v?[0-9]+\.[0-9]+\.[0-9]+', version),
                        'unversioned_tool', 'tools', k)
                row['version'] = version
        facts[k] = row
    require(facts['node']['version'].lstrip('v').startswith('24.'), 'unreviewed_runtime', 'tools', 'node')
    # Include the executable distribution behind the package-manager shim.
    home = paths['pnpmModule'].parent.parent
    require(paths['pnpmModule'] == home / 'bin/pnpm.mjs', 'unsupported_wrapper', 'tools', 'pnpmModule')
    bundles = {}
    folder = physical(home / 'dist', 'pnpm/dist', True)
    for parent, dirs, files in os.walk(folder, onerror=walk_error):
        for d in dirs:
            ordinary(Path(parent) / d, 'pnpm/dist', True)
        for f in files:
            path = Path(parent) / f
            bundles[path.relative_to(home).as_posix()] = describe(read(path, 'pnpm/dist'))
    require('dist/pnpm.mjs' in bundles, 'missing_tool', 'tools', 'pnpm/dist')
    package = read(physical(home / 'package.json', 'pnpm/package.json'), 'pnpm/package.json')
    differ('tools', 'pnpm.version', facts['pnpm']['version'].lstrip('v'), json.loads(package)['version'])
    facts.update(distribution=digest(bundles), package=describe(package),
                 collector=describe(read(physical(__file__, 'identity.py'), 'identity.py')),
                 python=describe(read(physical(sys.executable, 'python'), 'python')))
    return facts


def walk_error(_):
    raise Refusal('unreadable_tool', 'tools', 'pnpm/dist') from None


def settings(env):
    # The execution host supplies its effective flags, never its login environment.
    require(type(env) is dict and set(env) == set(KNOWN), 'unreviewed_settings', 'environment')
    for k in KNOWN:
        differ('environment', k, KNOWN[k], env[k])
    return dict(env)


def generator_names(base):
    src = physical(base / 'src', 'atlas/src', True)
    names = ['src/' + f.name for f in src.iterdir() if f.name.endswith('.js') and f.name not in EXCLUDED]
    names.extend(['vendor/clipper.js', 'vendor/delaunator.min.js'])
    require(all(PATH.fullmatch(p) for p in names) and len({p.casefold() for p in names}) == len(names),
            'ambiguous_generator_set', 'pair', 'generatorInputs')
    return sorted(names, key=units)


def verify_generator(atlas, node, expected):
    # Only the pinned, read-only official checker is executed. It parses the
    # top-level engine recipe. It cannot write a replacement revision.
    result = invoke(atlas, [node, '--permission', '--allow-fs-read=' + str(atlas), '--no-warnings',
                            'tools/identity.mjs', '--check'], 'generator')
    differ('pair', 'generator', expected, result.strip().decode('ascii'))


def locate(game, atlas):
    roots = {k: physical(p, k, True) for k, p in [('game', game), ('atlas', atlas)]}
    game, atlas = roots['game'], roots['atlas']
    require(not game.is_relative_to(atlas) and not atlas.is_relative_to(game), 'nested_checkout', 'pair')
    roots['embedded'] = physical(roots['game'] / 'Elsewhere', 'game/Elsewhere', True)
    return roots


def policies(atlas):
    inputs = {}
    for rel, approved in RULES.items():
        name = 'atlas/' + rel
        data = read(file(atlas, rel, name), name)
        inputs[name] = describe(data)
        differ('policy', name, approved, inputs[name]['sha256'])
        if rel == TABLE:
            table = json.loads(data)
    require(table['schema'] == 1 and table['scope'] == 'local-focused' and
            table['requestSchema'] == RULES[SCHEMA] and not table['externalFixtures'] and
            sum(len(r['expected']) for r in table['cases'].values()) == table['caseCount'],
            'unreviewed_policy', 'policy')
    return table, inputs


def survey(roots, selected, table, inputs, reference):
    chains, expected = {}, []
    for name in selected:
        case = table['cases'].get(name)
        require(case and case['order'] == 'exact' and case['split'] == 'indivisible',
                'unreviewed_test', 'tests')
        expected.extend(case['expected'])
        for path, trail in case['chains'].items():
            require(trail[0] == name and trail[-1] == path and path in table['inputs'],
                    'invalid_chain', 'chains', path)
            chains.setdefault(path, trail)

    def take(key, field='inputs'):
        # Read every physical dependency via its own repository. Atlas modules
        # imported by the game are checked in both copies.
        side, rel = key.split('/', 1)
        require(side in ('atlas', 'game'), 'outside_root', field)
        data = read(file(roots[side], rel, key), key)
        row = describe(data)
        trail = chains.get(key, [])
        if reference is not None:
            differ(field, key, reference['inputs'].get(key), row, trail)
        inputs[key] = row
        return data

    for key in sorted(chains, key=units):
        take(key)
    for key in ('atlas/package.json', 'game/package.json', 'game/pnpm-lock.yaml',
                'game/pnpm-workspace.yaml', 'atlas/tools/check.cjs'):
        raw = take(key, 'runner')
        if key == 'game/package.json':
            require(json.loads(raw)['scripts']['test'] == 'node Elsewhere/tools/check.cjs',
                    'wrapper_changed', 'runner', key)
    differ('runner', 'atlas/tools/check.cjs', table['runner'], inputs['atlas/tools/check.cjs']['sha256'])
    revision = take('atlas/src/revision.js', 'generator')
    match = re.search(rb"^export const GENERATOR_ID = '([0-9a-f]{64})';\r?$", revision, re.M)
    require(match, 'unknown_revision', 'pair', 'generator')
    names = generator_names(roots['atlas'])
    embedded = generator_names(roots['embedded'])
    differ('generator', 'game/Elsewhere/src', names, embedded)
    if reference is not None:
        differ('generator', 'atlas/src', reference['sources'], names)
    for rel in names:
        take('atlas/' + rel, 'generator')
    for key in sorted(tuple(inputs), key=units):
        if key.startswith('atlas/'):
            alias = 'game/Elsewhere/' + key[6:]
            take(alias, 'embedded')
            differ('embedded', alias, inputs[key], inputs[alias], chains.get(key, []))
    # A nearer package descriptor changes ESM resolution even without changing
    # the import text. No such descriptors exist in this reviewed graph.
    for directory in sorted({Path(path).parent for path in chains}):
        while len(directory.parts) > 1:
            name = directory / 'package.json'
            p = roots[name.parts[0]].joinpath(*name.parts[1:])
            require(not os.path.lexists(p), 'package_scope_changed', 'environment', name.as_posix())
            directory = directory.parent
    return chains, expected, names, match[1].decode('ascii')


def clean(roots, binary):
    # A dirty edge can be useful for diagnostics, never for pilot reuse.
    # Even unselected edits wait for a new qualified snapshot.
    for name, path in roots.items():
        status = git(path, binary, 'status', '--porcelain=v1', '-z', '--no-renames',
                     '--ignore-submodules=all', '--untracked-files=all')
        if status:
            raise Refusal('unreviewed_overlay', 'pair', name, current=sha256(status).hexdigest()[:12])
    return digest([])


def capture(roots, paths, verified, pair, env, selected=None, reference=None):
    effective = settings(env)
    tools = runtime(paths, verified)
    if reference is not None:
        for k in sorted(tools):
            differ('tools', k, reference['tools'][k], tools[k])
    identity = coordinates(roots, paths['git'], pair)
    table, inputs = policies(roots['atlas'])
    selected = list(table['cases']) if selected is None else selected
    chains, expected, names, generator = survey(roots, selected, table, inputs, reference)
    differ('pair', 'generator', pair['generator'], generator)
    recipe = {'atlas/' + n: inputs['atlas/' + n] for n in names}
    identity.update(generator=generator, generatorInputs=digest(recipe), overlay=clean(roots, paths['git']))
    return dict(pair=identity, sources=names, inputs=inputs, tools=tools, settings=effective,
                chains=chains, expected=expected)


@dataclass(frozen=True)
class Reference:
    record: bytes


@dataclass(frozen=True)
class Measurement:
    record: bytes
    review: bytes
    # Receipt eligibility belongs to the separate write-exclusion and report checks.
    reusable = False

    @property
    def manifest(self):
        return json.loads(self.record)

    @property
    def key(self):
        return sha256(self.record).hexdigest()

    @property
    def refusals(self):
        return json.loads(self.review)

    def candidate(self):
        """Four digests accepted by the pilot reservation queue. No pass field."""
        if self.refusals:
            raise Refusal(**self.refusals[0])
        m = self.manifest
        group = {k: m[k] for k in ('scope', 'side', 'tests', 'runner', 'report')}
        return dict(key=self.key, manifest=self.key, policy=digest(m['policy']), suite=digest(group))


def prepare(game, atlas, paths, verified, pair, env):
    """Establish a bounded reference from the host's previously verified release."""
    require(type(pair) is dict and set(pair) == {'atlas', 'game', 'pin', 'generator'} and
            all(type(pair[k]) is str and HEX.fullmatch(pair[k]) for k in ('atlas', 'game', 'pin')) and
            pair['atlas'] == pair['pin'] and type(pair['generator']) is str and
            re.fullmatch('[a-f0-9]{64}', pair['generator']), 'invalid_release', 'pair')
    roots = locate(game, atlas)
    # An older approval on one test must remain visible without qualifying it
    # or preventing separate measurements of unchanged approved tests.
    baseline = capture(roots, paths, verified, pair, env)
    verify_generator(roots['atlas'], paths['node'], pair['generator'])
    second = capture(roots, paths, verified, pair, env, reference=baseline)
    differ('reference', 'inputs', baseline, second)
    return Reference(canonical(baseline))


def build(captured, side, tests, table):
    tools, cfg = captured['tools'], captured['settings']
    game = side == 'game'
    mode = 'game-pnpm' if game else 'atlas-shared'
    command = ['pnpm', 'test'] if game else ['node', 'tools/check.cjs']
    wrapper = ('pnpm', 'pnpmModule', 'distribution', 'package', 'launcher') if game else ('node', 'launcher')
    revision = digest({'schema': RULES[SCHEMA], 'collector': tools['collector'],
                       'python': tools['python'], 'git': tools['git']})
    policy = dict(revision=revision, closure=RULES[TABLE], parser=tools['parser']['sha256'],
                  order='ordered', certification=None, split='indivisible')
    inputs = captured['inputs']
    settings_inputs = {k: v for k, v in inputs.items() if k.endswith(
        ('/package.json', '/pnpm-lock.yaml', '/pnpm-workspace.yaml'))}
    environment = dict(os=platform.system() + ' ' + platform.release(), architecture=platform.machine(),
                       locale=cfg['LANG'], timeZone=cfg['TZ'], clock='fixed test data', random='none',
                       seed='fixed in reviewed source', settings=digest(cfg), fixture=digest(table['externalFixtures']),
                       pathSensitivity=digest(['root-relative', RULES[TABLE]]), resources='focused / 2 workers',
                       resolution=digest([settings_inputs, table['allowedBuiltins']]))
    executable = dict(node={k: tools['node'][k] for k in ('version', 'sha256')},
                      runner=dict(sha256=table['runner'], version='shared-check-v1'),
                      wrapper=dict(sha256=digest({k: tools[k] for k in wrapper}),
                                   version=tools['pnpm' if game else 'node']['version']))
    runner = dict(mode=mode, workers=2, args=command + tests, flags=digest(FLAGS),
                  bootstrap=digest([tools['launcher'], cfg, command]), discovery=False)
    expected = captured['expected']
    report = dict(format='node-spec', count=len(expected), skipped=0, todo=0, failed=0, cancelled=0)
    record = dict(schema=1, scope='local-focused', side=side, tests=tests, policy=policy, pair=captured['pair'],
                  inputs=inputs, chains=captured['chains'], tools=executable, environment=environment,
                  runner=runner, expected=expected, report=report)
    held = []
    for path, chain in captured['chains'].items():
        approved, current = table['inputs'][path], inputs[path]
        if approved != current:
            held.append(dict(reason='review_required', field='inputs', path=path, prior=label(approved),
                             current=label(current), chain=chain))
    return Measurement(canonical(record), canonical(held))


def measure(game, atlas, requests, paths, verified, env, reference):
    """Fingerprint a single ordered group. An unreviewed closure has no queue candidate."""
    side, tests = selection(requests)
    roots = locate(game, atlas)
    require(type(reference) is Reference, 'missing_reference', 'pair')
    baseline = json.loads(reference.record)
    names = list(requests)
    table, _ = policies(roots['atlas'])
    require(all(k in table['cases'] for k in names), 'unreviewed_test', 'tests')
    def once():
        now = capture(roots, paths, verified, baseline['pair'], env, names, baseline)
        return build(now, side, tests, table)
    first, second = once(), once()
    difference = compare(first, second)
    if difference:
        raise Refusal(**difference)
    return first


def compare(previous, current):
    """Return a stable, redacted first difference including any old consumer chain."""
    a, b = previous.manifest, current.manifest
    for field in ('schema', 'scope', 'side', 'tests', 'pair', 'tools', 'environment', 'runner',
                  'policy', 'inputs', 'chains', 'expected', 'report'):
        x, y = a[field], b[field]
        if x == y:
            continue
        key = ''
        if type(x) is dict and type(y) is dict:
            key = next(k for k in sorted(set(x) | set(y), key=units) if k not in x or k not in y or x[k] != y[k])
            x, y = x.get(key), y.get(key)
        chain = b['chains'].get(key, a['chains'].get(key, []))
        return dict(reason='input_changed', field=field, path=key, prior=label(x), current=label(y), chain=chain)
    if previous.key != current.key or previous.review != current.review:
        return dict(reason='measurement_changed', field='manifest')
    return None


def recheck(previous, *args, **kwargs):
    """Re-read immediately before a consumer acts. Never return a cached pass."""
    current = measure(*args, **kwargs)
    issue = compare(previous, current)
    if issue:
        raise Refusal(**issue)
    return current.candidate()
