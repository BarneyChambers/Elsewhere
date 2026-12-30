"""Bounded decisions. Never print environment values, raw output, storage or installation paths."""
import json

import claim
import identity
import execute
from receipt import SCOPE


def cause(detail):
    field = detail.get('field')
    if field == 'inputs':
        if len(detail.get('chain', ())) > 2:
            return 'changed_transitive_source'
        if 'test.' in detail.get('path', ''):
            return 'changed_test'
        return 'changed_input'
    return {'tools': 'changed_execution', 'runner': 'changed_execution',
            'generator': 'changed_product', 'embedded': 'invalid_pair', 'pair': 'invalid_pair',
            'environment': 'changed_environment', 'policy': 'policy_change',
            'scope': 'scope_denied', 'report': 'changed_report'}.get(field, 'uncertain_closure')


def refusal(exc):
    if isinstance(exc, identity.Refusal):
        detail = dict(exc.detail)
        # Known environment settings have canonical digest labels, never raw values.
        if detail.get('field') == 'environment' and detail.get('path') in identity.KNOWN:
            detail['path'] = 'settings'
        return dict(reason=cause(detail), changed=[detail])
    if isinstance(exc, claim.Blocked):
        errors = {'Uncertain owner. Await reconciliation': 'uncertain_owner',
                  'Sharing disabled or authority changed': 'sharing_disabled',
                  'Outside the approved cohort': 'unreviewed_closure',
                  'Only a local desktop client may use the pilot': 'local_clients_only',
                  'Choose an absolute local Windows path': 'local_store_required',
                  'Use a local fixed volume': 'local_store_required',
                  'Storage inside a checkout': 'checkout_store',
                  'Wrong local cohort or device': 'unapproved_cohort',
                  'Unknown subscription': 'unknown_subscription',
                  'Request replay changed': 'request_conflict',
                  'Clock moved backwards. Reconcile before admission': 'uncertain_clock',
                  'Expired or stale owner': 'stale_epoch',
                  'Worker still active or uncertain': 'live_worker',
                  'Lease still active or uncertain': 'uncertain_lease',
                  'Evidence changed': 'invalid_evidence',
                  'No deliverable success for this subscription': 'no_current_success',
                  'Stale, incomplete or unverified receipt': 'invalid_evidence',
                  'Consumer inputs changed': 'changed_input',
                  'Need exact child exit and release of the native lease': 'uncertain_lease',
                  'Cannot exclude concurrent writes': 'unverified_view',
                  'Named local tests only': 'scope_denied',
                  'Expected an explicit local operation': 'invalid_command'}
        return dict(reason=errors.get(str(exc), 'missing_proof'), changed=[])
    return dict(reason='missing_proof', changed=[])


def fallback(tests):
    side, paths = identity.selection(tests)
    return dict(directory=side, args=(['pnpm', 'test'] if side == 'game' else
                                     ['node', 'tools/check.cjs']) + paths, automatic=False)


def blocked(exc, tests=None, request=None, ticket=None):
    why = refusal(exc)
    native = None
    if tests:
        try:
            native = fallback(tests)
        except identity.Refusal:
            pass
    return dict(scope=SCOPE, action='BLOCKED', request=request, ticket=ticket, identity=None,
                previous=None, missing=[why['reason']], native=native, eligible=False,
                next='Resolve the missing proof or use the named command independently.', **why)


