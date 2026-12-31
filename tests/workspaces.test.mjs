import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const dataUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const permissionsUrl = dataUrl(compile('../src/lib/permissions.ts'));
const { canUseWorkspace, defaultWorkspace, legacyPath, modeLabel, navFor, resolveHome, workspacePath, workspacesFor, workspaceStorageKey } =
  await import(dataUrl(compile('../src/lib/workspaces.ts').replace(/'\.\/permissions'/, `'${permissionsUrl}'`)));

const roles = ['ADMIN', 'CASHIER', 'WAITER'];
const spaces = ['admin', 'salon', 'caja'];
const allowed = {
  ADMIN: { admin: true, salon: true, caja: true },
  CASHIER: { admin: false, salon: true, caja: true },
  WAITER: { admin: false, salon: true, caja: false },
};
const defaults = { ADMIN: 'admin', CASHIER: 'caja', WAITER: 'salon' };

test('every role and workspace combination', () => {
  for (const role of roles) {
    for (const space of spaces) {
      const can = allowed[role][space];
      assert.equal(canUseWorkspace(role, space), can, `${role} ${space}`);
      assert.equal(workspacesFor(role).includes(space), can, `${role} ${space}`);
      assert.equal(resolveHome(role, space), can ? `/${space}` : `/${defaults[role]}`, `${role} ${space}`);
      assert.equal(navFor(space, role).length > 0, can, `${role} ${space}`);
    }
    assert.equal(defaultWorkspace(role), defaults[role]);
    assert.equal(workspacesFor(role)[0], defaults[role]);
  }
});

test('missing or unknown stored workspace falls back to the default', () => {
  for (const role of roles) {
    for (const stored of [null, undefined, '', 'cocina', 'ADMIN', '/admin']) {
      assert.equal(resolveHome(role, stored), workspacePath(defaults[role]), `${role} ${stored}`);
    }
  }
});

test('workspace list is a copy', () => {
  workspacesFor('WAITER').push('admin');
  assert.deepEqual(workspacesFor('WAITER'), ['salon']);
});

test('storage key is per user', () => {
  assert.equal(workspaceStorageKey('abc'), 'pos:workspace:abc');
});

test('only the administrator gets a mode label, outside administration', () => {
  for (const role of roles) {
    for (const space of spaces) {
      const expected = role === 'ADMIN' && space === 'salon' ? 'Modo mesero' : role === 'ADMIN' && space === 'caja' ? 'Modo caja' : null;
      assert.equal(modeLabel(role, space), expected, `${role} ${space}`);
    }
  }
});

test('navigation per workspace stays inside the workspace', () => {
  const paths = (space, role) => navFor(space, role).map(item => item.path);
  assert.deepEqual(paths('admin', 'ADMIN'), ['/admin', '/admin/salon', '/admin/carta', '/admin/equipo', '/admin/ventas', '/admin/configuracion']);
  for (const role of roles) assert.deepEqual(paths('salon', role), ['/salon', '/salon/mesas', '/salon/carta']);
  for (const role of ['ADMIN', 'CASHIER']) assert.deepEqual(paths('caja', role), ['/caja', '/caja/comandas', '/caja/turno', '/caja/ventas', '/caja/disponibilidad']);
});

test('old routes redirect according to role', () => {
  const cases = [
    ['/dashboard', '/inicio', '/inicio', '/inicio'],
    ['/mesas', '/salon/mesas', '/salon/mesas', '/salon/mesas'],
    ['/mesas/50000000-0000-4000-8000-000000000001', ...Array(3).fill('/salon/mesas/50000000-0000-4000-8000-000000000001')],
    ['/ventas', '/admin/ventas', '/caja/ventas', '/caja/ventas'],
    ['/catalogo', '/admin/carta', '/salon/carta', '/salon/carta'],
    ['/catalogo/opciones', '/admin/carta?tab=opciones', '/caja/disponibilidad?tab=opciones', '/salon/carta?tab=opciones'],
    ['/empleados', '/admin/equipo', '/admin/equipo', '/admin/equipo'],
  ];
  for (const [from, ...targets] of cases) {
    roles.forEach((role, index) => {
      assert.equal(legacyPath(from, role), targets[index], `${role} ${from}`);
      assert.equal(legacyPath(`${from}/`, role), targets[index], `${role} ${from}/`);
    });
  }
  for (const path of ['/', '/caja', '/salon/mesas', '/otra']) assert.equal(legacyPath(path, 'ADMIN'), null, path);
});
