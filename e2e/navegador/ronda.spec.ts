import type { ClientToServerEvents, ServerToClientEvents, VistaPublica } from '@cacarioca/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';

type Cliente = Socket<ServerToClientEvents, ClientToServerEvents>;
type Modo = 'mouse' | 'teclado';

/** Turnos de Ana como máximo hasta juntar dos tríos. */
const TURNOS_MAXIMOS = 80;

/**
 * Rival por red que en su turno roba del mazo y bota la última carta normal de su mano; entre rondas
 * no hace nada. Guarda todas las vistas que recibe.
 */
async function rivalPasivo(url: string, codigo: string, nombre: string) {
  const cliente: Cliente = io(url, { transports: ['websocket'], forceNew: true });
  const vistas: VistaPublica[] = [];
  cliente.on('partida:vista', (vista) => {
    vistas.push(vista);
    if (vista.fase.tipo !== 'jugando' || vista.turnoDe !== vista.jugadorId) return;
    const accion =
      vista.paso === 'robar'
        ? ({ tipo: 'robar_mazo' } as const)
        : ({
            tipo: 'botar',
            cartaId: [...vista.mano].reverse().find((c) => c.tipo === 'normal')?.id ?? '',
          } as const);
    void cliente.emitWithAck('partida:accion', { version: vista.version, accion });
  });
  const respuesta = await cliente.emitWithAck('sala:unirse', { codigo, nombre });
  if (!respuesta.ok) throw new Error(respuesta.error);
  return { vistas, cerrar: () => cliente.disconnect() };
}

async function activar(pagina: Page, elemento: Locator, modo: Modo, tecla = 'Enter') {
  if (modo === 'mouse') return elemento.click();
  await elemento.focus();
  await pagina.keyboard.press(tecla);
}

/** Cartas de la mano por número, según su nombre accesible («7 de picas», «As de corazones»). */
async function manoPorNumero(pagina: Page): Promise<Map<string, string[]>> {
  const cartas = await pagina
    .locator('.mano button.carta-frente')
    .evaluateAll((botones) =>
      botones.map((b) => [b.getAttribute('aria-label') ?? '', b.getAttribute('data-carta') ?? '']),
    );
  const porNumero = new Map<string, string[]>();
  for (const [nombre, id] of cartas) {
    const numero = nombre?.split(' de ')[0] ?? '';
    porNumero.set(numero, [...(porNumero.get(numero) ?? []), id ?? '']);
  }
  return porNumero;
}

