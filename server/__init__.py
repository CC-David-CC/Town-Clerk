"""Town Clerk commands for the signed WebOS Files gateway."""

from uuid import UUID

import psycopg
from aiohttp import web
from psycopg.types.json import Jsonb

from webos_storage.policy import Denied, exact, integer


def identifier(value):
    try:
        if isinstance(value, str) and str(UUID(value)) == value:
            return value
    except ValueError:
        pass
    raise Denied('A case or town identifier is invalid')


def dispatch(store, principal, request):
    if principal.kind != 'registered' or request.get('resource') != 'town-clerk':
        raise Denied('Sign in to use Town Clerk')
    operation = request.get('operation')
    fields = {'dashboard': (), 'open': ('case',), 'open-office': ('town',),
              'change': ('town', 'case', 'reference', 'expected', 'command')}
    if not isinstance(operation, str) or operation not in fields:
        raise Denied('Unknown Town Clerk operation')
    exact(request, ('resource', 'operation', *fields[operation]))
    if operation == 'dashboard':
        with store.tree(principal) as db:
            return db.execute('SELECT webos_clerk.dashboard()').fetchone()[0]
    if operation == 'open':
        with store.tree(principal) as db:
            return db.execute('SELECT webos_clerk.case_detail(%s)', (identifier(request['case']),)).fetchone()[0]
    town = identifier(request['town'])
    if operation == 'open-office':
        with store.mutation(principal) as db:
            db.execute('SELECT webos_clerk.open_office(%s)', (town,))
        return {'town': town}
    cmd = request['command']
    if not isinstance(cmd, dict) or not isinstance(cmd.get('action'), str):
        raise Denied('Choose a case action')
    if any(type(value) not in (str, bool, type(None)) for key, value in cmd.items() if key != 'terms'):
        raise Denied('Invalid case fields')
    if 'terms' in cmd and (not isinstance(cmd['terms'], dict) or
                           any(not isinstance(v, str) for v in cmd['terms'].values())):
        raise Denied('Invalid permit term')
    args = (town, identifier(request['case']), identifier(request['reference']),
            integer(request['expected'], 0, 2**31-1), Jsonb(cmd))
    with store.mutation(principal) as db:
        try:
            revision, = db.execute('SELECT webos_clerk.change(%s,%s,%s,%s,%s)', args).fetchone()
        except psycopg.Error as error:
            # Only these app-defined codes carry a message written for the person filing.
            if error.sqlstate == 'TC409':
                raise web.HTTPConflict(text=error.diag.message_primary) from error
            if error.sqlstate == 'TC422':
                raise web.HTTPUnprocessableEntity(text=error.diag.message_primary) from error
            raise
    return {'case': request['case'], 'revision': revision}
