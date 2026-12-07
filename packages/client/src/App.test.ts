import { OPCIONES_SALA_POR_DEFECTO, type VistaSala } from '@cacarioca/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.svelte';
import { EstadoSala } from './sala.svelte.js';
import { crearSocketFalso } from './socketFalso.js';
import { vistaDePrueba } from './vistaPrueba.js';

const vista: VistaSala = {
  codigo: 'ABCDE',
  anfitrionId: 'j1',
  enPartida: false,
  opciones: OPCIONES_SALA_POR_DEFECTO,
  revancha: null,
  jugadores: [{ id: 'j1', nombre: 'Ana', conectado: true }],
};

const entrada = (jugadorId: string) => ({ ok: true, codigo: 'ABCDE', token: 't', jugadorId });

function montar(invitacion = '') {
  if (invitacion) history.replaceState(null, '', `/?sala=${invitacion}`);
  const falso = crearSocketFalso();
  const estado = new EstadoSala(falso.socket, invitacion);
  render(App, { estado });
  return { falso, estado };
}

async function entrarComo(jugadorId: string, sala: VistaSala, invitacion = '') {
  const prueba = montar(invitacion);
  prueba.falso.responderCon(() => entrada(jugadorId));
  await fireEvent.input(screen.getByLabelText('Tu nombre'), { target: { value: 'Beto' } });
  await fireEvent.click(screen.getByRole('button', { name: invitacion ? 'Unirse' : 'Crear sala' }));
  prueba.falso.recibir('sala:estado', sala);
  flushSync();
  return prueba;
}

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Inicio', () => {
  it('muestra el nombre del juego como título', () => {
    montar();

    expect(screen.getByRole('heading', { level: 1, name: 'Cacarioca' })).toBeTruthy();
  });

  it('al crear sala muestra el código y el enlace de invitación', async () => {
    const { falso } = await entrarComo('j1', vista);

    expect(falso.emisiones).toEqual([{ evento: 'sala:crear', datos: { nombre: 'Beto' } }]);
    expect(screen.getByRole('heading', { level: 1, name: 'Sala ABCDE' })).toBeTruthy();
    expect(screen.getByText(`${location.origin}/?sala=ABCDE`)).toBeTruthy();
  });

  it('con invitación el código ya está puesto y solo pide el nombre', async () => {
    const { falso } = montar('ABCDE');

    expect(screen.getByRole('heading', { name: 'Te invitaron a la sala ABCDE' })).toBeTruthy();
    expect(screen.queryByLabelText('Código de sala')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crear sala' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('Tu nombre'));

    await fireEvent.input(screen.getByLabelText('Tu nombre'), { target: { value: 'Beto' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Unirse' }));

    expect(falso.emisiones).toEqual([
      { evento: 'sala:unirse', datos: { codigo: 'ABCDE', nombre: 'Beto' } },
    ]);
  });

  it('«Crear o entrar a otra sala» vuelve al inicio normal y quita la invitación', async () => {
    montar('ABCDE');

    await fireEvent.click(screen.getByRole('button', { name: 'Crear o entrar a otra sala' }));

    expect(screen.getByRole('button', { name: 'Crear sala' })).toBeTruthy();
    expect(screen.getByLabelText('Código de sala')).toBeTruthy();
    expect(location.search).toBe('');
  });

  it('tras entrar por invitación y salir, no vuelve a mostrar la invitación y recuerda el nombre', async () => {
    await entrarComo('j2', vista, 'ABCDE');

    await fireEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(screen.queryByRole('heading', { name: /Te invitaron/ })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Tu nombre').value).toBe('Beto');
  });

  it('al pegar el enlace de invitación en el código deja solo el código', async () => {
    montar();

    await fireEvent.input(screen.getByLabelText('Código de sala'), {
      target: { value: 'http://localhost/?sala=abcde' },
    });

    expect(screen.getByLabelText<HTMLInputElement>('Código de sala').value).toBe('ABCDE');
  });

  it('si la sala está llena muestra «La sala está llena» y marca el código', async () => {
    const { falso } = montar();
    falso.responderCon(() => ({ ok: false, error: 'SALA_LLENA' }));

    await fireEvent.input(screen.getByLabelText('Tu nombre'), { target: { value: 'Beto' } });
    await fireEvent.input(screen.getByLabelText('Código de sala'), { target: { value: 'abcde' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Unirse' }));

    expect(screen.getByRole('alert').textContent).toBe('La sala está llena');
    expect(screen.getByLabelText('Código de sala').getAttribute('aria-invalid')).toBe('true');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText('Código de sala')),
    );
  });

  it('si el nombre está en uso marca el nombre y le devuelve el foco', async () => {
    const { falso } = montar('ABCDE');
    falso.responderCon(() => ({ ok: false, error: 'NOMBRE_EN_USO' }));

    await fireEvent.input(screen.getByLabelText('Tu nombre'), { target: { value: 'Ana' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Unirse' }));

    expect(screen.getByRole('alert').textContent).toBe('Ya hay alguien con ese nombre en la sala');
    expect(screen.getByLabelText('Tu nombre').getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Tu nombre')));
  });

  it('al editar un campo se borra el error', async () => {
    montar();

    await fireEvent.click(screen.getByRole('button', { name: 'Crear sala' }));
    expect(screen.getByRole('alert').textContent).toBe('Escribe tu nombre (hasta 16 caracteres)');
    await fireEvent.input(screen.getByLabelText('Tu nombre'), { target: { value: 'A' } });

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('un corte de más de 2 segundos muestra el aviso de reconexión hasta que vuelve', () => {
    vi.useFakeTimers();
    try {
      const { falso } = montar();
      const aviso = 'Sin conexión con el servidor. Reintentando…';

      falso.recibir('connect_error');
      vi.advanceTimersByTime(1_999);
      flushSync();
      expect(screen.queryByText(aviso)).toBeNull();
      vi.advanceTimersByTime(1);
      flushSync();
      expect(screen.getByText(aviso)).toBeTruthy();
      falso.recibir('connect');
      flushSync();

      expect(screen.queryByText(aviso)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un corte breve no muestra el aviso de reconexión', () => {
    vi.useFakeTimers();
    try {
      const { falso } = montar();

      falso.recibir('disconnect');
      vi.advanceTimersByTime(1_500);
      falso.recibir('connect');
      vi.advanceTimersByTime(5_000);
      flushSync();

      expect(screen.queryByText('Sin conexión con el servidor. Reintentando…')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('mientras vuelve a entrar con la sesión guardada, el inicio queda deshabilitado', async () => {
    sessionStorage.setItem(
      'cacarioca:sesion',
      JSON.stringify({ codigo: 'ABCDE', token: 't', nombre: 'Ana' }),
    );
    const { falso } = montar();
    let responder: (valor: unknown) => void = () => {};
    falso.responderCon(() => new Promise((resolve) => (responder = resolve)));

    falso.recibir('connect');
    flushSync();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Crear sala' }).disabled).toBe(
      true,
    );
    expect(screen.getByText('Conectando…').getAttribute('role')).toBe('status');
    responder(entrada('j1'));
    falso.recibir('sala:estado', vista);

    expect(await screen.findByRole('heading', { level: 1, name: 'Sala ABCDE' })).toBeTruthy();
  });

  it.each([
    ['sala:cerrada', 'La sala se cerró por inactividad'],
    ['sesion:reemplazada', 'Abriste esta sala en otra pestaña'],
  ] as const)('al recibir %s vuelve al inicio con el aviso', async (evento, texto) => {
    const { falso } = await entrarComo('j1', vista);

    falso.recibir(evento);
    flushSync();

    expect(screen.getByRole('alert').textContent).toBe(texto);
    expect(screen.getByRole('button', { name: 'Crear sala' })).toBeTruthy();
  });
});

describe('Sala de espera', () => {
  const tres: VistaSala = {
    ...vista,
    jugadores: [
      { id: 'j1', nombre: 'Ana', conectado: true },
      { id: 'j2', nombre: 'Beto', conectado: true },
      { id: 'j3', nombre: 'Caro', conectado: false },
    ],
  };

  it('el anfitrión ve «Iniciar» y lo usa', async () => {
    const { falso } = await entrarComo('j1', tres);

    await fireEvent.click(screen.getByRole('button', { name: 'Iniciar' }));

    expect(falso.emisiones.at(-1)).toEqual({ evento: 'partida:iniciar', datos: undefined });
  });

  it('quien no es anfitrión no ve «Iniciar» y espera', async () => {
    await entrarComo('j2', tres);

    expect(screen.queryByRole('button', { name: 'Iniciar' })).toBeNull();
    expect(screen.getByText('Esperando a que el anfitrión inicie la partida')).toBeTruthy();
  });

  it('marca al anfitrión, al propio jugador y a los desconectados', async () => {
    await entrarComo('j2', tres);

    const filas = screen.getAllByRole('listitem').map((fila) => fila.textContent ?? '');
    expect(filas.map((fila) => fila.includes('Anfitrión'))).toEqual([true, false, false]);
    expect(filas.map((fila) => fila.includes('(tú)'))).toEqual([false, true, false]);
    expect(filas.map((fila) => fila.includes('desconectado'))).toEqual([false, false, true]);
    expect(screen.getByRole('heading', { name: 'Jugadores (3/6)' })).toBeTruthy();
  });

  it('con un solo jugador «Iniciar» está deshabilitado y explica por qué', async () => {
    await entrarComo('j1', vista);

    const iniciar = screen.getByRole<HTMLButtonElement>('button', { name: 'Iniciar' });
    expect(iniciar.disabled).toBe(true);
    expect(screen.getByText('Se necesitan al menos 2 jugadores')).toBeTruthy();
  });

  it('copia el enlace de invitación', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await entrarComo('j1', vista);

    await fireEvent.click(screen.getByRole('button', { name: 'Copiar enlace' }));

    expect(await screen.findByRole('button', { name: '¡Copiado!' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/?sala=ABCDE`);
  });

  it('si no se puede copiar pide copiar a mano', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error()) } });
    await entrarComo('j1', vista);

    await fireEvent.click(screen.getByRole('button', { name: 'Copiar enlace' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'No se pudo copiar; copia el enlace a mano',
    );
  });

  it('«Salir» vuelve al inicio', async () => {
    const { falso } = await entrarComo('j1', vista);

    await fireEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(falso.emisiones.at(-1)).toEqual({ evento: 'sala:salir', datos: undefined });
    expect(screen.getByRole('button', { name: 'Crear sala' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('cuando empieza la partida muestra la mesa al recibir la vista', async () => {
    const { falso } = await entrarComo('j2', tres);

    falso.recibir('sala:estado', { ...tres, enPartida: true });
    flushSync();
    expect(screen.getByText('Cargando la partida…')).toBeTruthy();
    falso.recibir('partida:vista', vistaDePrueba({ jugadorId: 'j2' }));
    flushSync();

    expect(screen.getByRole('heading', { level: 1, name: 'Mesa' })).toBeTruthy();
  });
});

describe('Chat, opciones y expulsión en la sala de espera', () => {
  const tres: VistaSala = {
    ...vista,
    jugadores: [
      { id: 'j1', nombre: 'Ana', conectado: true },
      { id: 'j2', nombre: 'Beto', conectado: true },
      { id: 'j3', nombre: 'Caro', conectado: false },
    ],
  };

  const campoChat = () => screen.getByLabelText<HTMLInputElement>('Escribe un mensaje');

  it('muestra los mensajes con su autor, marca los propios y envía el formulario', async () => {
    const { falso } = await entrarComo('j2', tres);
    falso.recibir('chat:historial', [
      { id: 1, jugadorId: 'j1', nombre: 'Ana', texto: 'hola' },
      { id: 2, jugadorId: 'j2', nombre: 'Beto', texto: '👍' },
    ]);
    flushSync();

    const mensajes = within(screen.getByRole('log', { name: 'Mensajes del chat' }))
      .getAllByRole('listitem')
      .map((m) => [m.dataset['propio'], m.textContent?.replace(/\s+/g, ' ').trim()]);
    expect(mensajes).toEqual([
      ['false', 'Ana hola'],
      ['true', 'Tú 👍'],
    ]);

    await fireEvent.input(campoChat(), { target: { value: 'qué tal' } });
    await fireEvent.submit(campoChat().form!);

    expect(falso.emisiones.at(-1)).toEqual({ evento: 'chat:enviar', datos: { texto: 'qué tal' } });
    await waitFor(() => expect(campoChat().value).toBe(''));
    expect(document.activeElement).toBe(campoChat());
  });

  it('sin mensajes lo indica y solo habilita Enviar con texto; el contador avisa cerca del límite', async () => {
    await entrarComo('j2', tres);
    const enviar = screen.getByRole<HTMLButtonElement>('button', { name: 'Enviar' });

    expect(screen.getByText('Todavía no hay mensajes. Escribe el primero')).toBeTruthy();
    expect(enviar.disabled).toBe(true);
    await fireEvent.input(campoChat(), { target: { value: '   ' } });
    expect(enviar.disabled).toBe(true);

    await fireEvent.input(campoChat(), { target: { value: 'x'.repeat(180) } });

    expect(enviar.disabled).toBe(false);
    expect(campoChat().maxLength).toBe(200);
    expect(screen.getByText('180/200').classList).toContain('chat-contador-limite');
    expect(screen.getByText('Quedan 20 caracteres')).toBeTruthy();
  });

  it('un emoji rápido se envía sin tocar lo que se estaba escribiendo', async () => {
    const { falso } = await entrarComo('j2', tres);
    await fireEvent.input(campoChat(), { target: { value: 'borrador' } });

    await fireEvent.click(screen.getByRole('button', { name: 'Enviar aplausos' }));

    expect(falso.emisiones.at(-1)).toEqual({ evento: 'chat:enviar', datos: { texto: '👏' } });
    expect(campoChat().value).toBe('borrador');
  });

  it('si el mensaje se rechaza por seguido, avisa, conserva el texto y borra el aviso al escribir', async () => {
    const { falso } = await entrarComo('j2', tres);
    falso.responderCon(() => ({ ok: false, error: 'CHAT_MUY_SEGUIDO' }));
    await fireEvent.input(campoChat(), { target: { value: 'otra vez' } });

    await fireEvent.submit(campoChat().form!);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Espera un momento antes de enviar otro mensaje',
    );
    expect(campoChat().value).toBe('otra vez');
    expect(campoChat().getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(campoChat()));
    await fireEvent.input(campoChat(), { target: { value: 'otra vez!' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('el anfitrión cambia el tiempo de turno al instante', async () => {
    const { falso } = await entrarComo('j1', tres);

    await fireEvent.click(screen.getByRole('radio', { name: '60 s' }));

    expect(falso.emisiones.at(-1)).toEqual({
      evento: 'sala:opciones',
      datos: { segundosTurno: 60, tresEscalas: true },
    });
    falso.recibir('sala:estado', { ...tres, opciones: { segundosTurno: 60, tresEscalas: true } });
    flushSync();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '60 s' }).checked).toBe(true);
  });

  it('quien no es anfitrión ve las opciones como resumen de solo lectura', async () => {
    await entrarComo('j2', { ...tres, opciones: { segundosTurno: 60, tresEscalas: true } });

    expect(screen.queryByRole('radio')).toBeNull();
    const filas = [...document.querySelectorAll('.opcion-fila')].map((f) =>
      f.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(filas).toEqual([
      'Tiempo de turno 60 s Si no juegas a tiempo, el servidor juega por ti',
      'Ronda de 3 escalas Sí Se juegan las 9 rondas',
    ]);
    expect(screen.getByText('Solo el anfitrión puede cambiar las opciones')).toBeTruthy();
  });

  it('el anfitrión puede quitar la ronda de 3 escalas', async () => {
    const { falso } = await entrarComo('j1', tres);

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Ronda de 3 escalas' }));

    expect(falso.emisiones.filter((e) => e.evento === 'sala:opciones').at(-1)?.datos).toEqual({
      segundosTurno: 0,
      tresEscalas: false,
    });
  });

  it('mientras espera la confirmación de una opción, ignora otro cambio', async () => {
    const { falso } = await entrarComo('j1', tres);

    await fireEvent.click(screen.getByRole('radio', { name: '60 s' }));
    await fireEvent.click(screen.getByRole('radio', { name: '15 s' }));

    expect(falso.emisiones.filter((e) => e.evento === 'sala:opciones')).toHaveLength(1);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '60 s' }).checked).toBe(true);
    expect(
      screen.getByRole('region', { name: 'Opciones de la sala' }).getAttribute('aria-busy'),
    ).toBe('true');
  });

  it('si el servidor rechaza una opción, el control vuelve a su valor y muestra el error', async () => {
    const { falso } = await entrarComo('j1', tres);
    falso.responderCon(() => ({ ok: false, error: 'PARTIDA_EN_CURSO' }));
    const quince = screen.getByRole<HTMLInputElement>('radio', { name: '15 s' });

    await fireEvent.click(quince);
    await waitFor(() => expect(quince.checked).toBe(false));

    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Sin límite' }).checked).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('La partida ya empezó en esa sala');
  });

  it('el anfitrión expulsa en dos pasos, Escape cancela y nadie más ve el botón', async () => {
    const { falso } = await entrarComo('j1', tres);
    expect(screen.queryByRole('button', { name: 'Expulsar a Ana' })).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Expulsar a Beto' }));
    expect(screen.getByText('Pulsa Confirmar para sacar a Beto de la sala')).toBeTruthy();
    await fireEvent.keyDown(screen.getByRole('button', { name: 'Confirmar expulsión de Beto' }), {
      key: 'Escape',
    });
    expect(falso.emisiones.at(-1)?.evento).toBe('sala:crear');
    expect(screen.getByRole('button', { name: 'Expulsar a Beto' }).textContent?.trim()).toBe(
      'Expulsar',
    );
    expect(screen.queryByText(/Pulsa Confirmar/)).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Expulsar a Caro' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Confirmar expulsión de Caro' }));

    expect(falso.emisiones.at(-1)).toEqual({ evento: 'sala:expulsar', datos: { jugadorId: 'j3' } });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Jugadores (3/6)' })),
    );
  });

  it('la confirmación de expulsar se cancela al salir del botón o a los 5 segundos', async () => {
    const { falso } = await entrarComo('j1', tres);
    vi.useFakeTimers();

    await fireEvent.click(screen.getByRole('button', { name: 'Expulsar a Beto' }));
    await fireEvent.blur(screen.getByRole('button', { name: 'Confirmar expulsión de Beto' }));
    expect(screen.getByRole('button', { name: 'Expulsar a Beto' })).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Expulsar a Beto' }));
    vi.advanceTimersByTime(5_000);
    flushSync();

    expect(screen.getByRole('button', { name: 'Expulsar a Beto' })).toBeTruthy();
    expect(falso.emisiones.some((e) => e.evento === 'sala:expulsar')).toBe(false);
  });

  it('si la expulsión falla, muestra el error y el foco vuelve al botón', async () => {
    const { falso } = await entrarComo('j1', tres);
    falso.responderCon(() => ({ ok: false, error: 'JUGADOR_NO_ESTA' }));

    await fireEvent.click(screen.getByRole('button', { name: 'Expulsar a Beto' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Confirmar expulsión de Beto' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Ese jugador ya no está en la sala',
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Expulsar a Beto' })),
    );
  });

  it('quien no es anfitrión no puede expulsar', async () => {
    await entrarComo('j2', tres);

    expect(screen.getByRole('button', { name: 'Salir' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Expulsar/ })).toBeNull();
  });

  it('quien es expulsado vuelve al inicio con el aviso', async () => {
    const { falso } = await entrarComo('j2', tres);

    falso.recibir('sala:expulsado');
    flushSync();

    expect(screen.getByRole('button', { name: 'Crear sala' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('El anfitrión te sacó de la sala');
  });

  it('tras una ronda ofrece jugar otra vez, muestra quién está listo y no repite el voto', async () => {
    const { falso } = await entrarComo('j1', { ...tres, revancha: ['j2'] });

    expect(screen.getByText('Listos: 1 de 3')).toBeTruthy();
    const filas = screen.getAllByRole('listitem').filter((f) => f.dataset['jugador']);
    expect(filas.map((f) => f.dataset['listo'])).toEqual(['false', 'true', 'false']);
    const iniciar = screen.getByRole('button', { name: 'Iniciar' });
    expect(iniciar.classList).toContain('boton-secundario');
    expect(iniciar.getAttribute('aria-describedby')).toBe('ayuda-iniciar-revancha');

    await fireEvent.click(screen.getByRole('button', { name: 'Jugar otra vez' }));
    expect(falso.emisiones.at(-1)).toEqual({ evento: 'sala:revancha', datos: undefined });
    falso.recibir('sala:estado', { ...tres, revancha: ['j2', 'j1'] });
    flushSync();

    const esperando = screen.getByRole('button', { name: 'Esperando a los demás…' });
    expect(esperando.getAttribute('aria-disabled')).toBe('true');
    await fireEvent.click(esperando);
    expect(falso.emisiones.filter((e) => e.evento === 'sala:revancha')).toHaveLength(1);
    expect(screen.getByText('Listos: 2 de 3')).toBeTruthy();
  });
});
