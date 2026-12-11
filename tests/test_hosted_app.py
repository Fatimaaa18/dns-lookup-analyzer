"""Hosted-only regression checks; DNS network traffic is mocked."""
from contextlib import closing

import pytest
from backend.database import get_connection
from backend.dns_lookup import _build_result
from backend.history import save_lookup
from backend.routes import lookup_routes
from backend import resolver_comparison
from hosted_app import create_hosted_app, consume_budget, PUBLIC_RESOLVERS, COOKIE

BASE = 'https://atlas.test'


@pytest.fixture
def hosted(tmp_path, monkeypatch):
    calls = []

    def fake_lookup(domain, record_type='A', resolver_ip=None, timeout=5.0):
        calls.append((domain, record_type, resolver_ip, timeout))
        missing = domain == 'missing.invalid'
        return _build_result(status='error' if missing else 'success', domain=domain,
            record_type=record_type, resolver_used=resolver_ip, resolver_source='custom',
            nameservers=[resolver_ip], timeout=timeout, response_time_ms=12.5,
            ttl=None if missing else 60,
            records=[] if missing else [{'type':record_type,'value':'192.0.2.1','ttl':60}],
            error={'code':'NXDOMAIN','message':'Domain does not exist.'} if missing else None)

    monkeypatch.setattr(lookup_routes, 'perform_dns_lookup', fake_lookup)
    monkeypatch.setattr(resolver_comparison, 'perform_dns_lookup', fake_lookup)
    app = create_hosted_app({'TESTING':True, 'DATABASE_PATH':str(tmp_path/'history.db')})
    return app, calls


def post(client, **fields):
    return client.post('/api/lookup', json={'domain':'example.com', **fields}, base_url=BASE)


def test_lookup_and_history_isolated(hosted):
    app, calls = hosted
    a, b = app.test_client(), app.test_client()
    first = post(a)
    assert first.status_code == 200
    assert calls[-1] == ('example.com', 'A', '1.1.1.1', 5.0)
    assert COOKIE in first.headers['Set-Cookie']
    assert 'HttpOnly' in first.headers['Set-Cookie'] and 'Secure' in first.headers['Set-Cookie']
    assert first.headers['Cache-Control'] == 'no-store'
    entry_id = first.json['history_id']
    assert a.get('/api/history', base_url=BASE).json['items'][0]['id'] == entry_id
    assert b.get('/api/history', base_url=BASE).json['items'] == []
    assert b.get(f'/api/history/{entry_id}', base_url=BASE).status_code == 404
    assert a.get(f'/api/history/{entry_id}', base_url=BASE).json['item']['id'] == entry_id
    other = post(b, domain='other.com').json['history_id']
    assert other != entry_id
    assert [x['id'] for x in a.get('/api/history', base_url=BASE).json['items']] == [entry_id]


def test_dns_error_history(hosted):
    app, _ = hosted
    a = app.test_client()
    result = post(a, domain='missing.invalid')
    assert result.status_code == 404 and result.json['error']['code'] == 'NXDOMAIN'
    assert a.get(f"/api/history/{result.json['history_id']}", base_url=BASE).status_code == 200


@pytest.mark.parametrize('fields', [{'resolver':'127.0.0.1'}, {'resolver':'10.0.0.1'},
    {'timeout':6}, {'timeout':True}, {'domain':'service.railway.internal'}, {'record_type':'ANY'}, {'extra':'x'}])
def test_reject_invalid_lookup_before_dns(hosted, fields):
    app, calls = hosted
    assert post(app.test_client(), **fields).status_code == 400
    assert calls == []


def test_compare_only_public_resolvers(hosted):
    app, calls = hosted
    a = app.test_client()
    response = a.post('/api/compare', json={'domain':'example.com','record_type':'A'}, base_url=BASE)
    assert response.status_code == 200
    assert {call[2] for call in calls} == set(PUBLIC_RESOLVERS)
    count = len(calls)
    for targets in [['127.0.0.1'], ['1.1.1.1']*4, ['1.1.1.1','1.1.1.1']]:
        assert a.post('/api/compare', json={'domain':'example.com','resolvers':targets}, base_url=BASE).status_code == 400
    assert len(calls) == count


def test_persistent_budget_and_health(hosted):
    app, calls = hosted
    app.config['HOSTED_MINUTE_BUDGET'] = 2
    a = app.test_client()
    assert post(a).status_code == 200
    assert post(a).status_code == 200
    assert post(a).status_code == 429
    assert len(calls) == 2
    restarted = create_hosted_app({'TESTING':True, 'DATABASE_PATH':app.config['DATABASE_PATH'], 'HOSTED_MINUTE_BUDGET':2})
    assert post(restarted.test_client()).status_code == 429
    assert restarted.test_client().get('/api/health', base_url=BASE).status_code == 200


def test_budget_day_rollover(hosted):
    app, _ = hosted
    path = app.config['DATABASE_PATH']
    assert consume_budget(path, 3, 10, 4, now=120)
    assert not consume_budget(path, 2, 10, 4, now=180)
    assert consume_budget(path, 3, 10, 4, now=86400)


def test_old_rows_and_nonruntime_files_hidden(hosted):
    app, _ = hosted
    entry_id = save_lookup(app.config['DATABASE_PATH'], {'domain':'old.example','record_type':'A',
        'status':'success','records':[],'analysis':{},'response_time_ms':0})
    a = app.test_client()
    assert a.get('/api/history', base_url=BASE).json['items'] == []
    assert a.get(f'/api/history/{entry_id}', base_url=BASE).status_code == 404
    assert a.get('/README.md', base_url=BASE).status_code == 404
    assert a.get('/tests/all-lookup.test.mjs', base_url=BASE).status_code == 404


def test_body_limit(hosted):
    app, calls = hosted
    response = post(app.test_client(), domain='a'*5000)
    assert response.status_code == 413
    assert not calls
