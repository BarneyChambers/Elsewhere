import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { testArgs } from '../tools/check.cjs';

// Unit-level inert outcomes in an empty private temporary queue. The operator's
// separate physical exercise uses these fixture bytes outside any checkout.
// A focused test must never start a nested copy of tools/check.cjs.
const fixture = {
  "atlas/tests/ledger.test.js": "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { balance } from '../src/ledger.js';\ntest('a ledger counts each entry once', () => assert.equal(balance([2, 5]), 7));\n",
  "atlas/src/ledger.js": "import { count } from './counter.js';\nexport const balance = entries => count(entries);\n",
  "atlas/src/counter.js": "export const count = entries => entries.reduce((total, item) => total + item, 0);\n",
  "atlas/tests/independent.test.js": "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('an empty list has no entries', () => assert.equal([].length, 0));\n"
};
const changed = "export const count = entries => entries.reduce((total, item) => item + total, 0);\n";

function check(script) {
  const dir = fileURLToPath(new URL('../tools/check-share/pilot/', import.meta.url));
  const code = `import sys, json, tempfile
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import claim, cli, execute, explain, identity, receipt
fixture, changed = json.load(sys.stdin)
` + script;
  return JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', '-B', '-X', 'utf8', '-c', code, dir], {
      input: JSON.stringify([fixture, changed]), encoding: 'utf8', timeout: 20000, windowsHide: true
    }));
}

test('pilot rejects failed, truncated, ambiguous and incomplete zero-exit output', () => {
  const observations = check(String.raw`
m = dict(side='atlas', expected=['fixture'])
raw = ('focused tests · 2 workers · atlas\n✔ fixture (0.1ms)\nℹ tests 1\nℹ suites 0\n'
       'ℹ pass 1\nℹ fail 0\nℹ cancelled 0\nℹ skipped 0\nℹ todo 0\nℹ duration_ms 1.2\n')
bad = ['',raw[:-9], raw+raw, raw.replace('fixture', 'other'), raw.replace('2 workers','3 workers'),
       raw.replace('ℹ tests 1', 'ℹ tests 1\nℹ tests 1'), raw.replace('✔', '✖'), raw + 'unexpected']
bad += [raw.replace('ℹ '+name+' 0','ℹ '+name+' 1') for name in ['fail','cancelled','skipped','todo']]
bad += [raw.replace('ℹ '+name+' 1','ℹ '+name+' 0') for name in ['tests','pass']]
results = [receipt.report(m,0,x.encode())['passed'] for x in bad]
print(json.dumps([receipt.report(m,0,raw.encode())['passed'], receipt.report(m,1,raw.encode())['passed'], results]))
`);
  assert.deepEqual(observations, [true, false, Array(14).fill(false)]);
});

test('pilot groups five subscribers and fences a lost owner before another admission', () => {
  const trace = check(String.raw`
now = [100]
with tempfile.TemporaryDirectory() as home:
    q = claim.Queue(Path(home)/'store', now=lambda:now[0])
    item = {k:claim.digest(k) for k in ['key','manifest','policy','suite']}
    def join(i):
        return q.take(item, dict(id='id'+str(i),parent='group',ticket='fixture',revision=1,caller='local'))
    rows = [join(0),join(1)]
    a = q.admit(rows[0]['attempt'])
    rows.extend(join(i) for i in range(2,5))
    q.cancel('id1')
    assert q.status('id1')['action'] == 'WITHDRAWN'
    assert q.admit() is None
    now[0] += 120
    assert q.quarantine() and q.admit() is None
    q.release(a, dict(noChild=True,exited=True,nativeReleased=True))
    b = q.admit(join(5)['attempt'])
    assert b['epoch'] > a['epoch']
    try: q.finish(a, {'stale':True})
    except claim.Blocked: pass
    else: raise AssertionError()
    assert q.finish(b, {'passed':True})['state']=='failed'
    print(json.dumps([[r['action'] for r in rows],len(set(r['attempt'] for r in rows)),q.status('id0')['state']]))
`);
  assert.deepEqual(trace, [['RUN', 'JOIN', 'JOIN', 'JOIN', 'JOIN'], 1, 'lost']);
});