for (const modo of ['mouse', 'teclado'] as const) {
  test(`con ${modo}, Ana roba, arma dos tríos, se baja, bota y luego acomoda, y el rival lo ve`, async ({
    browser,
    baseURL,
  }) => {
    const ana = await (
      await browser.newContext({ viewport: { width: 360, height: 740 } })
    ).newPage();
    await ana.goto('/');
    await ana.getByLabel('Tu nombre').fill('Ana');
    await ana.getByRole('button', { name: 'Crear sala' }).click();
    const texto = await ana.locator('.enlace').textContent();
    const codigo = /sala=([A-Z0-9]{5})/.exec(texto ?? '')?.[1] ?? '';
    const beto = await rivalPasivo(baseURL ?? '', codigo, 'Beto');

    try {
      await expect(ana.getByRole('heading', { name: 'Jugadores (2/6)' })).toBeVisible();
      await activar(ana, ana.getByRole('button', { name: 'Iniciar' }), modo);
      await expect(ana.getByRole('heading', { name: 'Juegos en la mesa' })).toBeVisible();
      await expect(ana.getByText('Contrato: 2 tríos')).toBeVisible();

      const mazo = ana.getByRole('button', { name: /^Robar del mazo/ });
      const botar = ana.locator('.acciones-mano').getByRole('button', { name: /^Botar / });
      /** Números de los tríos que bajó Ana. */
      const rangos = new Set<string>();
      let bajada = false;
      for (let turno = 0; turno < TURNOS_MAXIMOS && !bajada; turno++) {
        await expect(mazo).toBeEnabled({ timeout: 10_000 });
        await activar(ana, mazo, modo);
        await expect(ana.locator('[data-pista]')).not.toHaveText('Roba del mazo o del pozo');

        const trios = [...(await manoPorNumero(ana)).entries()].filter(
          ([, ids]) => ids.length >= 3,
        );
        const puedeBajarse = turno > 0 && trios.length >= 2;
        if (puedeBajarse) {
          for (const [k, [numero, ids]] of trios.slice(0, 2).entries()) {
            rangos.add(numero);
            for (const id of ids.slice(0, 3)) {
              await activar(ana, ana.locator(`.mano [data-carta="${id}"]`), modo, ' ');
            }
            await activar(ana, ana.getByRole('button', { name: `Poner en Trío ${k + 1}` }), modo);
            await expect(ana.getByRole('group', { name: `Trío ${k + 1}, listo` })).toBeVisible();
          }
          const bajarme = ana.getByRole('button', { name: 'Bajarme' });
          await expect(bajarme).toBeEnabled();
          await activar(ana, bajarme, modo);
          await expect(ana.getByRole('img', { name: /^Trío de .* tuyo$/ })).toHaveCount(2);
          bajada = true;
        }

        // Bota una carta del número del que menos copias tiene, para juntar tríos.
        const sueltas = [...(await manoPorNumero(ana)).values()].sort(
          (a, b) => a.length - b.length,
        );
        const botada = sueltas[0]?.[0] ?? '';
        const carta = ana.locator(`.mano [data-carta="${botada}"]`);
        await activar(ana, carta, modo, ' ');
        await activar(ana, botar, modo);
        if (bajada) {
          await expect
            .poll(() =>
              beto.vistas.some(
                (v) =>
                  v.pozo?.id === botada &&
                  v.juegos.filter((j) => j.tipo === 'trio' && j.jugadorId !== v.jugadorId)
                    .length === 2,
              ),
            )
            .toBe(true);
        }
      }
      expect(bajada).toBe(true);

      // Ya bajada, en un turno siguiente acomoda en uno de sus tríos una carta de ese número.
      let acomodada = false;
      for (let turno = 0; turno < TURNOS_MAXIMOS && !acomodada; turno++) {
        await expect(mazo).toBeEnabled({ timeout: 10_000 });
        await activar(ana, mazo, modo);
        await expect(ana.locator('[data-pista]')).toHaveText(
          'Acomoda cartas en los juegos de la mesa o bota una carta',
        );
        const porNumero = await manoPorNumero(ana);
        const cabe = [...rangos].flatMap((numero) => porNumero.get(numero) ?? [])[0];
        if (cabe) {
          await activar(ana, ana.locator(`.mano [data-carta="${cabe}"]`), modo, ' ');
          await activar(
            ana,
            ana.getByRole('button', { name: /^Acomodar en Trío de .* tuyo$/ }),
            modo,
          );
          await expect
            .poll(() =>
              beto.vistas
                .at(-1)
                ?.juegos.some((j) => j.cartas.length === 4 && j.cartas.some((c) => c.id === cabe)),
            )
            .toBe(true);
          acomodada = true;
        }
        const sueltas = [...(await manoPorNumero(ana)).entries()]
          .filter(([numero]) => !rangos.has(numero))
          .map(([, ids]) => ids)
          .sort((a, b) => a.length - b.length);
        const otra = sueltas[0]?.[0];
        if (!otra) break;
        await activar(ana, ana.locator(`.mano [data-carta="${otra}"]`), modo, ' ');
        await activar(ana, botar, modo);
      }
      expect(acomodada).toBe(true);

      const anchoSobrante = await ana.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(anchoSobrante).toBeLessThanOrEqual(0);
      const altoSobrante = await ana.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      );
      expect(altoSobrante).toBeLessThanOrEqual(0);
    } finally {
      beto.cerrar();
    }
  });
}
