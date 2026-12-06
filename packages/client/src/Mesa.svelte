<script lang="ts">
  import { validarBajada, type Punta, type VistaPublica } from '@cacarioca/shared';
  import { onMount, tick, untrack } from 'svelte';
  import { scale } from 'svelte/transition';
  import Bloques from './Bloques.svelte';
  import {
    bloqueListo,
    bloquesPara,
    devolver,
    gruposDe,
    llenarConBajada,
    nombreBloque,
    poner,
    vaciar,
    type Bloque,
  } from './bloques.js';
  import Carta from './Carta.svelte';
  import FinRonda from './FinRonda.svelte';
  import Juegos from './Juegos.svelte';
  import Mano from './Mano.svelte';
  import Marcador from './Marcador.svelte';
  import { duracion, reducirMovimiento } from './movimiento.js';
  import type { Orden } from './orden.js';
  import PanelChat from './PanelChat.svelte';
  import Revancha from './Revancha.svelte';
  import Rival from './Rival.svelte';
  import type { EstadoSala } from './sala.svelte.js';
  import { sinRepeticion } from './teclado.js';
  import {
    cantidadCartas,
    motivoBajada,
    nombreCarta,
    nombreJugador,
    pistaDeAccion,
    textoContrato,
  } from './textos.js';

  /** Jugadas recientes que se muestran en la mesa. */
  const JUGADAS_VISIBLES = 2;
  /** Con este ancho el chat cabe al costado de la mesa y empieza abierto. */
  const CONSULTA_CHAT_LATERAL = '(min-width: 1100px)';
  /** Mensajes sin leer que se cuentan en el botón del chat; desde ahí se muestra «9+». */
  const NO_LEIDOS_VISIBLES = 9;
  /** Milisegundos entre una carta repartida y la siguiente. */
  const PASO_REPARTO_MS = 70;
  /** Duración de cada carta al llegar a la mano. */
  const VUELO_REPARTO_MS = 400;

  /** Si la vista es la de una ronda recién repartida: nadie robó todavía. */
  function recienRepartida(vista: VistaPublica): boolean {
    return (
      vista.fase.tipo === 'jugando' &&
      vista.juegos.length === 0 &&
      vista.cartasPozo === 1 &&
      vista.jugadores.every((j) => j.cartas === vista.mano.length && !j.bajado)
    );
  }

  const coincideLateral = () =>
    typeof matchMedia === 'function' && matchMedia(CONSULTA_CHAT_LATERAL).matches;

  let { estado, vista }: { estado: EstadoSala; vista: VistaPublica } = $props();

  const partida = $derived(estado.partida);

  let titulo: HTMLHeadingElement | undefined = $state();
  let seleccion = $state<string[]>([]);
  let bloques = $state<Bloque[]>([]);
  let rondaDeBloques = $state(0);
  let repartiendo = $state(false);
  let orden = $state<Orden>('llegada');
  let ahora = $state(Date.now());
  let confirmandoSalida = $state(false);
  let recientes = $state<string[]>([]);
  let botonChat: HTMLButtonElement | undefined = $state();
  let chatLateral = $state(coincideLateral());
  let chatAbierto = $state(coincideLateral());
  /** El panel recibe el foco solo si lo abrió el jugador. */
  let chatEnfocar = $state(false);
  /** Lo escrito antes de llegar a la mesa no cuenta como no leído. */
  let ultimoLeidoId = $state(untrack(() => estado.chat.at(-1)?.id ?? 0));
  let menuAbierto = $state(false);
  let ancla: HTMLDivElement | undefined = $state();
  let botonMenu: HTMLButtonElement | undefined = $state();
  let botonSalir: HTMLButtonElement | undefined = $state();

  const enJuego = $derived(vista.fase.tipo === 'jugando');
  const miTurno = $derived(enJuego && vista.turnoDe === vista.jugadorId);
  const propio = $derived(vista.jugadores.find((j) => j.id === vista.jugadorId));
  /** Rivales en orden de juego, empezando por quien sigue al jugador. */
  const rivales = $derived.by(() => {
    const indice = vista.jugadores.findIndex((j) => j.id === vista.jugadorId);
    return [...vista.jugadores.slice(indice + 1), ...vista.jugadores.slice(0, indice)];
  });
  const conectados = $derived(
    new Map((estado.vista?.jugadores ?? []).map((j) => [j.id, j.conectado])),
  );
  const segundos = $derived(partida.segundosRestantes(ahora));
  const porId = $derived(new Map(vista.mano.map((c) => [c.id, c])));
  const apartadas = $derived(new Set(bloques.flatMap((b) => b.cartaIds)));
  const grupos = $derived(gruposDe(bloques));
  const validacion = $derived(validarBajada(vista.mano, grupos, vista.contrato));
  /** Bloques que todavía no forman lo que piden. */
  const pendientes = $derived(
    bloques.flatMap((b, i) => (bloqueListo(b, porId) ? [] : [nombreBloque(bloques, i)])),
  );
  const motivo = $derived(
    pendientes.length > 0
      ? `Falta completar: ${pendientes.join(', ')}`
      : motivoBajada(validacion, vista.contrato),
  );
  const puedeBajarme = $derived(vista.puedeBajarse && validacion.ok);
  const motivoVisible = $derived(
    !propio?.bajado && motivo && (vista.puedeBajarse || apartadas.size > 0) ? motivo : '',
  );
  const elegida = $derived(seleccion.length === 1 ? (porId.get(seleccion[0] ?? '') ?? null) : null);
  /** Dónde cabe la carta elegida, si se puede acomodar. */
  const destinos = $derived.by(() => {
    if (!vista.puedeAcomodar || !elegida) return null;
    const propios = vista.acomodos.filter((a) => a.cartaId === elegida.id);
    return new Map(
      propios.map((a) => [
        a.juegoId,
        propios.filter((b) => b.juegoId === a.juegoId).map((b) => b.punta),
      ]),
    );
  });
  const puedeBotarElegida = $derived(vista.puedeBotar && elegida !== null);
  const ocupado = $derived(partida.enviando || partida.animando);
  const pista = $derived(pistaDeAccion(vista));
  const noLeidos = $derived(
    estado.chat.filter((m) => m.id > ultimoLeidoId && m.jugadorId !== vista.jugadorId).length,
  );
  const etiquetaChat = $derived.by(() => {
    if (noLeidos === 0) return 'Chat';
    return noLeidos === 1 ? 'Chat, 1 mensaje sin leer' : `Chat, ${noLeidos} mensajes sin leer`;
  });
  const textoTurno = $derived.by(() => {
    if (!enJuego) return 'Ronda terminada';
    if (miTurno) return `¡Tu turno!${segundos !== null ? ` ${segundos} s` : ''}`;
    return `Turno de ${nombreJugador(vista, vista.turnoDe)}${segundos !== null ? ` · ${segundos} s` : ''}`;
  });

  function alternar(cartaId: string) {
    seleccion = seleccion.includes(cartaId)
      ? seleccion.filter((id) => id !== cartaId)
      : [...seleccion, cartaId];
  }

  function ponerEnBloque(indice: number, ids: string[] = seleccion) {
    if (ids.length === 0) return;
    bloques = poner(bloques, indice, ids);
    seleccion = seleccion.filter((id) => !ids.includes(id));
  }

  function devolverAMano(cartaId: string) {
    bloques = devolver(bloques, cartaId);
  }

  function vaciarBloque(indice: number) {
    bloques = vaciar(bloques, indice);
  }

  function elegirPunta(indice: number, punta: Punta) {
    bloques = bloques.map((b, i) => (i === indice ? { ...b, punta } : b));
  }

  function usarSugerencia() {
    if (!vista.bajada) return;
    bloques = llenarConBajada(vista.contrato, vista.bajada, porId);
    seleccion = [];
  }

  function bajarme() {
    if (!puedeBajarme || ocupado) return;
    void partida.actuar({ tipo: 'bajarse', grupos });
  }

  function botar() {
    if (!puedeBotarElegida || !elegida || ocupado) return;
    const cartaId = elegida.id;
    seleccion = [];
    void partida.actuar({ tipo: 'botar', cartaId });
  }

  function acomodar(juegoId: string, punta: Punta | null) {
    if (!elegida || ocupado) return;
    const cartaId = elegida.id;
    seleccion = [];
    void partida.actuar({ tipo: 'acomodar', cartaId, juegoId, ...(punta ? { punta } : {}) });
  }

  function robarMazo() {
    if (vista.puedeRobarMazo && !ocupado) void partida.actuar({ tipo: 'robar_mazo' });
  }

  /** El pozo roba al empezar el turno y, con una carta elegida, la bota. */
  function tocarPozo() {
    if (vista.puedeRobarPozo && !ocupado) void partida.actuar({ tipo: 'robar_pozo' });
    else botar();
  }

  const etiquetaPozo = $derived.by(() => {
    const arriba = vista.pozo ? nombreCarta(vista.pozo) : 'vacío';
    if (vista.puedeRobarPozo) return `Robar del pozo: ${arriba}`;
    if (puedeBotarElegida && elegida) return `Botar ${nombreCarta(elegida)} al pozo`;
    return `Pozo: ${arriba}`;
  });

  function salir() {
    if (!confirmandoSalida) {
      confirmandoSalida = true;
      return;
    }
    void estado.salir();
  }

  async function alternarChat() {
    chatAbierto = !chatAbierto;
    chatEnfocar = chatAbierto;
    if (chatAbierto) return;
    await tick();
    botonChat?.focus();
  }

  async function alternarMenu() {
    if (menuAbierto) {
      cerrarMenu(true);
      return;
    }
    menuAbierto = true;
    await tick();
    botonSalir?.focus();
  }

  function cerrarMenu(devolverFoco: boolean) {
    menuAbierto = false;
    confirmandoSalida = false;
    if (devolverFoco) botonMenu?.focus();
  }

  function alSalirElFoco(evento: FocusEvent) {
    if (!(evento.relatedTarget instanceof Node && ancla?.contains(evento.relatedTarget))) {
      cerrarMenu(false);
    }
  }

  function alPulsarFuera(evento: PointerEvent) {
    if (menuAbierto && evento.target instanceof Node && !ancla?.contains(evento.target)) {
      cerrarMenu(true);
    }
  }

  $effect(() => {
    // Con el panel abierto, cada mensaje que llega queda leído.
    const ultimo = estado.chat.at(-1)?.id ?? 0;
    if (chatAbierto) ultimoLeidoId = ultimo;
  });

  $effect(() => {
    // Lo elegido y los grupos armados solo conservan cartas que siguen en la mano.
    const ids = new Set(vista.mano.map((c) => c.id));
    untrack(() => {
      const quedan = seleccion.filter((id) => ids.has(id));
      if (quedan.length !== seleccion.length) seleccion = quedan;
      if (bloques.some((b) => b.cartaIds.some((id) => !ids.has(id)))) {
        bloques = bloques.map((b) => ({ ...b, cartaIds: b.cartaIds.filter((id) => ids.has(id)) }));
      }
    });
  });

  $effect(() => {
    // Con cada ronda nueva, bloques vacíos para su contrato y, si recién se repartió, el reparto animado.
    const ronda = vista.ronda;
    if (ronda === untrack(() => rondaDeBloques)) return;
    untrack(() => {
      rondaDeBloques = ronda;
      bloques = bloquesPara(vista.contrato);
      seleccion = [];
      if (!recienRepartida(vista) || reducirMovimiento()) return;
      repartiendo = true;
      const total = vista.mano.length * PASO_REPARTO_MS + VUELO_REPARTO_MS;
      setTimeout(() => (repartiendo = false), total + PASO_REPARTO_MS);
    });
  });

  $effect(() => {
    // Cada anuncio nuevo pasa a la lista de jugadas recientes.
    void partida.anuncios;
    const frase = untrack(() => partida.ultimaJugada);
    if (!frase) return;
    untrack(() => (recientes = [frase, ...recientes].slice(0, JUGADAS_VISIBLES)));
  });

  $effect(() => {
    // Con cada temporizador nuevo la cuenta parte del momento en que llegó.
    void partida.temporizador;
    ahora = Date.now();
    const intervalo = setInterval(() => (ahora = Date.now()), 250);
    return () => clearInterval(intervalo);
  });

  onMount(() => {
    titulo?.focus();
    const consulta = typeof matchMedia === 'function' ? matchMedia(CONSULTA_CHAT_LATERAL) : null;
    const alCambiar = () => {
      chatLateral = coincideLateral();
      chatAbierto = chatLateral;
      chatEnfocar = false;
    };
    consulta?.addEventListener?.('change', alCambiar);
    return () => consulta?.removeEventListener?.('change', alCambiar);
  });
