"""One-workstation focused tests. Every operation requires a named private cohort."""
import argparse
import json
from pathlib import Path
import sqlite3
import sys

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import claim
import execute
import explain
import identity
from receipt import SCOPE


class Parser(argparse.ArgumentParser):
    def error(self, message):
        # argparse's original message can contain raw labels, paths and unknown switches.
        raise claim.Blocked('Expected an explicit local operation')


def parse(args):
    parser = Parser(allow_abbrev=False, description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('list', 'preview', 'run', 'explain', 'status', 'disable'):
        sub = commands.add_parser(name, allow_abbrev=False)
        sub.add_argument('--store', required=True, type=Path)
        sub.add_argument('--cohort', required=True)
        if name in ('preview', 'run', 'status'):
            sub.add_argument('--game', required=True, type=Path)
            sub.add_argument('--atlas', required=True, type=Path)
        if name in ('preview', 'run'):
            sub.add_argument('--ticket', required=True)
            sub.add_argument('tests', nargs='+', help='explicit game/tests/... or atlas/tests/... files')
        if name in ('run', 'explain', 'status'):
            sub.add_argument('--id', required=True)
        if name == 'run':
            sub.add_argument('--revision', required=True, type=int)
            sub.add_argument('--agent', default='local')
            sub.add_argument('--parent')
    values = vars(parser.parse_args(args))
    for key in ('id', 'cohort', 'ticket', 'agent', 'parent'):
        if values.get(key) is not None:
            claim.require(claim.safe_id(values[key]), 'Expected an explicit local operation')
    claim.require(values.get('revision', 1) > 0, 'Expected an explicit local operation')
    if 'tests' in values:
        identity.selection(values['tests'])
    return values


def perform(params):
    op = params['command']
    req = params.get('id')
    tests = params.get('tests')
    roots = {k: execute.local_path(params[k]) for k in ('game', 'atlas') if k in params}
    pilot = execute.Pilot(params['store'], params['cohort'])
    q = pilot.queue
    if op == 'list':
        return dict(scope=SCOPE, enabled=q.enabled(), tests=pilot.data['selected'],
                    fallback='Use the native command manually with explicit paths. No automatic fallback.')
    if op == 'disable':
        pilot.disable()
        return dict(scope=SCOPE, enabled=False, next='Use the original native runner.')
    if op == 'preview':
        measured = pilot.measure(roots, tests)
        preview = q.preview(q.identify(measured))
        return explain.describe(pilot, measured, preview, ticket=params['ticket'])
    waiting = None
    if op == 'run':
        envelope = dict(id=req, parent=params.get('parent') or req, ticket=params['ticket'],
                        revision=params['revision'], caller=params['agent'])
        state = pilot.take(roots, tests, envelope)
        if state['state'] == 'queued':
            waiting = pilot.launch(roots, req).get('waiting')
    saved = pilot.saved(req)
    decision = explain.describe(pilot, saved, q.status(req))
    if waiting and decision['state'] == 'queued':
        decision['waiting'] = waiting
    if op != 'explain' and decision['state'] == 'passed' and decision.get('receipt'):
        try:
            taken = pilot.consume(roots, req)
            claim.require(taken['seal'] == decision['receipt']['seal'], 'Changed evidence')
        except (ValueError, OSError, sqlite3.Error) as exc:
            problem = explain.refusal(exc)
            decision.update(action='BLOCKED', missing=[problem['reason']], **problem)
            decision.pop('receipt', None)
            decision['next'] = 'Recheck the selected files and the approved pair.'
        else:
            decision.update(eligible=True, next='Use this result only for the selected local iteration.')
    return decision


def main(args):
    params = {}
    try:
        params = parse(args)
        return perform(params)
    except (OSError, ValueError, KeyError, TypeError, sqlite3.Error, RuntimeError) as exc:
        return explain.blocked(exc, params.get('tests'), params.get('id'), params.get('ticket'))


if __name__ == '__main__':
    decision = main(sys.argv[1:])
    print(json.dumps(decision, sort_keys=True))
    sys.exit(2 if decision.get('action') in ('FAILED', 'BLOCKED', 'WITHDRAWN') else 0)
