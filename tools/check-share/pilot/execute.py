"""Windows isolation, controlled registration and one focused native lane. No daemon."""
from contextlib import contextmanager
import ctypes as c
from ctypes import wintypes as w
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import threading
import time

import claim
from claim import require
import identity
import receipt
from receipt import MAX_LOG


# User-private storage and disposable read-only views
P, H, D = c.c_void_p, w.HANDLE, w.DWORD


@lru_cache
def api(name, result, *args, security=False):
    require(os.name == 'nt', 'Use the original native command on this host')
    dll = c.WinDLL('advapi32' if security else 'kernel32', use_last_error=True)
    method = getattr(dll, name)
    method.restype, method.argtypes = result, args
    return method


def close(handle):
    require(api('CloseHandle', w.BOOL, H)(handle), 'Unconfirmed handle release')


def free(ptr):
    api('LocalFree', P, P)(ptr)


@lru_cache
def owner():
    process = api('GetCurrentProcess', H)()
    token = H()
    require(api('OpenProcessToken', w.BOOL, H, D, P, security=True)(process, 8, c.byref(token)),
            'Cannot confirm local user')
    try:
        size, label = D(), w.LPWSTR()
        query = api('GetTokenInformation', w.BOOL, H, D, P, D, P, security=True)
        query(token, 1, None, 0, c.byref(size))
        buf = c.create_string_buffer(size.value)
        require(query(token, 1, buf, len(buf), c.byref(size)), 'Missing user identity')
        sid = P.from_buffer(buf)
        require(api('ConvertSidToStringSidW', w.BOOL, P, P, security=True)(sid, c.byref(label)),
                'Unrecognised user identity')
        try:
            return label.value
        finally:
            free(label)
    finally:
        close(token)


def permissions(access='FA'):
    return 'D:P(A;OICI;' + access + ';;;' + owner() + ')'


@contextmanager
def descriptor(access='FA'):
    value = P()
    convert = api('ConvertStringSecurityDescriptorToSecurityDescriptorW', w.BOOL,
                  w.LPCWSTR, D, P, P, security=True)
    require(convert(permissions(access), 1, c.byref(value), None), 'Cannot restrict access')
    try:
        yield value
    finally:
        free(value)


class Attributes(c.Structure):
    _fields_ = [('length', D), ('descriptor', P), ('inherit', w.BOOL)]


def local_path(folder):
    """Reject network and relative paths before opening a file or resolving a name."""
    root = Path(folder)
    require(os.name == 'nt' and root.is_absolute() and len(root.drive) == 2 and
            root.drive[0].isalpha() and '..' not in root.parts and
            not any(':' in p or p.endswith((' ', '.')) for p in root.parts[1:]),
            'Choose an absolute local Windows path')
    require(api('GetDriveTypeW', w.UINT, w.LPCWSTR)(root.anchor) == 3, 'Use a local fixed volume')
    for part in reversed(root.parents):
        identity.ordinary(part, 'storage', True)
        require(not os.path.lexists(part / '.git'), 'Storage inside a checkout')
    identity.physical(root.parent, 'storage', True)
    return root


def private(folder, *, create=False):
    """Create with a protected owner-only ACL. Never change an existing store's permissions."""
    root = local_path(folder)
    if create:
        with descriptor() as desc:
            attributes = Attributes(c.sizeof(Attributes), desc, False)
            require(api('CreateDirectoryW', w.BOOL, w.LPCWSTR, P)(str(root), c.byref(attributes)),
                    'Choose a new private directory')
    identity.physical(root, 'storage', True)
    require(not os.path.lexists(root / '.git'), 'Storage inside a checkout')
    get = api('GetFileSecurityW', w.BOOL, w.LPCWSTR, D, P, D, P, security=True)
    size, label = D(), w.LPWSTR()
    get(str(root), 4, None, 0, c.byref(size))
    buf = c.create_string_buffer(size.value)
    require(get(str(root), 4, buf, len(buf), c.byref(size)), 'Cannot verify store permissions')
    convert = api('ConvertSecurityDescriptorToStringSecurityDescriptorW', w.BOOL,
                  P, D, D, P, P, security=True)
    require(convert(buf, 1, 4, c.byref(label), None), 'Unrecognised store permissions')
    try:
        require(label.value == permissions(), 'Store must be private to this local user')
    finally:
        free(label)
    return root


def protect(directory, access):
    # Used exclusively for the new disposable view beneath a verified private store.
    with descriptor(access) as desc:
        apply = api('SetFileSecurityW', w.BOOL, w.LPCWSTR, D, P, security=True)
        require(apply(str(directory), 0x80000004, desc), 'Cannot secure the isolated view')


