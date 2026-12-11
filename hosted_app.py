"""Railway-only public demo wrapper; local backend.app is unchanged."""
from contextlib import closing
import hashlib
import re
import secrets
import sqlite3
import time

from flask import g, jsonify, request
from backend.app import create_app
from backend.database import get_connection
from backend.dns_lookup import _validate_domain, _validate_record_type, _validate_timeout
from backend.resolver_comparison import DEFAULT_RESOLVERS

COOKIE = '__Host-atlas-history'
PUBLIC_RESOLVERS = tuple(item['ip'] for item in DEFAULT_RESOLVERS)
RUNTIME = frozenset('index.html style.css cinematic.css learn.css script.js config.js api.js all-lookup.js fixtures.js record-utils.js sphere.js motion.js lookup-motion.js learn.js constellation-model.js constellation.js constellation.css ttl-model.js ttl-lab.js ttl-lab.css command-model.js command-palette.js command-palette.css'.split())


def initialize_hosted_db(path):
    with closing(get_connection(path)) as conn, conn:
        conn.execute('''CREATE TABLE IF NOT EXISTS hosted_history_owners (
            history_id INTEGER PRIMARY KEY REFERENCES lookup_history(id),
            owner_hash TEXT NOT NULL)''')
        conn.execute('''CREATE INDEX IF NOT EXISTS idx_hosted_history_owner
            ON hosted_history_owners(owner_hash, history_id DESC)''')
        conn.execute('''CREATE TABLE IF NOT EXISTS hosted_request_budget (
            span_seconds INTEGER NOT NULL, slot INTEGER NOT NULL,
            used INTEGER NOT NULL, PRIMARY KEY(span_seconds, slot))''')


