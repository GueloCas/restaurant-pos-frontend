import { expect, freshDatabase, signIn, test } from './support/test.ts';
import { accounts, type Account } from './support/env.ts';

freshDatabase();

const spaces = {
  admin: { path: '/admin', title: 'Resumen' },
  salon: { path: '/salon', title: 'Mis mesas' },
  // Sin turno abierto, Caja pide abrirlo antes de mostrar la cola.
  caja: { path: '/caja', title: 'Abre el turno para cobrar' },
} as const;

/** Cada rol y los espacios que puede abrir (D1: el cajero también entra a Salón). */
const roles: { account: Account; home: keyof typeof spaces; allowed: (keyof typeof spaces)[] }[] = [
  { account: 'admin', home: 'admin', allowed: ['admin', 'salon', 'caja'] },
  { account: 'cajero', home: 'caja', allowed: ['caja', 'salon'] },
  { account: 'mesero', home: 'salon', allowed: ['salon'] },
];

for (const { account, home, allowed } of roles) {
  test.describe(`accesos de ${account}`, () => {
    test.beforeEach(async ({ page }) => { await signIn(page, account); });

    test(`cae en su espacio, ${home}`, async ({ page }) => {
      await expect(page).toHaveURL(new RegExp(`${spaces[home].path}$`));
      await expect(page.getByRole('heading', { level: 1, name: spaces[home].title })).toBeVisible();
    });

    for (const [space, { path, title }] of Object.entries(spaces)) {
      const permitted = allowed.includes(space as keyof typeof spaces);
      test(`${permitted ? 'abre' : 'no abre'} ${path}`, async ({ page }) => {
        await page.goto(path);
        if (permitted) {
          await expect(page).toHaveURL(new RegExp(`${path}$`));
          await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        } else {
          // Vuelve a su espacio, sin una pantalla de "sin acceso".
          await expect(page).toHaveURL(new RegExp(`${spaces[home].path}$`));
          await expect(page.getByRole('heading', { level: 1, name: spaces[home].title })).toBeVisible();
        }
      });
    }

    test('el selector de espacios aparece solo si hay más de uno', async ({ page }) => {
      const switcher = page.getByRole('button', { name: /^Cambiar de espacio/ });
      if (allowed.length > 1) await expect(switcher).toBeVisible();
      else await expect(switcher).toHaveCount(0);
    });
  });
}

test('el admin cambia de espacio y, al volver a entrar, cae en el último', async ({ page }) => {
  await signIn(page, 'admin');
  await page.getByRole('button', { name: /^Cambiar de espacio/ }).click();
  await page.getByRole('navigation', { name: 'Espacios de trabajo' }).getByRole('link', { name: 'Caja' }).click();
  await expect(page).toHaveURL(/\/caja$/);
  await expect(page.getByText('Modo caja').filter({ visible: true }).first()).toBeVisible();

  await page.getByRole('button', { name: `Cuenta de ${accounts.admin.name}` }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/($|login)/);

  await signIn(page, 'admin');
  await expect(page).toHaveURL(/\/caja$/);
});

test('sin sesión, las rutas privadas llevan al ingreso', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeVisible();
});

test('un correo o contraseña incorrectos muestran el aviso y no entran', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(accounts.mesero.email);
  await page.getByLabel('Contraseña', { exact: true }).fill('no-es-la-contraseña');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('El correo o la contraseña no son correctos.')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});