@contextmanager
def locked(files, directories=()):
    take = api('CreateFileW', H, w.LPCWSTR, D, D, P, D, D, H)
    handles = []
    try:
        # No delete sharing on directories. Files additionally deny writes.
        for group, share, flags in ((directories, 3, 0x02000000), (files, 1, 0x80)):
            for path in sorted(set(group)):
                h = take(str(path), 0x80000000, share, None, 3, flags, None)
                require(h and h != P(-1).value, 'Cannot exclude concurrent writes')
                handles.append(h)
        yield
    finally:
        for h in reversed(handles):
            close(h)


def installation(paths):
    base = paths['pnpmModule'].parent.parent
    return [*paths.values(), Path(sys.executable), base / 'package.json',
            *(p for p in (base / 'dist').rglob('*') if p.is_file()),
            *Path(__file__).parent.glob('*.py')]


def inspect(root, inputs):
    actual = {}
    for folder, dirs, files in os.walk(root, onerror=identity.walk_error):
        for sub in dirs:
            identity.ordinary(Path(folder) / sub, 'view', True)
        for file in files:
            p = Path(folder) / file
            key = p.relative_to(root).as_posix()
            actual[key] = identity.describe(identity.read(p, key))
    identity.differ('inputs', 'view', inputs, actual)


@contextmanager
def view(store, roots, paths, inputs):
    """Copy only declared inputs. Keep locks across both reads, child exit and sealing."""
    sources = {}
    for key in inputs:
        side, relative = key.split('/', 1)
        require(side in ('game', 'atlas'), 'Outside the approved view')
        sources[key] = identity.file(roots[side], relative, key)
    with TemporaryDirectory(dir=private(store), prefix='view-') as tmp:
        home, root = Path(tmp) / 'home', Path(tmp) / 'view'
        home.mkdir()
        root.mkdir()
        with locked([*sources.values(), *installation(paths)]):
            for key, path in sources.items():
                raw = identity.read(path, key)
                identity.differ('inputs', key, inputs[key], identity.describe(raw))
                dest = root / key
                dest.parent.mkdir(parents=True, exist_ok=True)
                with dest.open('xb') as output:
                    output.write(raw)
            dirs = [root, *(p for p in root.rglob('*') if p.is_dir())]
            sealed = []
            try:
                for directory in dirs:
                    protect(directory, 'FRFX')
                    sealed.append(directory)
                with locked([root / key for key in inputs], [Path(tmp), *dirs]):
                    try:
                        (root / 'write-probe').touch(exist_ok=False)
                    except PermissionError:
                        pass
                    else:
                        raise identity.Refusal('write_exclusion_unavailable', 'inputs')
                    inspect(root, inputs)
                    inspect(root, inputs)
                    yield root, home
            finally:
                for directory in sealed:
                    protect(directory, 'FA')


# Account for the complete Windows process tree and retain the project's lease
LEASE = 43892
Q, Z = c.c_longlong, c.c_size_t


class Limits(c.Structure):
    _fields_ = [('time', Q * 2), ('flags', D), ('sizes', Z * 2), ('active', D),
                ('affinity', Z), ('priority', D * 2), ('io', Q * 6), ('memory', Z * 4)]


class Accounting(c.Structure):
    _fields_ = [('times', Q * 4), ('faults', D), ('total', D), ('active', D), ('exited', D)]


def available():
    # An observation only. The project runner still owns and waits on the actual lease.
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            probe.bind(('127.0.0.1', LEASE))
        except OSError:
            return False
    return True


def creation(handle):
    info = (Q * 4)()
    times = api('GetProcessTimes', w.BOOL, H, P, P, P, P)
    require(times(handle, *[c.byref(info, i * 8) for i in range(4)]), 'Unconfirmed worker identity')
    return str(info[0])


def active(job):
    info = Accounting()
    query = api('QueryInformationJobObject', w.BOOL, H, D, P, D, P)
    require(query(job, 1, c.byref(info), c.sizeof(info), None), 'Unconfirmed job retirement')
    return info.active != 0


def emptied(job):
    # Windows can signal the process handle before updating job accounting.
    until = time.monotonic() + 3
    while active(job):
        if time.monotonic() >= until:
            return False
        time.sleep(0.01)
    return True


