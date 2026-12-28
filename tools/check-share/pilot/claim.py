"""One trusted local test lane. No daemon, shared-network lock or CI authority.

The identity layer prepares candidates. Only the receipt layer can verify a pass.
An admission is a capability, separate from a subscriber's request number.
"""
from contextlib import closing, contextmanager
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import stat
import time


class Blocked(ValueError):
    """Preserve the existing owner and explain why this request cannot proceed."""


def require(ok, message):
    if not ok:
        raise Blocked(message)


def pack(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(value):
    return sha256(pack(value)).hexdigest()


def safe_id(value):
    return isinstance(value, str) and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:-]{0,159}', value)


ACTIVE = ('queued', 'running', 'committing', 'quarantined')
SCHEMA = """
CREATE TABLE IF NOT EXISTS execution(
 n INTEGER PRIMARY KEY, key TEXT NOT NULL, manifest TEXT NOT NULL, policy TEXT NOT NULL,
 suite TEXT NOT NULL, state TEXT NOT NULL, epoch INTEGER UNIQUE, created INTEGER NOT NULL,
 admitted INTEGER, heartbeat INTEGER, owner TEXT, pid INTEGER, birth TEXT, native TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS single_active ON execution(key)
 WHERE state IN ('queued','running','committing','quarantined');
CREATE UNIQUE INDEX IF NOT EXISTS physical ON execution((1))
 WHERE state IN ('running','committing','quarantined');
CREATE TABLE IF NOT EXISTS runner_slot(
 slot INTEGER PRIMARY KEY CHECK(slot=1), epoch INTEGER NOT NULL, attempt INTEGER REFERENCES execution,
 lastRelease BLOB, lastTime INTEGER NOT NULL);
INSERT OR IGNORE INTO runner_slot VALUES(1,0,NULL,NULL,0);
CREATE TABLE IF NOT EXISTS request(
 id TEXT PRIMARY KEY, parent TEXT NOT NULL, ticket TEXT NOT NULL, revision INTEGER NOT NULL,
 caller TEXT NOT NULL, created INTEGER NOT NULL, key TEXT NOT NULL, manifest TEXT NOT NULL,
 policy TEXT NOT NULL, envelope TEXT NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS subscription(
 request TEXT PRIMARY KEY REFERENCES request, attempt INTEGER NOT NULL REFERENCES execution,
 cancelled INTEGER, UNIQUE(request,attempt));
CREATE TABLE IF NOT EXISTS receipt(
 attempt INTEGER PRIMARY KEY REFERENCES execution, body BLOB NOT NULL, seal TEXT NOT NULL,
 ended INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS withdrawal(
 attempt INTEGER PRIMARY KEY REFERENCES receipt, reason TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS decision(
 seq INTEGER PRIMARY KEY, stamp INTEGER NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL,
 attempt INTEGER REFERENCES execution, request TEXT REFERENCES request, previous INTEGER REFERENCES execution);
"""


def validate(candidate, envelope):
    require(type(candidate) is dict and set(candidate) == {'key', 'manifest', 'policy', 'suite'} and all(
        isinstance(x, str) and re.fullmatch('[0-9a-f]{64}', x) for x in candidate.values()),
        'Expected a complete local execution identity')
    require(type(envelope) is dict and set(envelope) == {'id', 'parent', 'ticket', 'revision', 'caller'} and
            type(envelope['revision']) is int and envelope['revision'] > 0 and
            all(safe_id(envelope[k]) for k in ('id', 'parent', 'ticket', 'caller')),
            'Use a distinct non-sensitive request envelope')


