import { expect, freshDatabase, signIn, test } from './support/test.ts';
import { noHorizontalScroll, pesos } from './support/ui.ts';

freshDatabase();

// Un celular de 375 px, como el que usa el mesero.
test.use({ viewport: { width: 375, height: 812 } });

test('el mesero toma un pedido: abre la mesa, agrega, envía, sirve y pide la cuenta', async ({ page }) => {
  await signIn(page, 'mesero');
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Salón' }).click();

  // Abrir la mesa 1.
  await page.getByRole('button', { name: /^Mesa 1\s*Disponible/ }).click();
  await page.getByRole('dialog', { name: 'Abrir pedido en mesa 1' }).getByRole('button', { name: 'Abrir pedido' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mesa 1' })).toBeVisible();

  // Dos productos sin opciones: se agregan al tocarlos.
  await page.getByRole('button', { name: /^Papas con Carne Mechada/ }).click();
  await expect(page.getByRole('region', { name: 'Pendientes de enviar' }).getByText('1 por enviar')).toBeVisible();
  await page.getByRole('button', { name: /^Pescado del Día/ }).click();
  await expect(page.getByRole('region', { name: 'Pendientes de enviar' }).getByText('2 por enviar')).toBeVisible();

  // Uno con opciones: obligatorias primero, una extra después.
  await page.getByRole('button', { name: /^Hamburguesa Doble Queso/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Hamburguesa Doble Queso' });
  const add = sheet.getByRole('button', { name: /^Agregar/ });
  await expect(add).toBeDisabled();
  await sheet.getByRole('radio', { name: 'A punto' }).check();
  await sheet.getByRole('checkbox', { name: /Huevo frito/ }).check();
  await expect(add).toBeEnabled();
  await expect(add).toContainText(pesos(9900));
  await add.click();
  await expect(sheet).toBeHidden();

  // Al cerrar la hoja, el foco no queda en el panel de la carta.
  await expect(page.getByRole('tabpanel')).not.toBeFocused();
  await expect(page.getByRole('tabpanel')).not.toHaveAttribute('tabindex');

  // La X del buscador aparece solo con texto, y lo borra.
  const search = page.getByRole('searchbox', { name: 'Buscar en la carta' });
  const clear = page.getByRole('button', { name: 'Borrar búsqueda' });
  await expect(clear).toHaveCount(0);
  await search.fill('pesc');
  await clear.click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(clear).toHaveCount(0);

  const tray = page.getByRole('region', { name: 'Pendientes de enviar' });
  await expect(tray.getByText('3 por enviar')).toBeVisible();
  await expect(tray).toContainText(pesos(26400));

  // Con productos sin enviar no se puede pedir la cuenta.
  await page.getByRole('tab', { name: /^Pedido \(3\)/ }).click();
  await expect(page.getByRole('button', { name: 'Solicitar cuenta' })).toBeDisabled();
  await expect(page.getByText('Envía los productos pendientes antes de pedir la cuenta.')).toBeVisible();

  // Enviar a cocina y barra.
  await tray.getByRole('button', { name: 'Enviar a cocina/barra' }).click();
  await expect(page.getByRole('region', { name: 'Enviados' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Pendientes de enviar' })).toHaveCount(0);

  // Marcar un producto como servido.
  await page.getByRole('button', { name: 'Marcar servido: Pescado del Día' }).click();
  const served = page.getByRole('region', { name: 'Servidos' });
  await expect(served).toContainText('Pescado del Día');
  await expect(page.getByRole('region', { name: 'Enviados' })).not.toContainText('Pescado del Día');

  // Pedir la cuenta.
  await page.getByRole('button', { name: 'Solicitar cuenta' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cuenta solicitada. Caja ya puede cobrar.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cuenta solicitada' })).toBeDisabled();
  await expect(page.getByRole('heading', { level: 1, name: 'Mesa 1' }).locator('..')).toContainText(pesos(26400));
  expect(await noHorizontalScroll(page)).toBe(true);

  // Mis mesas la muestra con la cuenta pedida.
  await page.getByRole('link', { name: 'Volver al salón' }).click();
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Mis mesas' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mis mesas' })).toBeVisible();
  await expect(page.getByText('Cuenta solicitada').first()).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('un pedido de otra persona se ve en consulta, sin poder modificarlo', async ({ page }) => {
  // La mesa T1 la abrió el admin en el seed.
  await signIn(page, 'mesero');
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Salón' }).click();
  await page.getByRole('link', { name: /^Mesa T1/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'puedes consultarlo, pero no modificarlo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solicitar cuenta' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Marcar servido/ })).toHaveCount(0);
});