def retired(pid, birth, native):
    """Require the original process and its tree to be gone. Never signal a reused PID."""
    job = api('OpenJobObjectW', H, D, w.BOOL, w.LPCWSTR)(4, False, native)
    if job:
        try:
            if active(job):
                return False
        finally:
            close(job)
    elif c.get_last_error() != 2:
        return False
    process = api('OpenProcess', H, D, w.BOOL, D)(0x101000, False, pid)
    if not process:
        return c.get_last_error() == 87
    try:
        return (creation(process) != birth or api('WaitForSingleObject', D, H, D)(process, 0) == 0)
    finally:
        close(process)


@contextmanager
def capsule(name):
    create = api('CreateJobObjectW', H, P, w.LPCWSTR)
    c.set_last_error(0)
    job = create(None, name)
    require(job, 'Cannot create a private job')
    try:
        require(c.get_last_error() != 183, 'Existing worker')
        limits = Limits()
        limits.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        set_limits = api('SetInformationJobObject', w.BOOL, H, D, P, D)
        require(set_limits(job, 9, c.byref(limits), c.sizeof(limits)), 'Cannot contain native worker')
        yield job
    finally:
        close(job)


def environment(home, paths):
    # Exclude personal package-manager settings, node preloads, proxy and login data.
    system = Path(os.environ['SYSTEMROOT']) / 'System32'
    path = [paths['node'].parent, paths['pnpm'].parent, system, system / 'WindowsPowerShell/v1.0']
    env = dict(identity.KNOWN, SYSTEMROOT=str(system.parent), WINDIR=str(system.parent),
               COMSPEC=str(system / 'cmd.exe'), PATH=os.pathsep.join(map(str, path)),
               PATHEXT='.COM;.EXE;.BAT;.CMD', USERPROFILE=str(home), HOME=str(home),
               APPDATA=str(home), LOCALAPPDATA=str(home), TMP=str(home), TEMP=str(home))
    # The default pnpm store search probes the project by writing a temporary file.
    # Keep all package-manager state in the disposable home, including that choice.
    # These byte-approved closures import only relative sources and Node builtins.
    # pnpm's automatic install would modify this view before the test command.
    env.update(pnpm_config_store_dir=str(home / 'package-store'), pnpm_config_offline='true',
               pnpm_config_update_notifier='false', pnpm_config_verify_deps_before_run='false')
    return env


GATE = """import sys, subprocess
if sys.stdin.buffer.read(1) != b'1':
    sys.exit(125)
code = subprocess.call(sys.argv[1:], stdin=subprocess.DEVNULL)
sys.stdout.buffer.write(b'\\x00native-exit ' + str(code).encode() + b'\\n')
sys.stdout.buffer.flush()
sys.exit(code)
"""


def command(m):
    side, tests = identity.selection([m['side'] + '/' + p for p in m['tests']])
    args = (['pnpm', 'test'] if side == 'game' else ['node', 'tools/check.cjs']) + tests
    runner = m['runner']
    require(m['scope'] == 'local-focused' and runner['args'] == args and runner['workers'] == 2
            and runner['discovery'] is False, 'Named local tests only')
    return args