</script>

<svelte:window onpointerdown={alPulsarFuera} />

<h1 class="solo-lector titulo-pantalla" tabindex="-1" bind:this={titulo}>Mesa</h1>

<div class={['mesa', enJuego && 'mesa-jugando']}>
  <header class={['barra', miTurno && 'barra-turno']}>
    <p class="ronda">
      <span aria-hidden="true">{vista.ronda}/{vista.contratos.length}</span>
      <span class="solo-lector">Ronda {vista.ronda} de {vista.contratos.length}</span>
    </p>
    <p class="contrato">
      <span class="solo-lector">Contrato:</span>
      <strong>{textoContrato(vista.contrato)}</strong>
    </p>
    <p class={['turno', miTurno && 'turno-mio']} aria-live="polite">
      {#if miTurno}<strong>¡Tu turno!</strong>{segundos !== null ? ` ${segundos} s` : ''}
      {:else}{textoTurno}{/if}
    </p>
    <div class="anuncio" role="status" aria-live="polite">
      {#key partida.anuncios}
        <p class="solo-lector">{partida.ultimaJugada}</p>
      {/key}
    </div>
    <button
      type="button"
      class="boton-icono boton-chat"
      aria-label={etiquetaChat}
      aria-haspopup="dialog"
      aria-expanded={chatAbierto}
      aria-controls="panel-chat"
      bind:this={botonChat}
      onclick={alternarChat}
      onkeydown={sinRepeticion}
    >
      <span class="icono" aria-hidden="true">💬</span>
      {#if noLeidos > 0}
        <span class="chat-no-leidos" aria-hidden="true">
          {noLeidos > NO_LEIDOS_VISIBLES ? `${NO_LEIDOS_VISIBLES}+` : noLeidos}
        </span>
      {/if}
    </button>
    <div class="menu-ancla" bind:this={ancla} onfocusout={alSalirElFoco}>
      <button
        type="button"
        class="boton-icono"
        aria-label="Más opciones"
        aria-haspopup="true"
        aria-expanded={menuAbierto}
        aria-controls="menu-mesa"
        bind:this={botonMenu}
        onclick={alternarMenu}
        onkeydown={sinRepeticion}
      >
        <span class="icono" aria-hidden="true">⋯</span>
      </button>
      {#if menuAbierto}
        <div
          id="menu-mesa"
          class="menu-mesa"
          role="presentation"
          onkeydown={(evento) => {
            if (evento.key === 'Escape') cerrarMenu(true);
          }}
        >
          {#if estado.vista?.codigo}
            <p class="menu-sala">Sala <span class="menu-codigo">{estado.vista.codigo}</span></p>
          {/if}
          <button
            type="button"
            class="boton boton-secundario"
            aria-pressed={!estado.sonido.silenciado}
            onclick={() => estado.sonido.alternar()}
          >
            {estado.sonido.silenciado ? 'Sonido apagado' : 'Sonido'}
          </button>
          <section class="menu-marcador" aria-labelledby="titulo-marcador">
            <h2 id="titulo-marcador">Marcador</h2>
            <Marcador {vista} />
          </section>
          {#if enJuego || vista.fase.tipo === 'ronda_terminada'}
            <button
              class={[
                'boton',
                confirmandoSalida ? 'boton-peligro boton-confirmar' : 'boton-peligro',
              ]}
              type="button"
              bind:this={botonSalir}
              onclick={salir}
              onkeydown={sinRepeticion}
            >
              {confirmandoSalida ? 'Confirmar salida' : 'Salir de la partida'}
            </button>
            <p class="ayuda" role="status">
              {confirmandoSalida ? 'Si sales, la partida se cancela para todos' : ''}
            </p>
          {/if}
        </div>
      {/if}
    </div>
  </header>

  {#if rivales.length > 0}
    <section class="zona-rivales" aria-labelledby="titulo-rivales">
      <h2 id="titulo-rivales" class="solo-lector">Rivales</h2>
      <ul class="rivales">
        {#each rivales as jugador (jugador.id)}
          <Rival
            {jugador}
            turno={enJuego && vista.turnoDe === jugador.id}
            conectado={conectados.get(jugador.id) ?? true}
            segundos={enJuego && vista.turnoDe === jugador.id ? segundos : null}
            {repartiendo}
          />
        {/each}
      </ul>
    </section>
  {/if}

  <section class="centro" aria-labelledby="titulo-centro">
    <h2 id="titulo-centro" class="solo-lector">Mazo y pozo</h2>
    <div class="pila">
      <button
        type="button"
        class={['pila-boton', vista.puedeRobarMazo && 'pila-activa']}
        aria-label={`Robar del mazo, ${cantidadCartas(vista.cartasMazo)}`}
        disabled={!vista.puedeRobarMazo || ocupado}
        onclick={robarMazo}
        onkeydown={sinRepeticion}
      >
        <span aria-hidden="true"><Carta carta={null} /></span>
      </button>
      <p class="pila-pie">Mazo <span class="pila-cuenta">{vista.cartasMazo}</span></p>
    </div>
    <div class="pila">
      <button
        type="button"
        class={['pila-boton', (vista.puedeRobarPozo || puedeBotarElegida) && 'pila-activa']}
        aria-label={etiquetaPozo}
        disabled={!(vista.puedeRobarPozo || puedeBotarElegida) || ocupado}
        onclick={tocarPozo}
        onkeydown={sinRepeticion}
        data-pozo
      >
        {#key vista.pozo?.id}
          <span
            class={['pozo-carta', repartiendo && 'pozo-repartido']}
            style:--retraso="{vista.mano.length * PASO_REPARTO_MS}ms"
            aria-hidden="true"
            in:scale={{ duration: repartiendo ? 0 : duracion(200), start: 0.7 }}
          >
            {#if vista.pozo}
              <Carta carta={vista.pozo} />
            {:else}
              <span class="pozo-vacio">Vacío</span>
            {/if}
          </span>
        {/key}
      </button>
      <p class="pila-pie">Pozo <span class="pila-cuenta">{vista.cartasPozo}</span></p>
    </div>
    {#if recientes.length > 0}
      <ol class="recientes" aria-label="Últimas jugadas">
        {#each recientes as frase, i (`${partida.anuncios}-${i}`)}
          <li class={[i === 0 && 'reciente-ultima']}>{frase}</li>
        {/each}
      </ol>
    {/if}
  </section>

  <section class="zona-juegos" aria-labelledby="titulo-juegos">
    <h2 id="titulo-juegos" class="solo-lector">Juegos en la mesa</h2>
    <Juegos {vista} {destinos} onacomodar={acomodar} />
    {#if destinos && destinos.size === 0 && elegida}
      <p class="ayuda" role="status">{nombreCarta(elegida)} no cabe en ningún juego</p>
    {/if}
  </section>

  {#if enJuego}
    <section class="zona-propia" aria-labelledby="titulo-mano">
      {#if !propio?.bajado}
        <Bloques
          {bloques}
          {porId}
          elegidas={seleccion.length}
          onponer={ponerEnBloque}
          ondevolver={devolverAMano}
          onvaciar={vaciarBloque}
          onpunta={elegirPunta}
        />
      {/if}

      <Mano
        mano={vista.mano}
        {seleccion}
        {apartadas}
        {repartiendo}
        arrastrables={!propio?.bajado}
        bind:orden
        onalternar={alternar}
      />

      <div class="avisos">
        {#if pista}
          <p class={['pista', miTurno && 'pista-turno']} data-pista>{pista}</p>
        {/if}
        <p id="motivo-bajada" class="ayuda">{motivoVisible}</p>
        <p id="ayuda-botar" class="ayuda">
          {vista.puedeBotar && !elegida && !motivoVisible
            ? 'Elige una sola carta para botarla o acomodarla'
            : ''}
        </p>
      </div>

      <div class="acciones-mano">
        {#if !propio?.bajado}
          {#if vista.bajada && pendientes.length > 0}
            <button
              type="button"
              class="boton boton-secundario boton-armar"
              aria-label="Armar mi contrato"
              title="Armar mi contrato"
              onclick={usarSugerencia}
            >
              Armar
            </button>
          {/if}
          <button
            type="button"
            class="boton boton-primario"
            disabled={!puedeBajarme || ocupado}
            aria-describedby="motivo-bajada"
            onclick={bajarme}
          >
            Bajarme
          </button>
        {/if}
        <button
          type="button"
          class="boton boton-primario"
          disabled={!puedeBotarElegida || ocupado}
          aria-describedby="ayuda-botar"
          onclick={botar}
        >
          {elegida && puedeBotarElegida ? `Botar ${nombreCarta(elegida)}` : 'Botar'}
        </button>
      </div>

      {#if partida.error}
        <p class="mensaje-error" role="alert">{partida.error}</p>
      {/if}
    </section>
  {/if}
</div>

{#if !enJuego}
  <div class="fin-capa">
    <FinRonda
      {vista}
      {segundos}
      enviando={ocupado}
      onsiguiente={() => void partida.actuar({ tipo: 'siguiente_ronda' })}
    >
      {#snippet revancha()}
        {#if estado.vista?.revancha}
          <Revancha
            listos={estado.vista.revancha.length}
            total={estado.vista.jugadores.length}
            yaAcepte={estado.vista.revancha.includes(vista.jugadorId)}
            enviando={estado.enviando}
            error={estado.errorRevancha}
            onaceptar={() => estado.aceptarRevancha()}
            etiqueta="Jugar otra vez"
          />
        {/if}
        <button type="button" class="boton boton-secundario" onclick={() => partida.volverASala()}>
          Volver a la sala
        </button>
      {/snippet}
    </FinRonda>
  </div>
{/if}

{#if chatAbierto}
  <PanelChat
    {estado}
    jugadorId={vista.jugadorId}
    recordatorio={miTurno ? 'Tu turno' : ''}
    urgente={false}
    lateral={chatLateral}
    enfocar={chatEnfocar}
    oncerrar={alternarChat}
  />
{/if}

<style>
  /* La mesa ocupa el alto de la ventana: solo la zona de juegos se desplaza si se llena. */
  .mesa {
    --ancho-carta: clamp(2.6rem, min(15vw, 9dvh), 5rem);
    --alto-carta: calc(var(--ancho-carta) * 1.4);
    --ancho-mini: clamp(1.45rem, min(6.8vw, 4.2dvh), 2.25rem);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto auto minmax(2.5rem, 1fr) auto;
    grid-template-areas: 'barra' 'rivales' 'centro' 'juegos' 'propia';
    gap: var(--espacio-2);
    height: 100%;
    min-height: 0;
  }

  .barra {
    grid-area: barra;
    display: flex;
    align-items: center;
    gap: var(--espacio-2);
    min-width: 0;
    padding: var(--espacio-1) var(--espacio-1) var(--espacio-1) var(--espacio-3);
    background: color-mix(in srgb, var(--tapete-oscuro) 75%, transparent);
    border: 2px solid transparent;
    border-radius: var(--radio-medio);
  }

  .barra-turno {
    background: var(--color-turno-fondo);
    border-color: var(--color-turno-borde);
  }

  .ronda {
    flex-shrink: 0;
    font-family: var(--fuente-titulo);
    font-size: var(--texto-l);
    line-height: 1;
  }

  .contrato {
    min-width: 0;
    overflow: hidden;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-s);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .contrato strong {
    color: var(--color-texto);
  }

  .turno {
    flex: 1 0 auto;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-s);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }

  .turno-mio strong {
    color: var(--color-primario);
    font-family: var(--fuente-titulo);
    font-size: 1.15rem;
    font-weight: 400;
  }

  .boton-icono {
    position: relative;
    display: inline-grid;
    flex: 0 0 auto;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    background: var(--relleno-suave);
    color: var(--color-texto);
    border: 0;
    border-radius: var(--radio-medio);
    cursor: pointer;
  }

  .boton-icono[aria-expanded='true'] {
    background: var(--color-turno-fondo);
  }

  .icono {
    font-size: var(--texto-l);
    line-height: 1;
  }

  .chat-no-leidos {
    position: absolute;
    top: -4px;
    right: -4px;
    min-width: 1.25rem;
    height: 1.25rem;
    padding: 0 var(--espacio-1);
    background: var(--color-primario);
    color: var(--color-sobre-primario);
    border-radius: var(--radio-pildora);
    font: 700 var(--texto-xs) / 1.25rem var(--fuente-base);
    text-align: center;
  }

  .menu-ancla {
    position: relative;
    flex: 0 0 auto;
  }

  .menu-mesa {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 20;
    display: grid;
    gap: var(--espacio-2);
    width: min(20rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 5rem);
    overflow-y: auto;
    padding: var(--espacio-3);
    background: color-mix(in srgb, var(--tapete-oscuro) 96%, transparent);
    border: 1px solid var(--borde-translucido);
    border-radius: var(--radio-grande);
    box-shadow: var(--sombra-banner);
  }

  .menu-sala {
    color: var(--color-texto-atenuado);
    font-size: var(--texto-s);
  }

  .menu-codigo {
    color: var(--color-texto);
    font-family: var(--fuente-titulo);
    letter-spacing: 0.2em;
  }

  .menu-marcador {
    display: grid;
    gap: var(--espacio-1);
  }

  .menu-marcador h2 {
    font-size: var(--texto-m);
  }

  .menu-mesa .ayuda:empty {
    display: none;
  }

  .boton-confirmar:not(:disabled) {
    background: var(--color-peligro);
    border-color: var(--color-peligro);
    color: var(--color-sobre-peligro);
  }

  .zona-rivales {
    grid-area: rivales;
    min-width: 0;
  }

  .rivales {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
    gap: var(--espacio-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .centro {
    grid-area: centro;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--espacio-4);
    min-width: 0;
  }

  .pila {
    display: grid;
    justify-items: center;
  }

  .pila-boton {
    display: grid;
    place-items: center;
    padding: 2px;
    background: transparent;
    border: 3px solid transparent;
    border-radius: var(--radio-medio);
    cursor: pointer;
  }

  .pila-boton:disabled {
    cursor: default;
  }

  .pila-activa {
    border-color: var(--color-primario);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-primario) 30%, transparent);
  }

  .pila .pila-pie {
    margin-top: 0;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-xs);
    line-height: 1.3;
  }

  .pila-cuenta {
    color: var(--color-texto);
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }

  .pozo-vacio {
    display: grid;
    place-items: center;
    width: var(--ancho-carta);
    aspect-ratio: 5 / 7;
    border: 2px dashed var(--color-texto-atenuado);
    border-radius: var(--radio-medio);
    color: var(--color-texto-atenuado);
    font-size: var(--texto-xs);
  }

  .recientes {
    display: grid;
    gap: 2px;
    flex: 0 1 9rem;
    min-width: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-xs);
    line-height: 1.3;
  }

  .reciente-ultima {
    color: var(--color-texto);
    font-weight: 700;
  }

  .zona-juegos {
    grid-area: juegos;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: var(--espacio-1);
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--espacio-2);
    background: color-mix(in srgb, var(--tapete-oscuro) 35%, transparent);
    border-radius: var(--radio-medio);
  }

  .zona-propia {
    grid-area: propia;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--espacio-1);
    min-width: 0;
  }

  .avisos {
    display: grid;
    min-height: 1.25rem;
    text-align: center;
  }

  .pista {
    color: var(--color-texto-atenuado);
    font-size: var(--texto-s);
    font-weight: 700;
    line-height: 1.3;
  }

  .pista-turno {
    color: var(--color-foco);
  }

  .avisos .ayuda {
    font-size: var(--texto-xs);
    line-height: 1.3;
  }

  .avisos .ayuda:empty {
    display: none;
  }

  .acciones-mano {
    display: flex;
    gap: var(--espacio-2);
  }

  .acciones-mano .boton {
    flex: 1 1 0;
    min-width: 0;
    padding: 0 var(--espacio-2);
    font-size: var(--texto-s);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .acciones-mano .boton-armar {
    flex: 0 0 auto;
    width: auto;
  }

  .zona-propia .mensaje-error {
    padding: var(--espacio-1) var(--espacio-3);
  }

  .pozo-repartido {
    animation: abrir-pozo 300ms ease-out var(--retraso) both;
  }

  @keyframes abrir-pozo {
    from {
      opacity: 0;
      transform: rotateY(90deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pozo-repartido {
      animation: none;
    }
  }

  /* Fin de ronda y de partida encima de la mesa. */
  .fin-capa {
    position: fixed;
    inset: 0;
    z-index: 15;
    display: grid;
    place-items: center;
    overflow-y: auto;
    padding: var(--espacio-4);
    background: color-mix(in srgb, var(--tapete-oscuro) 55%, transparent);
  }

  .fin-capa > :global(*) {
    width: min(100%, 32rem);
  }

  @media (min-width: 641px) {
    .contrato {
      font-size: var(--texto-m);
    }

    .rivales {
      display: flex;
      justify-content: center;
    }

    .rivales > :global(li) {
      flex: 0 1 12rem;
    }
  }

  /* Celular en horizontal: la mesa a la izquierda; contrato, mano y botones a la derecha. */
  @media (orientation: landscape) and (max-height: 30rem) {
    .mesa {
      --ancho-carta: clamp(2.4rem, 14dvh, 3.5rem);
      --ancho-mini: clamp(1.3rem, 7dvh, 1.8rem);
      grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
      grid-template-rows: auto auto auto minmax(0, 1fr);
      grid-template-areas:
        'barra barra'
        'rivales propia'
        'centro propia'
        'juegos propia';
      gap: var(--espacio-1) var(--espacio-3);
    }

    .barra {
      padding-block: 2px;
    }

    .boton-icono {
      width: 2.25rem;
      height: 2.25rem;
    }

    .rivales {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(6rem, 1fr));
    }

    .zona-propia {
      align-content: end;
      min-height: 0;
      overflow-y: auto;
    }
  }
</style>
