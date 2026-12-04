import { OPCIONES_SALA_POR_DEFECTO, type VistaSala } from '@cacarioca/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EstadoSala } from './sala.svelte.js';
import { leerSesion } from './sesion.js';
import { crearSocketFalso } from './socketFalso.js';
import { EstadoSonido, type NombreSonido } from './sonido.svelte.js';
import { vistaDePrueba } from './vistaPrueba.js';

const vista: VistaSala = {
  codigo: 'ABCDE',
  anfitrionId: 'j1',
  enPartida: false,
  opciones: OPCIONES_SALA_POR_DEFECTO,
  revancha: null,
  jugadores: [{ id: 'j1', nombre: 'Ana', conectado: true }],
};

const esperar = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, '', '/');
});

afterEach(() => sessionStorage.clear());

describe('EstadoSala', () => {
  it('al crear sala guarda la sesión y queda en la sala con la vista del servidor', async () => {
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j1' }));
    const estado = new EstadoSala(falso.socket);

    await estado.crear('  Ana  ');
    falso.recibir('sala:estado', vista);

    expect(falso.emisiones).toEqual([{ evento: 'sala:crear', datos: { nombre: 'Ana' } }]);
    expect(leerSesion()).toEqual({ codigo: 'ABCDE', token: 't1', nombre: 'Ana' });
    expect(estado.enSala).toBe(true);
    expect(estado.soyAnfitrion).toBe(true);
  });

  it('no emite si el nombre está vacío o supera el largo máximo', async () => {
    const falso = crearSocketFalso();
    const estado = new EstadoSala(falso.socket);

    await estado.crear('   ');
    expect(estado.error).toBe('Escribe tu nombre (hasta 16 caracteres)');
    await estado.unirse('ABCDE', 'x'.repeat(17));

    expect(falso.emisiones).toEqual([]);
  });

  it('normaliza el código al unirse y rechaza uno incompleto sin emitir', async () => {
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: false, error: 'SALA_LLENA' }));
    const estado = new EstadoSala(falso.socket);

    await estado.unirse('ab', 'Beto');
    expect(estado.error).toBe('El código tiene 5 caracteres');
    await estado.unirse(' abcde ', 'Beto');

    expect(falso.emisiones).toEqual([
      { evento: 'sala:unirse', datos: { codigo: 'ABCDE', nombre: 'Beto' } },
    ]);
    expect(estado.error).toBe('La sala está llena');
    expect(estado.enSala).toBe(false);
  });

  it('sin respuesta del servidor muestra el error genérico', async () => {
    const falso = crearSocketFalso();
    falso.responderCon(() => new Error('operation has timed out'));
    const estado = new EstadoSala(falso.socket);

    await estado.crear('Ana');

    expect(estado.error).toBe('Algo salió mal. Intenta de nuevo');
    expect(estado.enviando).toBe(false);
  });

  it('con sesión guardada, cada conexión vuelve a entrar con el token', async () => {
    sessionStorage.setItem(
      'cacarioca:sesion',
      JSON.stringify({ codigo: 'ABCDE', token: 't1', nombre: 'Ana' }),
    );
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j1' }));
    const estado = new EstadoSala(falso.socket);
    expect(estado.nombreGuardado).toBe('Ana');

    falso.recibir('connect');
    await esperar();
    falso.recibir('sala:estado', vista);
    falso.recibir('disconnect');
    expect(estado.sinConexion).toBe(true);
    falso.recibir('connect');
    await esperar();

    expect(falso.emisiones).toEqual([
      { evento: 'sala:reconectar', datos: { codigo: 'ABCDE', token: 't1' } },
      { evento: 'sala:reconectar', datos: { codigo: 'ABCDE', token: 't1' } },
    ]);
    expect(estado.sinConexion).toBe(false);
    expect(estado.enSala).toBe(true);
  });

  it('si la reconexión falla borra la sesión y explica el motivo', async () => {
    sessionStorage.setItem(
      'cacarioca:sesion',
      JSON.stringify({ codigo: 'ABCDE', token: 't1', nombre: 'Ana' }),
    );
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: false, error: 'SALA_NO_EXISTE' }));
    const estado = new EstadoSala(falso.socket);

    falso.recibir('connect');
    await esperar();

    expect(leerSesion()).toBeNull();
    expect(estado.enSala).toBe(false);
    expect(estado.error).toBe('Ya no estás en esa sala');
  });

  it('si la reconexión no responde conserva la sesión y muestra el error genérico', async () => {
    sessionStorage.setItem(
      'cacarioca:sesion',
      JSON.stringify({ codigo: 'ABCDE', token: 't1', nombre: 'Ana' }),
    );
    const falso = crearSocketFalso();
    falso.responderCon(() => new Error('operation has timed out'));
    const estado = new EstadoSala(falso.socket);
    expect(estado.enviando).toBe(true);

    falso.recibir('connect');
    await esperar();

    expect(leerSesion()).toEqual({ codigo: 'ABCDE', token: 't1', nombre: 'Ana' });
    expect(estado.error).toBe('Algo salió mal. Intenta de nuevo');
    expect(estado.enviando).toBe(false);
  });

  it('al reconectar descarta la invitación y borra el error anterior', async () => {
    history.replaceState(null, '', '/?sala=FGHJK');
    sessionStorage.setItem(
      'cacarioca:sesion',
      JSON.stringify({ codigo: 'ABCDE', token: 't1', nombre: 'Ana' }),
    );
    const falso = crearSocketFalso();
    falso.responderCon(() => new Error('operation has timed out'));
    const estado = new EstadoSala(falso.socket, 'FGHJK');
    falso.recibir('connect');
    await esperar();
    falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j1' }));

    falso.recibir('connect');
    await esperar();

    expect(estado.error).toBe('');
    expect(estado.invitacion).toBe('');
    expect(location.search).toBe('');
  });

  it('sin sesión guardada, conectarse no emite nada', () => {
    const falso = crearSocketFalso();
    new EstadoSala(falso.socket);

    falso.recibir('connect');

    expect(falso.emisiones).toEqual([]);
  });

  it.each([
    ['sala:cerrada', 'La sala se cerró por inactividad'],
    ['sesion:reemplazada', 'Abriste esta sala en otra pestaña'],
  ] as const)('al recibir %s sale de la sala con el aviso', async (evento, texto) => {
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j1' }));
    const estado = new EstadoSala(falso.socket);
    await estado.crear('Ana');
    falso.recibir('sala:estado', vista);

    falso.recibir('chat:mensaje', { id: 1, jugadorId: 'j1', nombre: 'Ana', texto: 'hola' });
    falso.recibir(evento);

    expect(estado.enSala).toBe(false);
    expect(estado.error).toBe(texto);
    expect(estado.chat).toEqual([]);
    expect(leerSesion()).toBeNull();
  });

  it('al salir borra la sesión aunque el servidor no responda', async () => {
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j1' }));
    const estado = new EstadoSala(falso.socket);
    await estado.crear('Ana');
    falso.recibir('sala:estado', vista);
    falso.responderCon(() => new Error('operation has timed out'));

    await estado.salir();

    expect(estado.enSala).toBe(false);
    expect(estado.error).toBe('');
    expect(leerSesion()).toBeNull();
  });

  it('traduce el error al iniciar la partida', async () => {
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: false, error: 'JUGADORES_INSUFICIENTES' }));
    const estado = new EstadoSala(falso.socket);

    await estado.iniciar();

    expect(falso.emisiones).toEqual([{ evento: 'partida:iniciar', datos: undefined }]);
    expect(estado.error).toBe('Se necesitan al menos 2 jugadores');
  });

  it('si el servidor dice que ya está en una sala, sale de ella para poder reintentar', async () => {
    const falso = crearSocketFalso();
    falso.responderCon((evento) =>
      evento === 'sala:crear' ? { ok: false, error: 'YA_EN_SALA' } : { ok: true },
    );
    const estado = new EstadoSala(falso.socket);

    await estado.crear('Ana');

    expect(falso.emisiones.map((e) => e.evento)).toEqual(['sala:crear', 'sala:salir']);
    expect(estado.error).toBe('Ya estás en una sala');
  });

  it('sin conexión sale sin esperar al servidor', async () => {
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j1' }));
    const estado = new EstadoSala(falso.socket);
    await estado.crear('Ana');
    falso.recibir('disconnect');

    await estado.salir();

    expect(falso.emisiones.map((e) => e.evento)).toEqual(['sala:crear']);
    expect(leerSesion()).toBeNull();
  });

  it('una vista nueva de la sala borra el error anterior', async () => {
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: false, error: 'JUGADORES_INSUFICIENTES' }));
    const estado = new EstadoSala(falso.socket);
    await estado.iniciar();

    falso.recibir('sala:estado', vista);

    expect(estado.error).toBe('');
  });

  it('al crear sala descarta la invitación y recuerda el nombre', async () => {
    history.replaceState(null, '', '/?sala=FGHJK');
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j1' }));
    const estado = new EstadoSala(falso.socket, 'FGHJK');

    await estado.crear('Ana');

    expect(estado.invitacion).toBe('');
    expect(estado.nombreGuardado).toBe('Ana');
    expect(location.search).toBe('');
  });

  it('al entrar quita la invitación de la URL', async () => {
    history.replaceState(null, '', '/?sala=ABCDE');
    const falso = crearSocketFalso();
    falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j2' }));
    const estado = new EstadoSala(falso.socket);

    await estado.unirse('ABCDE', 'Beto');

    expect(location.search).toBe('');
  });

  it('las vistas de la partida suenan con el sonido de la sala', () => {
    const falso = crearSocketFalso();
    const tocados: NombreSonido[] = [];
    new EstadoSala(
      falso.socket,
      '',
      new EstadoSonido(
        (nombre) => tocados.push(nombre),
        () => false,
      ),
    );

    falso.recibir('partida:vista', vistaDePrueba());

    expect(tocados).toEqual(['turno']);
  });

  describe('chat y opciones de sala', () => {
    const mensaje = (id: number, texto = `m${id}`) => ({
      id,
      jugadorId: 'j2',
      nombre: 'Beto',
      texto,
    });

    async function enSala() {
      const falso = crearSocketFalso();
      falso.responderCon(() => ({ ok: true, codigo: 'ABCDE', token: 't1', jugadorId: 'j1' }));
      const estado = new EstadoSala(falso.socket);
      await estado.crear('Ana');
      falso.recibir('sala:estado', vista);
      falso.emisiones.length = 0;
      return { falso, estado };
    }

    it('el historial reemplaza el chat y cada mensaje se agrega al final, hasta 50', async () => {
      const { falso, estado } = await enSala();

      falso.recibir('chat:historial', [mensaje(1), mensaje(2)]);
      falso.recibir('chat:mensaje', mensaje(3));
      expect(estado.chat.map((m) => m.id)).toEqual([1, 2, 3]);

      for (let id = 4; id <= 52; id++) falso.recibir('chat:mensaje', mensaje(id));
      expect(estado.chat).toHaveLength(50);
      expect(estado.chat[0]?.id).toBe(3);

      falso.recibir('chat:historial', [mensaje(60)]);
      expect(estado.chat.map((m) => m.id)).toEqual([60]);
    });

    it('envía el mensaje en una línea y sin espacios de más, y no envía uno vacío o demasiado largo', async () => {
      const { falso, estado } = await enSala();

      expect(await estado.enviarMensaje('  hola  ')).toBe(true);
      expect(await estado.enviarMensaje('a\nb\tc')).toBe(true);
      expect(await estado.enviarMensaje('   ')).toBe(false);
      expect(await estado.enviarMensaje('x'.repeat(201))).toBe(false);

      expect(falso.emisiones).toEqual([
        { evento: 'chat:enviar', datos: { texto: 'hola' } },
        { evento: 'chat:enviar', datos: { texto: 'a b c' } },
      ]);
      expect(estado.enviandoChat).toBe(false);
    });

    it('si el chat rechaza un mensaje seguido, muestra el aviso hasta el próximo envío', async () => {
      const { falso, estado } = await enSala();
      falso.responderCon(() => ({ ok: false, error: 'CHAT_MUY_SEGUIDO' }));

      expect(await estado.enviarMensaje('hola')).toBe(false);
      expect(estado.errorChat).toBe('Espera un momento antes de enviar otro mensaje');

      falso.responderCon(() => new Error('operation has timed out'));
      expect(await estado.enviarMensaje('hola')).toBe(false);
      expect(estado.errorChat).toBe('Algo salió mal. Intenta de nuevo');

      falso.responderCon(() => ({ ok: true }));
      expect(await estado.enviarMensaje('hola')).toBe(true);
      expect(estado.errorChat).toBe('');
    });

    it('envía opciones, expulsión y revancha, traduce cada error en su lugar y los borra al empezar la partida', async () => {
      const { falso, estado } = await enSala();
      const opciones = { ...OPCIONES_SALA_POR_DEFECTO, segundosTurno: 15 } as const;
      falso.responderCon(() => ({ ok: false, error: 'SOLO_ANFITRION' }));

      expect(await estado.cambiarOpciones(opciones)).toBe(false);
      falso.responderCon(() => ({ ok: false, error: 'JUGADOR_NO_ESTA' }));
      expect(await estado.expulsar('j2')).toBe(false);
      falso.responderCon(() => new Error('operation has timed out'));
      expect(await estado.aceptarRevancha()).toBe(false);

      expect(falso.emisiones).toEqual([
        { evento: 'sala:opciones', datos: opciones },
        { evento: 'sala:expulsar', datos: { jugadorId: 'j2' } },
        { evento: 'sala:revancha', datos: undefined },
      ]);
      expect(estado.errorOpciones).toBe('Solo el anfitrión puede hacer eso');
      expect(estado.errorExpulsar).toBe('Ese jugador ya no está en la sala');
      expect(estado.errorRevancha).toBe('Algo salió mal. Intenta de nuevo');
      expect(estado.enviando).toBe(false);

      falso.recibir('sala:estado', { ...vista, enPartida: true });
      expect([estado.errorOpciones, estado.errorExpulsar, estado.errorRevancha]).toEqual([
        '',
        '',
        '',
      ]);
    });

    it('no envía un segundo pedido mientras espera la respuesta del primero', async () => {
      const { falso, estado } = await enSala();
      let responder: (respuesta: unknown) => void = () => {};
      falso.responderCon(() => new Promise((resolve) => (responder = resolve)));

      const primero = estado.aceptarRevancha();
      expect(await estado.expulsar('j2')).toBe(false);
      responder({ ok: true });

      expect(await primero).toBe(true);
      expect(falso.emisiones.map((e) => e.evento)).toEqual(['sala:revancha']);
    });

    it('al ser expulsado sale de la sala con el aviso y olvida el chat', async () => {
      const { falso, estado } = await enSala();
      falso.recibir('chat:mensaje', mensaje(1));

      falso.recibir('sala:expulsado');

      expect(estado.enSala).toBe(false);
      expect(estado.error).toBe('El anfitrión te sacó de la sala');
      expect(estado.chat).toEqual([]);
      expect(leerSesion()).toBeNull();
    });
  });
});