def invoke(queue, grant, m, paths, root, home):
    args = command(m)
    args[0] = str(paths[args[0]])
    native = 'Local\\Elsewhere-focused-' + str(LEASE) + '-' + secrets.token_hex(16)
    env = environment(home, paths)
    banner = ('focused tests · 2 workers · ' + m['side']).encode()
    lines, observations = [], []
    start = time.monotonic_ns()
    started = queue.now()

    def collect(stream):
        total = 0
        for line in iter(stream.readline, b''):
            if line.rstrip(b'\r\n') == banner:
                observations.append(time.monotonic_ns())
            total += len(line)
            if total <= MAX_LOG:
                lines.append(line)
            elif not lines or lines[-1] != b'\n[output limit]\n':
                lines.append(b'\n[output limit]\n')

    with capsule(native) as job:
        proc = subprocess.Popen([sys.executable, '-I', '-B', '-c', GATE, *args],
                                cwd=root / m['side'], env=env, stdin=subprocess.PIPE,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            handle = int(proc._handle)
            # No suite can start between process creation and registration.
            require(api('AssignProcessToJobObject', w.BOOL, H, H)(job, handle),
                    'Cannot account for the native child')
            birth = creation(handle)
            queue.beat(grant, proc.pid, birth, native)
            reader = threading.Thread(target=collect, args=(proc.stdout,), daemon=True)
            reader.start()
            proc.stdin.write(b'1')
            proc.stdin.close()
            while True:
                try:
                    code = proc.wait(timeout=8)
                    break
                except subprocess.TimeoutExpired:
                    require(time.monotonic_ns() - start < 180_000_000_000, 'Runner timed out')
                    queue.beat(grant, proc.pid, birth, native)
            end = time.monotonic_ns()
            ended = queue.now()
            reader.join(4)
            require(not reader.is_alive() and emptied(job), 'Pending native worker')
            queue.beat(grant, proc.pid, birth, native)
        finally:
            if not proc.stdin.closed:
                proc.stdin.close()
            if proc.poll() is not None:
                proc.stdout.close()
    marker = b'\x00native-exit ' + str(code).encode() + b'\n'
    require(lines and lines.pop() == marker, 'Interrupted supervisor')
    require(available(), 'Uncertain lease release')
    lease = observations[0] if len(observations) == 1 else None
    return dict(pid=proc.pid, birth=birth, native=native, nativeReleased=True,
                started=started, ended=ended, physicalMs=(end - start) // 1_000_000,
                leaseMs=(lease - start) // 1_000_000 if lease else None), code, b''.join(lines)


# A pre-qualified cohort and one transactional local queue
def program():
    return claim.digest({p.name: identity.describe(identity.read(p, 'program'))
                         for p in Path(__file__).parent.glob('*.py')})


def workstation():
    require(os.name == 'nt' and not any(os.environ.get(key) for key in (
        'SSH_CLIENT', 'SSH_CONNECTION', 'SSH_TTY', 'REMOTE_ADDR', 'REMOTE_USER', 'CI', 'GITHUB_ACTIONS')),
        'Only a local desktop client may use the pilot')
    import winreg
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r'SOFTWARE\Microsoft\Cryptography') as handle:
        machine = winreg.QueryValueEx(handle, 'MachineGuid')[0]
    return claim.digest([machine, owner()])


def enrol(folder, cohort, game, atlas, paths, verified, pair, selected):
    """Integrator only. Supply approved native facts and a verified release, never caller settings."""
    machine = workstation()
    require(claim.safe_id(cohort) and selected and len(set(selected)) == len(selected),
            'Name the reviewed cohort and explicit tests')
    local_path(folder)
    table, _ = identity.policies(atlas)
    require(set(selected) <= set(table['cases']), 'Unknown cohort selection')
    ref = identity.prepare(game, atlas, paths, verified, pair, identity.KNOWN)
    baseline = json.loads(ref.record)
    for name in selected:
        for path, trail in table['cases'][name]['chains'].items():
            identity.differ('inputs', path, table['inputs'][path], baseline['inputs'][path], trail)
    data = dict(schema=1, cohort=cohort, machine=machine, program=program(), selected=sorted(selected),
                reference=baseline, paths={k: str(v) for k, v in paths.items()}, verified=verified)
    root = private(folder, create=True)
    with (root / 'cohort.json').open('xb') as f:
        f.write(identity.canonical(data))


def read_cohort(folder, cohort):
    machine = workstation()
    require(claim.safe_id(cohort), 'Choose an approved cohort')
    root = private(folder)
    raw = identity.read(identity.physical(root / 'cohort.json', 'cohort'), 'cohort')
    data = json.loads(raw)
    require(data['schema'] == 1 and data['cohort'] == cohort and data['machine'] == machine
            and data['selected'], 'Wrong local cohort or device')
    identity.differ('policy', 'pilot', data['program'], program())
    return data


def authority(data):
    # Personal location and machine identifiers stay inside the private enrollment.
    return claim.digest([data['schema'], data['program'], data['cohort'], data['selected'],
                         data['reference']['pair'], data['reference']['tools']])


def failure(grant, reason, **fields):
    return dict(attempt=grant['attempt'], epoch=grant['epoch'], outcome='failed',
                reason=reason, scope=receipt.SCOPE, **fields)


def quarantine(queue, grant):
    """Fence only this grant. A delayed exception must never displace a successor."""
    with queue.tx() as (db, at):
        row = queue._owned(db, grant)
        db.execute("UPDATE execution SET state='quarantined' WHERE n=?", (row['n'],))
        queue._log(db, at, 'BLOCKED', 'Unconfirmed process or lease', row['n'])


def reconcile(queue, n):
    """Private operator path. Verify retirement, do not kill a process to free a slot."""
    with queue.tx(writing=False) as (db, _):
        row = db.execute("SELECT * FROM execution WHERE n=? AND state='quarantined'", (n,)).fetchone()
        require(row, 'No quarantined attempt')
        grant = dict(attempt=n, epoch=row['epoch'], key=row['key'], owner=row['owner'])
    if row['pid']:
        require(re.fullmatch(r'Local\\Elsewhere-focused-43892-[a-f0-9]{32}', row['native']) and
                retired(row['pid'], row['birth'], row['native']), 'Worker still active or uncertain')
    require(available(), 'Lease still active or uncertain')
    queue.release(grant, dict(pid=row['pid'], birth=row['birth'], noChild=row['pid'] is None,
                              exited=True, nativeReleased=True))


class Pilot:
    def __init__(self, folder, cohort, *, now=None):
        self.data = read_cohort(folder, cohort)
        self.store = Path(folder)
        self.paths = {k: Path(p) for k, p in self.data['paths'].items()}
        self.reference = identity.Reference(identity.canonical(self.data['reference']))
        self.queue = receipt.Journal(folder, authority(self.data), now=now)

    def current(self):
        data = read_cohort(self.store, self.data['cohort'])
        require(data == self.data and self.queue.enabled(), 'Sharing disabled or authority changed')

    def measure(self, roots, tests):
        self.current()
        identity.selection(tests)
        require(set(tests) <= set(self.data['selected']), 'Outside the approved cohort')
        return identity.measure(roots['game'], roots['atlas'], tests, self.paths, self.data['verified'],
                                identity.KNOWN, self.reference)

    def recheck(self, roots, original):
        m = original.manifest
        tests = [m['side'] + '/' + p for p in m['tests']]
        current = self.measure(roots, tests)
        change = identity.compare(original, current)
        if change:
            raise identity.Refusal(**change)
        return self.queue.identify(current)

    def take(self, roots, tests, envelope):
        measured = self.measure(roots, tests)
        item = self.queue.identify(measured)
        claim.validate(item, envelope)
        require(receipt.materialize(self.store, measured.record) == item['manifest'], 'Manifest changed')
        self.current()
        return self.queue.take(item, envelope)

    def saved(self, req):
        require(claim.safe_id(req), 'Unknown subscription')
        with self.queue.tx(writing=False) as (db, _):
            row = db.execute('SELECT manifest FROM request WHERE id=?', (req,)).fetchone()
            require(row, 'Unknown subscription')
        return self.queue.saved(row[0])

    def consume(self, roots, req):
        item = self.recheck(roots, self.saved(req))
        self.current()
        return self.queue.consume(req, item)

    def disable(self):
        with self.queue.tx() as (db, at):
            if self.queue.enabled():
                with (self.store / 'disabled').open('xb') as f:
                    f.write(str(at).encode())
                self.queue._log(db, at, 'BLOCKED', 'Local sharing disabled', None)

    def launch(self, roots, req):
        """Advance one explicit request. A busy lease or lane leaves the reservation intact."""
        self.current()
        queue = self.queue
        state = queue.status(req)
        if state['state'] != 'queued':
            return state
        if not available():
            return dict(state, waiting='native_busy')
        original = self.saved(req)
        item = queue.identify(original)
        require(self.recheck(roots, original) == item, 'Request changed')
        admission = time.monotonic_ns()
        if not available():
            return dict(queue.status(req), waiting='native_busy')
        grant = queue.admit(state['attempt'])
        if not grant:
            return dict(queue.status(req), waiting='lane_busy')
        pending, finished = False, False
        run = {}
        try:
            require(item['key'] == grant['key'], 'Different owner')
            m = original.manifest
            with view(self.store, roots, self.paths, m['inputs']) as (root, home):
                self.recheck(roots, original)
                self.current()
                inspect(root, m['inputs'])
                before = time.monotonic_ns()
                pending = True
                run, code, raw = invoke(queue, grant, m, self.paths, root, home)
                require(code in (0, 1), 'Interrupted runner')
                pending = False
                run['admissionToLeaseMs'] = (None if run['leaseMs'] is None else
                                             (before - admission) // 1_000_000 + run['leaseMs'])
                parsed = receipt.report(m, code, raw)
                require(receipt.materialize(self.store, raw) == parsed['raw'], 'Incomplete log')
                run['report'] = parsed
                inspect(root, m['inputs'])
                self.recheck(roots, original)
                self.current()
                if parsed['passed']:
                    body = dict(attempt=grant['attempt'], epoch=grant['epoch'], identity=item,
                                scope=receipt.SCOPE, authority=queue.authority, outcome='passed',
                                runner=m['runner'], reviewer=m['policy']['closure'], writeExcluded=True,
                                expires=run['ended'] + receipt.DAY, **run)
                else:
                    body = failure(grant, 'failed_report', **run)
                queue.finish(grant, body)
                finished = True
        except BaseException as exc:
            if pending:
                quarantine(queue, grant)
            elif not finished:
                detail = exc.detail if isinstance(exc, identity.Refusal) else None
                reason = 'changed_after_exit' if run else 'unverified_view'
                queue.finish(grant, failure(grant, reason, detail=detail, **run))
            raise
        return queue.status(req)