test('two-level ledger edit identifies its consumer without widening the native command', () => {
  const result = check(String.raw`
test, middle, leaf, unrelated = fixture
def read(values, names):
    manifest = dict(schema=1,scope='local-focused',side='atlas',tests=names[:1],pair={},tools={},
        environment={},runner={},policy={},inputs={k:identity.describe(values[k].encode()) for k in names},
        chains={k:names[:i+1] for i,k in enumerate(names)},expected=['fixture'],report={})
    return identity.Measurement(identity.canonical(manifest), b'[]')
old = read(fixture, [test,middle,leaf])
after = {**fixture,leaf:changed}
current = read(after, [test,middle,leaf])
diff = identity.compare(old,current)
assert old.key != current.key and diff['prior'] != diff['current']
assert read(fixture,[unrelated]).key == read(after,[unrelated]).key
print(json.dumps([explain.cause(diff), diff['chain']]))
`);
  assert.deepEqual(result, ['changed_transitive_source', Object.keys(fixture).slice(0,3)]);
  assert.deepEqual(testArgs(['tests/check-share-pilot.test.js'], false),
    ['--test', '--test-concurrency=2', 'tests/check-share-pilot.test.js']);
});

test('unknown operations, peer flags, network stores and implicit discovery cannot start a pilot', () => {
  const result = check(String.raw`
with tempfile.TemporaryDirectory() as tmp:
    local = Path(tmp)/'empty'
    args = ['--store',str(local),'--cohort','reviewed']
    calls = [['sync', *args], ['run',*args], ['list',*args,'--peer','other'],
             ['list','--store',r'\\example.invalid\share\store','--cohort','reviewed'],
             ['list','--store',str(local)], ['list',*args]]
    results = [cli.main(line)['action'] for line in calls]
    assert not local.exists()
    print(json.dumps(results))
`);
  assert.deepEqual(result, Array(6).fill('BLOCKED'));
});

test('local receipt expires at physical end plus one day even when publication was later', () => {
  const trace = check(String.raw`
with tempfile.TemporaryDirectory() as home:
    now = [1000]
    q = receipt.Journal(Path(home)/'inert',claim.digest('private unit only'),now=lambda:now[0])
    command = dict(args=['node','tools/check.cjs','tests/ledger.test.js'],workers=2,discovery=False)
    m = dict(schema=1,scope='local-focused',side='atlas',tests=['tests/ledger.test.js'],pair={},tools={},
        environment={},runner=command,policy=dict(closure='inert'),inputs={},chains={},expected=['fixture'],report={})
    original = identity.Measurement(identity.canonical(m),b'[]')
    item = q.identify(original)
    receipt.materialize(q.root,original.record)
    queued = q.take(item,dict(id='a',parent='group',ticket='fixture',revision=1,caller='local'))
    g = q.admit(queued['attempt'])
    q.beat(g,42,'inert','unit')
    raw = ('focused tests · 2 workers · atlas\n✔ fixture (0.1ms)\nℹ tests 1\nℹ suites 0\n'
           'ℹ pass 1\nℹ fail 0\nℹ cancelled 0\nℹ skipped 0\nℹ todo 0\nℹ duration_ms 1.2\n').encode()
    raw_key = receipt.materialize(q.root,raw)
    record = dict(attempt=g['attempt'],epoch=g['epoch'],pid=42,birth='inert',native='unit',
        runner=command,authority=q.authority,scope=m['scope'],identity=item,reviewer='inert',
        nativeReleased=True,writeExcluded=True,started=1000,ended=1002,expires=87402,
        outcome='passed',report=receipt.report(m,0,raw))
    now[0]=1011
    assert q.finish(g,record)['state']=='passed'
    assert q.consume('a',item)['expires']==87402
    now[0]=87401
    within=q.preview(item)
    assert q.consume('a',item)['expires']==87402
    now[0]=87402
    refused=q.status('a')
    assert refused['expires']==87402
    print(json.dumps([within['action'],refused['action'],q.preview(item)['reason']]))
`);
  assert.deepEqual(trace, ['REUSE', 'BLOCKED', 'Receipt expired']);
});
