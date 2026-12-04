import { expect, test, type Page } from '@playwright/test';

async function entrar(pagina: Page, nombre: string, boton: 'Crear sala' | 'Unirse') {
  await pagina.getByLabel('Tu nombre').fill(nombre);
  await pagina.getByRole('button', { name: boton }).click();
}

async function sinDesbordeHorizontal(pagina: Page) {
  const sobrante = await pagina.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobrante).toBeLessThanOrEqual(0);
}

test('dos navegadores arman la sala, chatean y pasan a la mesa', async ({ browser }) => {
  const ana = await (await browser.newContext()).newPage();
  await ana.goto('/');
  await expect(ana.getByRole('heading', { level: 1, name: 'Cacarioca' })).toBeVisible();
  await entrar(ana, 'Ana', 'Crear sala');
  await expect(ana.getByRole('heading', { level: 1, name: /^Sala / })).toBeVisible();
  const texto = await ana.locator('.enlace').textContent();
  const codigo = /sala=([A-Z0-9]{5})/.exec(texto ?? '')?.[1] ?? '';

  const beto = await (
    await browser.newContext({ viewport: { width: 360, height: 740 } })
  ).newPage();
  await beto.goto(`/?sala=${codigo}`);
  await entrar(beto, 'Beto', 'Unirse');
  await expect(ana.getByRole('heading', { name: 'Jugadores (2/6)' })).toBeVisible();
  await sinDesbordeHorizontal(beto);

  await beto.getByLabel('Escribe un mensaje').fill('hola');
  await beto.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(ana.getByRole('log', { name: 'Mensajes del chat' })).toContainText('hola');

  await ana.getByRole('button', { name: 'Iniciar' }).click();
  for (const pagina of [ana, beto]) {
    await expect(pagina.getByRole('heading', { level: 1, name: 'Mesa' })).toBeVisible();
  }
  await expect(ana.getByRole('listitem').filter({ hasText: 'Turno' })).toContainText('Beto');
  await expect(beto.getByText('¡Tu turno!')).toBeVisible();
  await sinDesbordeHorizontal(beto);

  await beto.getByRole('button', { name: 'Más opciones' }).click();
  await beto.getByRole('button', { name: 'Salir de la partida' }).click();
  await beto.getByRole('button', { name: 'Confirmar salida' }).click();
  await expect(ana.getByText('Beto salió y la partida se canceló')).toBeVisible();
});
