"""Strict Node spec reports, private evidence and non-sliding local receipts."""
from collections import Counter
from hashlib import sha256
import json
import os
import re
from tempfile import NamedTemporaryFile

import claim
import identity
from claim import require

DAY = 86400
MAX_LOG = 512 * 1024
SCOPE = 'local-focused'
TIMING = r'[0-9]+(?:\.[0-9]+)?'
CASE = re.compile(r'✔ (.+) \(' + TIMING + r'(?:ms|s)\)')
TOTAL = re.compile(r'ℹ (tests|suites|pass|fail|cancelled|skipped|todo) ([0-9]+)')


def report(m, code, raw):
    """A zero exit is necessary. Every line, including the native lease banner, must agree."""
    expected = m['expected']
    valid = type(code) is int and code == 0 and bool(expected) and len(raw) <= MAX_LOG
    lines = raw.decode('utf8', 'replace').replace('\r\n', '\n').split('\n')
    if lines[-1:] == ['']:
        lines.pop()
    if m['side'] == 'game':
        prefix = '$ node Elsewhere/tools/check.cjs ' + ' '.join('"' + p + '"' for p in m['tests'])
        valid &= bool(lines) and lines.pop(0) == prefix
    banner = 'focused tests · 2 workers · ' + m['side']
    valid &= bool(lines) and lines.pop(0) == banner
    names, counts = [], {}
    while lines and (case := CASE.fullmatch(lines[0])):
        lines.pop(0)
        names.append(case[1])
    while lines and (total := TOTAL.fullmatch(lines[0])):
        lines.pop(0)
        if total[1] in counts or len(total[2]) > 8:
            valid = False
            break
        counts[total[1]] = int(total[2])
    clean = {'tests': len(expected), 'suites': 0, 'pass': len(expected), 'fail': 0,
             'cancelled': 0, 'skipped': 0, 'todo': 0}
    valid &= (Counter(names) == Counter(expected) and counts == clean and len(lines) == 1
              and bool(re.fullmatch('ℹ duration_ms ' + TIMING, lines[0])))
    return dict(passed=valid, counts=counts, cases=names, exit=code, raw=sha256(raw).hexdigest())


def materialize(root, raw):
    """Content addressing keeps large reads and writes out of the claim transaction."""
    key = sha256(raw).hexdigest()
    dest = root / key
    if os.path.lexists(dest):
        require(read(root, key) == raw, 'Evidence collision')
        return key
    with NamedTemporaryFile(dir=root, delete=False) as f:
        temp = f.name
        try:
            f.write(raw)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            f.close()
            os.unlink(temp)
            raise
    try:
        # Windows rename is atomic and refuses an existing destination.
        os.rename(temp, dest)
    except FileExistsError:
        require(read(root, key) == raw, 'Evidence collision')
    finally:
        if os.path.lexists(temp):
            os.unlink(temp)
    return key


def read(root, key):
    require(type(key) is str and re.fullmatch('[a-f0-9]{64}', key), 'Invalid evidence reference')
    path = identity.physical(root / key, 'evidence')
    require(path.stat().st_size <= MAX_LOG, 'Unexpected evidence size')
    raw = identity.read(path, 'evidence')
    require(sha256(raw).hexdigest() == key, 'Evidence changed')
    return raw


def execution(measurement, authority):
    item = measurement.candidate()
    # The host's selected release, adapter, parser and closure are separate from the caller.
    policy = claim.digest([authority, item['policy']])
    return dict(item, key=claim.digest([item['manifest'], policy]), policy=policy)


class Journal(claim.Queue):
    def __init__(self, folder, authority, *, now=None):
        self.authority = authority
        super().__init__(folder, now=now, verify=self.verify_report)

    def identify(self, measurement):
        return execution(measurement, self.authority)

    def saved(self, key):
        return identity.Measurement(read(self.root, key), b'[]')

    def enabled(self):
        return not os.path.lexists(self.root / 'disabled')

    def verify_report(self, item, body):
        if not self.enabled() or body.get('outcome') != 'passed':
            return False
        measurement = self.saved(item['manifest'])
        m = measurement.manifest
        raw = read(self.root, body['report']['raw'])
        parsed = report(m, body['report']['exit'], raw)
        return (item == self.identify(measurement) == body['identity']
                and body['scope'] == m['scope'] == SCOPE and body['authority'] == self.authority
                and body['runner'] == m['runner'] and body['reviewer'] == m['policy']['closure']
                and body['writeExcluded'] is True and body['nativeReleased'] is True
                and parsed['passed'] and claim.pack(parsed) == claim.pack(body['report'])
                and type(body['started']) is int and type(body['ended']) is int
                and body['started'] <= body['ended'] <= self.now() < body['expires'] == body['ended'] + DAY)

    def _valid(self, db, at, n, item):
        receipt = super()._valid(db, at, n, item)
        if not receipt:
            return None
        row = db.execute('SELECT * FROM execution WHERE n=?', (n,)).fetchone()
        body = receipt['report']
        if (body.get('attempt') != n or body.get('epoch') != row['epoch']
                or not row['pid'] or body.get('pid') != row['pid'] or body.get('birth') != row['birth']
                or body.get('native') != row['native'] or body['started'] < row['admitted']
                or not body['ended'] <= receipt['end'] <= at < body['expires']):
            return None
        # The physical run may end before publication. Always use the earlier clock.
        return dict(receipt, end=body['ended'], expires=body['expires'])

    def _status(self, db, req, at):
        row = super()._status(db, req, at)
        if row['state'] in ('passed', 'ineligible'):
            try:
                body = db.execute('SELECT body FROM receipt WHERE attempt=?', (row['attempt'],)).fetchone()
                record = json.loads(body[0])
                if claim.digest(record) == row['seal'] and record['expires'] == record['ended'] + DAY:
                    row.update(ended=record['ended'], expires=record['expires'])
            except (TypeError, KeyError, ValueError):
                row.update(ended=None, expires=None)
        return row

    def _lookup(self, db, at, item):
        action, n, reason, previous = super()._lookup(db, at, item)
        if reason == 'Receipt failed revalidation':
            try:
                row = db.execute('SELECT body,seal FROM receipt WHERE attempt=?', (previous,)).fetchone()
                body = json.loads(row[0])
                if row[1] == claim.digest(body) and at >= body['expires']:
                    reason = 'Receipt expired'
            except (ValueError, TypeError, KeyError):
                pass
        return action, n, reason, previous