def describe(pilot, measurement, decision, *, ticket=None):
    q = pilot.queue
    m = measurement.manifest
    record = dict(scope=SCOPE, request=decision.get('id'), ticket=decision.get('ticket', ticket),
                  action=decision['action'], identity=q.identify(measurement)['key'],
                  attempt=decision['attempt'], state=decision.get('state', 'preview'),
                  expected=m['expected'], changed=[], missing=[], eligible=False,
                  native=dict(directory=m['side'], args=execute.command(m), automatic=False))
    with q.tx(writing=False) as (db, at):
        if record['request']:
            prev = db.execute('SELECT previous FROM decision WHERE request=? ORDER BY seq LIMIT 1',
                              (record['request'],)).fetchone()
            previous = prev[0] if prev else None
        else:
            previous = decision.get('previous')
        n = record['attempt']
        links = db.execute('SELECT request FROM subscription WHERE attempt=? ORDER BY rowid', (n,)).fetchall()
        record.update(leader=links[0][0] if links else None, subscribers=[r[0] for r in links])
        old = previous or (n if decision['action'] == 'REUSE' else None)
        prior = db.execute('''SELECT e.manifest, r.seal FROM execution e LEFT JOIN receipt r
                              ON r.attempt=e.n WHERE e.n=?''', (old,)).fetchone()
        record['previous'] = dict(attempt=old, seal=prior['seal']) if prior else None
        reason = {'No prior receipt': 'no_prior_observation', 'Matching queued attempt': 'queued_leader',
                  'Matching running attempt': 'running_leader', 'Matching committing attempt': 'committing_leader',
                  'Unexpired verified local receipt': 'verified_local_receipt',
                  'Receipt expired': 'expired_success', 'Receipt was withdrawn': 'withdrawn',
                  'Receipt failed revalidation': 'invalid_evidence',
                  'Previous cancelled attempt is ineligible': 'cancelled',
                  'Previous failed attempt is ineligible': 'failed_report',
                  'Previous lost attempt is ineligible': 'lost_owner'}.get(decision['reason'], 'changed_execution')
        if prior and prior['manifest'] != measurement.key:
            try:
                detail = identity.compare(q.saved(prior['manifest']), measurement)
                if detail:
                    record.update(changed=[detail])
                    reason = cause(detail)
            except (ValueError, OSError):
                reason = 'invalid_evidence'
        if record['action'] == 'WITHDRAWN':
            reason = 'withdrawn' if decision.get('revoked') else 'cancelled'
        if record['state'] == 'quarantined':
            reason = 'uncertain_owner'
        if record['state'] == 'ineligible':
            reason = 'expired_success' if (decision.get('expires') or at + 1) <= at else 'invalid_evidence'
            if not q.enabled():
                reason = 'sharing_disabled'
        if record['action'] == 'FAILED':
            reason = 'lost_owner' if record['state'] == 'lost' else 'failed_report'
            row = db.execute('SELECT body, seal FROM receipt WHERE attempt=?', (n,)).fetchone()
            if row:
                body = json.loads(row[0])
                if claim.digest(body) == row[1] and body.get('reason') in ('changed_after_exit', 'unverified_view'):
                    reason = body['reason']
                    if body.get('detail'):
                        record['changed'] = [body['detail']]
        if n and (record['state'] == 'passed' or record['action'] == 'REUSE'):
            result = q._valid(db, at, n, q.identify(measurement))
            if result:
                record['receipt'] = dict(attempt=n, seal=result['seal'], age=at - result['end'],
                                         ended=result['end'], expires=result['expires'])
            else:
                record['action'], reason = 'BLOCKED', 'invalid_evidence'
    if record['action'] in ('FAILED', 'WITHDRAWN', 'BLOCKED') or reason in ('invalid_evidence', 'expired_success'):
        record['missing'].append(reason)
    action = record['action']
    if record['state'] == 'queued':
        step = 'Resubmit the same request when the native lane is available.'
    elif record.get('receipt'):
        step = 'Recheck this checkout with status before using the local result.'
    else:
        step = {'JOIN': 'Observe this subscription with status.', 'RUN': 'Use run with these explicit tests.',
                'FAILED': 'Inspect the failure. A new request needs a new ID.',
                'WITHDRAWN': 'No result can be consumed for this request.'}.get(
                    action, 'Resolve the missing proof before starting another run.')
    return dict(record, reason=reason, next=step)