def consume_budget(path, cost, minute_limit, day_limit, now=None):
    # SQLite transaction makes the global quota atomic and persistent across restarts.
    now = int(time.time() if now is None else now)
    windows = [(60, now // 60, minute_limit), (86400, now // 86400, day_limit)]
    with closing(get_connection(path)) as conn, conn:
        conn.execute('BEGIN IMMEDIATE')
        for span, slot, limit in windows:
            row = conn.execute('SELECT used FROM hosted_request_budget WHERE span_seconds=? AND slot=?', (span, slot)).fetchone()
            if (row[0] if row else 0) + cost > limit:
                return False
        for span, slot, _ in windows:
            conn.execute('DELETE FROM hosted_request_budget WHERE span_seconds=? AND slot<?', (span, slot))
            conn.execute('''INSERT INTO hosted_request_budget(span_seconds,slot,used)
                VALUES(?,?,?) ON CONFLICT(span_seconds,slot)
                DO UPDATE SET used=used+excluded.used''', (span, slot, cost))
    return True


def owner_hash(token):
    if not isinstance(token, str) or not re.fullmatch(r'[0-9a-f]{64}', token):
        return None
    return hashlib.sha256(token.encode('ascii')).hexdigest()


def owned_history(path, owner, limit=50, domain=None):
    if owner is None:
        return []
    sql = '''SELECT h.id,h.domain,h.record_type,h.resolver,h.response_time_ms,h.created_at
        FROM lookup_history h JOIN hosted_history_owners o ON o.history_id=h.id
        WHERE o.owner_hash=?'''
    args = [owner]
    if domain is not None:
        sql += ' AND h.domain=?'
        args.append(domain)
    sql += ' ORDER BY h.created_at DESC,h.id DESC LIMIT ?'
    args.append(limit)
    with closing(get_connection(path)) as conn:
        return [dict(row) for row in conn.execute(sql, args).fetchall()]


def is_owned(path, owner, entry_id):
    if owner is None:
        return False
    with closing(get_connection(path)) as conn:
        return conn.execute('SELECT 1 FROM hosted_history_owners WHERE history_id=? AND owner_hash=?', (entry_id, owner)).fetchone() is not None


def validate_public_payload(payload, comparison=False):
    if not isinstance(payload, dict):
        raise ValueError('Request body must be a valid JSON object.')
    keys = {'domain', 'record_type', 'timeout', 'resolvers' if comparison else 'resolver'}
    if set(payload) - keys:
        raise ValueError('Unsupported request fields.')
    domain = _validate_domain(payload.get('domain'))
    blocked = ('localhost', 'local', 'internal', 'lan', 'home.arpa')
    if any(domain == suffix or domain.endswith('.' + suffix) for suffix in blocked):
        raise ValueError('Private/internal DNS names are not supported by the hosted demo.')
    record_type = _validate_record_type(payload.get('record_type') if payload.get('record_type') is not None else 'A')
    timeout = _validate_timeout(payload.get('timeout') if payload.get('timeout') is not None else 5.0)
    if timeout > 5.0:
        raise ValueError('Hosted DNS timeout must not exceed 5 seconds.')
    payload.update(domain=domain, record_type=record_type, timeout=timeout)
    if comparison:
        targets = payload.get('resolvers')
        if targets is None:
            targets = list(PUBLIC_RESOLVERS)
        if not isinstance(targets, list) or not 1 <= len(targets) <= len(PUBLIC_RESOLVERS):
            raise ValueError('Choose one to three supported public DNS resolvers.')
        if any(not isinstance(ip, str) or ip not in PUBLIC_RESOLVERS for ip in targets) or len(set(targets)) != len(targets):
            raise ValueError('Only distinct Cloudflare, Google and Quad9 resolvers are allowed.')
        payload['resolvers'] = targets
        return len(targets)
    target = payload.get('resolver')
    if target is None or target == '':
        target = PUBLIC_RESOLVERS[0]
    if not isinstance(target, str) or target not in PUBLIC_RESOLVERS:
        raise ValueError('Only Cloudflare, Google and Quad9 resolvers are allowed.')
    payload['resolver'] = target
    return 1


def create_hosted_app(test_config=None):
    app = create_app(test_config)
    app.config.setdefault('HOSTED_MINUTE_BUDGET', 60)
    app.config.setdefault('HOSTED_DAY_BUDGET', 1200)
    app.config['MAX_CONTENT_LENGTH'] = 4096
    app.config['DEBUG'] = False
    path = app.config['DATABASE_PATH']
    initialize_hosted_db(path)

    def error(message, code):
        return jsonify(status='error', message=message), code

    @app.errorhandler(413)
    def too_large(_exc):
        return error('Request body exceeds 4096 bytes.', 413)

    @app.before_request
    def protect_hosted_demo():
        endpoint = request.endpoint
        if endpoint == 'static':
            filename = (request.view_args or {}).get('filename', '')
            if filename not in RUNTIME and not filename.startswith('assets/'):
                return error('Not found.', 404)
            return None
        if endpoint in ('index', 'health_check'):
            return None
        # Deny new/unrecognized routes by default in the hosted environment.
        if endpoint not in ('lookup.lookup_domain', 'analysis.compare_dns_resolvers',
                            'history.list_history', 'history.get_history_entry'):
            return error('Not found.', 404)
        lookup = endpoint == 'lookup.lookup_domain'
        comparison = endpoint == 'analysis.compare_dns_resolvers'
        cost = 1
        if lookup or comparison:
            if request.method != 'POST':
                return error('Method not allowed.', 405)
            try:
                # Flask caches get_json(); the original route sees the validated payload.
                cost = validate_public_payload(request.get_json(silent=True), comparison)
            except (ValueError, OverflowError) as exc:
                return error(str(exc), 400)
        elif request.method not in ('GET', 'HEAD'):
            return error('Method not allowed.', 405)
        try:
            if not consume_budget(path, cost, app.config['HOSTED_MINUTE_BUDGET'], app.config['HOSTED_DAY_BUDGET']):
                return error('Hosted demo request limit reached. Please try again later.', 429)
            owner = owner_hash(request.cookies.get(COOKIE))
            if lookup:
                if owner is None:
                    g.new_history_token = secrets.token_hex(32)
                    owner = owner_hash(g.new_history_token)
                g.lookup_owner = owner
            elif endpoint == 'history.list_history':
                try:
                    limit = int(request.args.get('limit', '50'))
                    if not 1 <= limit <= 50:
                        raise ValueError
                except ValueError:
                    return error('History limit must be between 1 and 50.', 400)
                domain = request.args.get('domain')
                if domain is not None:
                    domain = domain.strip()
                    if not domain:
                        return error('Domain filter cannot be empty.', 400)
                items = owned_history(path, owner, limit, domain)
                return jsonify(status='success', count=len(items), items=items)
            elif endpoint == 'history.get_history_entry':
                entry_id = request.view_args['entry_id']
                if not 0 < entry_id <= 2**63 - 1 or not is_owned(path, owner, entry_id):
                    return error('History entry not found.', 404)
        except (sqlite3.Error, OSError):
            app.logger.exception('Hosted protection storage unavailable.')
            return error('Hosted demo storage unavailable.', 503)
        return None

    @app.after_request
    def protect_history_response(response):
        owner = getattr(g, 'lookup_owner', None)
        if owner and request.endpoint == 'lookup.lookup_domain' and response.is_json:
            result = response.get_json(silent=True)
            history_id = result.get('history_id') if isinstance(result, dict) else None
            if type(history_id) is int and history_id > 0:
                try:
                    with closing(get_connection(path)) as conn, conn:
                        conn.execute('INSERT INTO hosted_history_owners(history_id,owner_hash) VALUES(?,?)', (history_id, owner))
                    if getattr(g, 'new_history_token', None):
                        response.set_cookie(COOKIE, g.new_history_token, max_age=30*86400,
                                            secure=True, httponly=True, samesite='Lax', path='/')
                except (sqlite3.Error, OSError):
                    app.logger.exception('Could not associate saved lookup with its browser.')
                    response = jsonify(status='error', message='Hosted history storage unavailable.')
                    response.status_code = 503
        if request.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
            response.headers['Vary'] = 'Cookie'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'no-referrer'
        return response

    return app