class Queue:
    def __init__(self, folder, *, now=None, verify=None):
        self.root = Path(folder).absolute()
        require(self.root.resolve() == self.root and not any((p / '.git').exists()
                for p in (self.root, *self.root.parents)), 'Choose a private store outside all worktrees')
        require(not str(self.root).startswith(('\\\\', '//')), 'Use a local path')
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        if os.name == 'posix':
            require(self.root.stat().st_uid == os.getuid() and self.root.stat().st_mode & 0o077 == 0,
                    'Use an owner-only directory')
        self.db = self.root / 'focused.sqlite'
        self.now = now or (lambda: int(time.time()))
        self.verify = verify or (lambda identity, body: False)
        with closing(self._open()) as db:
            db.executescript(SCHEMA)
            for table in ('decision', 'receipt', 'withdrawal', 'request'):
                for op in ('DELETE', 'UPDATE'):
                    db.execute(f"""CREATE TRIGGER IF NOT EXISTS freeze_{table}_{op}
                      BEFORE {op} ON {table} BEGIN SELECT RAISE(ABORT,'append only'); END""")

    def _open(self):
        require(self.root.resolve() == self.root, 'Queue directory redirected')
        for suffix in ('', '-journal', '-shm', '-wal'):
            p = Path(str(self.db) + suffix)
            try:
                info = p.lstat()
            except FileNotFoundError:
                # A different client can finish its transaction and remove its journal here.
                continue
            require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and
                    not (getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT),
                    'Aliased queue file')
        db = sqlite3.connect(self.db, timeout=6, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('PRAGMA synchronous=FULL')
        return db

    @contextmanager
    def tx(self, *, writing=True):
        with closing(self._open()) as db:
            db.execute('BEGIN IMMEDIATE' if writing else 'BEGIN')
            try:
                stamp = self.now()
                last = db.execute('SELECT lastTime FROM runner_slot').fetchone()[0]
                require(type(stamp) is int and stamp >= last, 'Clock moved backwards. Reconcile before admission')
                if writing:
                    db.execute('UPDATE runner_slot SET lastTime=?', (stamp,))
                yield db, stamp
                db.commit()
            except BaseException:
                db.rollback()
                raise

    @staticmethod
    def _log(db, at, action, reason, n, request=None, prior=None):
        db.execute('INSERT INTO decision VALUES(NULL,?,?,?,?,?,?)', (at, action, reason, n, request, prior))

    def _verified(self, item, body):
        try:
            return self.verify(item, body) is True
        except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError):
            return False

    def _valid(self, db, at, n, item):
        r = db.execute("""SELECT r.*,e.state,e.key FROM receipt r JOIN execution e ON e.n=r.attempt
                         LEFT JOIN withdrawal w ON w.attempt=r.attempt
                         WHERE r.attempt=? AND w.attempt IS NULL""", (n,)).fetchone()
        if not r or r['key'] != item['key'] or r['state'] != 'passed' or not r['ended'] <= at < r['expires']:
            return None
        try:
            body = json.loads(r['body'])
            if r['seal'] == digest(body) and self._verified(item, body):
                return dict(id=n, seal=r['seal'], report=body, end=r['ended'], expires=r['expires'])
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def _lookup(self, db, at, item):
        row = db.execute('SELECT * FROM execution WHERE key=? ORDER BY n DESC LIMIT 1',
                         (item['key'],)).fetchone()
        if row:
            require(all(row[k] == v for k, v in item.items()), 'Key collision or changed manifest')
            n = row['n']
            if row['state'] in ACTIVE:
                require(row['state'] != 'quarantined' and
                        (row['state'] == 'queued' or 0 <= at-row['heartbeat'] < 120),
                        'Uncertain owner. Await reconciliation')
                return 'JOIN', n, 'Matching ' + row['state'] + ' attempt', None
            if self._valid(db, at, n, item):
                return 'REUSE', n, 'Unexpired verified local receipt', None
            previous = db.execute('SELECT expires FROM receipt WHERE attempt=?', (n,)).fetchone()
            if db.execute('SELECT 1 FROM withdrawal WHERE attempt=?', (n,)).fetchone():
                why = 'Receipt was withdrawn'
            elif row['state'] == 'passed':
                why = 'Receipt expired' if previous and at >= previous['expires'] else 'Receipt failed revalidation'
            else:
                why = 'Previous ' + row['state'] + ' attempt is ineligible'
            return 'RUN', None, why, n
        prior = db.execute('SELECT n FROM execution WHERE suite=? ORDER BY n DESC LIMIT 1',
                           (item['suite'],)).fetchone()
        return 'RUN', None, ('Changed execution inputs' if prior else 'No prior receipt'), prior[0] if prior else None

    def preview(self, item):
        validate(item, dict(id='preview', parent='preview', ticket='preview', caller='preview', revision=1))
        with self.tx(writing=False) as (db, at):
            action, n, reason, previous = self._lookup(db, at, item)
            return dict(action=action, attempt=n, reason=reason, previous=previous)

    def take(self, item, envelope):
        validate(item, envelope)
        item, envelope = item.copy(), envelope.copy()
        req = envelope['id']
        seal = digest([item, envelope])
        for retry in range(2):
            try:
                with self.tx() as (db, at):
                    old = db.execute('SELECT envelope FROM request WHERE id=?', (req,)).fetchone()
                    if old:
                        require(old[0] == seal, 'Request replay changed')
                        return self._status(db, req, at)
                    action, n, reason, prior = self._lookup(db, at, item)
                    if action == 'RUN':
                        n = db.execute("""INSERT INTO execution(key,manifest,policy,suite,state,created)
                                        VALUES(?,?,?,?,'queued',?)""",
                                       (item['key'], item['manifest'], item['policy'], item['suite'], at)).lastrowid
                    db.execute('INSERT INTO request VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
                               (req, envelope['parent'], envelope['ticket'], envelope['revision'], envelope['caller'],
                                at, item['key'], item['manifest'], item['policy'], seal, action, reason))
                    db.execute('INSERT INTO subscription VALUES(?,?,NULL)', (req, n))
                    self._log(db, at, action, reason, n, req, prior)
                    return self._status(db, req, at)
            except sqlite3.IntegrityError as exc:
                if retry or exc.sqlite_errorcode not in (sqlite3.SQLITE_CONSTRAINT_UNIQUE,
                                                         sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY):
                    raise
                # A lost uniqueness race returns to lookup. It never invokes a runner.
        raise Blocked('Unresolved claim conflict')

    def _status(self, db, req, at):
        r = db.execute("""SELECT r.id,r.ticket,r.action,r.reason,s.attempt,s.cancelled,e.state,e.epoch,
                          e.created,e.admitted,e.heartbeat,x.seal,x.ended,x.expires,w.reason revoked
                          FROM request r JOIN subscription s ON s.request=r.id JOIN execution e ON e.n=s.attempt
                          LEFT JOIN receipt x ON x.attempt=e.n LEFT JOIN withdrawal w ON w.attempt=e.n
                          WHERE r.id=?""", (req,)).fetchone()
        require(r, 'Unknown subscription')
        value = dict(r)
        if value['cancelled'] is not None or value['revoked'] is not None:
            value.update(action='WITHDRAWN', state='withdrawn')
        elif value['state'] in ('failed', 'lost'):
            value['action'] = 'FAILED'
        elif value['state'] in ('quarantined', 'running', 'committing'):
            if value['state'] == 'quarantined' or at-value['heartbeat'] >= 120:
                value.update(action='BLOCKED', state='quarantined')
        elif value['state'] == 'passed':
            item = dict(db.execute('SELECT key,manifest,policy,suite FROM execution WHERE n=?',
                                   (value['attempt'],)).fetchone())
            if not self._valid(db, at, value['attempt'], item):
                value.update(action='BLOCKED', state='ineligible')
        return value

    def status(self, req):
        with self.tx(writing=False) as (db, at):
            return self._status(db, req, at)

    def admit(self, attempt=None):
        with self.tx() as (db, at):
            slot = db.execute('SELECT * FROM runner_slot').fetchone()
            if slot['attempt'] is not None:
                return None
            r = db.execute("SELECT * FROM execution WHERE state='queued' ORDER BY n LIMIT 1").fetchone()
            if not r or (attempt is not None and r['n'] != attempt):
                return None
            n, epoch, owner = r['n'], slot['epoch'] + 1, secrets.token_hex(24)
            db.execute('UPDATE runner_slot SET epoch=?,attempt=?', (epoch, n))
            db.execute("""UPDATE execution SET state='running',owner=?,epoch=?,admitted=?,heartbeat=?
                          WHERE n=? AND state='queued'""", (owner, epoch, at, at, n))
            self._log(db, at, 'ADMIT', 'Exclusive physical lane', n)
            return dict(attempt=n, key=r['key'], epoch=epoch, owner=owner)

    @staticmethod
    def _valid_grant(grant):
        require(type(grant) is dict and all(type(grant.get(k)) is int and grant[k] > 0
                for k in ('attempt', 'epoch')) and safe_id(grant.get('owner')) and safe_id(grant.get('key')),
                'Invalid runner grant')

    @staticmethod
    def _owned(db, grant, states=('running',)):
        Queue._valid_grant(grant)
        row = db.execute("""SELECT e.* FROM execution e JOIN runner_slot s ON s.attempt=e.n AND s.epoch=e.epoch
                            WHERE e.n=? AND e.epoch=? AND e.owner=? AND e.key=?""",
                         tuple(grant[k] for k in ('attempt', 'epoch', 'owner', 'key'))).fetchone()
        require(row and row['state'] in states, 'Expired or stale owner')
        return row

    def beat(self, grant, pid, birth, native):
        with self.tx() as (db, at):
            row = self._owned(db, grant)
            require(at - row['heartbeat'] < 120 and type(pid) is int and pid > 0 and birth and native and
                    (not row['pid'] or (row['pid'], row['birth'], row['native']) == (pid, str(birth), str(native))),
                    'Lost or changed child')
            birth, native = str(birth), str(native)
            db.execute('UPDATE execution SET heartbeat=?,pid=?,birth=?,native=? WHERE n=?',
                       (at, pid, birth, native, row['n']))

    def finish(self, grant, body):
        """Called only on confirmed physical exit. A failure is terminal for all current subscribers."""
        with self.tx() as (db, at):
            self._valid_grant(grant)
            n = grant['attempt']
            old = db.execute('''SELECT e.state,e.epoch,e.owner,e.key,e.manifest,e.policy,e.suite,r.seal
                                FROM execution e JOIN receipt r ON r.attempt=e.n WHERE e.n=?''', (n,)).fetchone()
            if old:
                # An acknowledgement can be lost after COMMIT. Return the exact existing decision only.
                require(all(old[k] == grant[k] for k in ('key', 'epoch', 'owner')) and
                        old['seal'] == digest(body), 'Another owner or outcome closed this attempt')
                item = {k: old[k] for k in ('key', 'policy', 'manifest', 'suite')}
                require(old['state'] == 'failed' or self._valid(db, at, n, item), 'Receipt no longer eligible')
                return dict(attempt=n, state=old['state'], seal=old['seal'])
            r = self._owned(db, grant)
            require(at - r['heartbeat'] < 120, 'Unresolved physical owner')
            db.execute("UPDATE execution SET state='committing' WHERE n=?", (n,))
            item = {k: r[k] for k in ('key', 'policy', 'manifest', 'suite')}
            passed = self._verified(item, body)
            state = 'passed' if passed else 'failed'
            seal = digest(body)
            db.execute('INSERT INTO receipt VALUES(?,?,?,?,?)', (n, pack(body), seal, at, at+86400 if passed else at))
            db.execute('UPDATE execution SET state=? WHERE n=?', (state, n))
            db.execute('UPDATE runner_slot SET attempt=NULL,lastRelease=?', (pack([n, at, state, seal]),))
            self._log(db, at, state.upper(), 'Verified receipt' if passed else 'Ineligible report', n)
            return dict(attempt=n, state=state, seal=seal)

    def consume(self, req, item):
        with self.tx(writing=False) as (db, at):
            s = self._status(db, req, at)
            require(s['state'] == 'passed', 'No deliverable success for this subscription')
            fields = db.execute('SELECT * FROM execution WHERE n=?', (s['attempt'],)).fetchone()
            require(type(item) is dict and set(item) == {'key','manifest','policy','suite'} and all(fields[k] == v for k,v in item.items()),
                    'Consumer inputs changed')
            receipt = self._valid(db, at, s['attempt'], item)
            require(receipt, 'Stale, incomplete or unverified receipt')
            return receipt

    def cancel(self, req):
        with self.tx() as (db, at):
            s = self._status(db, req, at)
            n = s['attempt']
            if s['cancelled'] is not None:
                return
            db.execute('UPDATE subscription SET cancelled=? WHERE request=?', (at, req))
            left = db.execute('SELECT count(*) FROM subscription WHERE attempt=? AND cancelled IS NULL', (n,)).fetchone()
            if not left[0]:
                db.execute("UPDATE execution SET state='cancelled' WHERE n=? AND state='queued'", (n,))
            self._log(db, at, 'WITHDRAWN', 'Subscriber cancelled', n, req)

    def quarantine(self, uncertain=False):
        with self.tx() as (db, at):
            row = db.execute("SELECT * FROM execution WHERE state IN ('running','committing')").fetchone()
            if not row or (not uncertain and at - row['heartbeat'] < 120):
                return False
            db.execute("UPDATE execution SET state='quarantined' WHERE n=?", (row['n'],))
            self._log(db, at, 'BLOCKED', 'Uncertain worker or lease', row['n'])
            return True

    def release(self, grant, observation):
        with self.tx() as (db, at):
            r = self._owned(db, grant, ('quarantined',))
            require(type(observation) is dict and observation.get('exited') is True and
                    observation.get('nativeReleased') is True and
                    ((r['pid'] is not None and observation.get('pid') == r['pid'] and
                      str(observation.get('birth')) == r['birth']) or
                     (r['pid'] is None and observation.get('noChild') is True and
                      observation.get('pid') is None and observation.get('birth') is None)),
                    'Need exact child exit and release of the native lease')
            db.execute("UPDATE execution SET state='lost' WHERE n=?", (r['n'],))
            released = dict(attempt=r['n'], epoch=r['epoch'], pid=r['pid'], birth=r['birth'],
                            at=at, exited=True, nativeReleased=True)
            db.execute('UPDATE runner_slot SET attempt=NULL,lastRelease=?', (pack(released),))
            self._log(db, at, 'FAILED', 'Reconciled lost worker', r['n'])

    def revoke(self, attempt, reason):
        require(isinstance(reason, str) and 0 < len(reason.strip()) < 512, 'Missing withdrawal reason')
        with self.tx() as (db, at):
            if db.execute('INSERT OR IGNORE INTO withdrawal VALUES(?,?,?)', (attempt, reason, at)).rowcount:
                self._log(db, at, 'WITHDRAWN', reason, attempt)
            return [x[0] for x in db.execute('SELECT request FROM subscription WHERE attempt=?', (attempt,))]
