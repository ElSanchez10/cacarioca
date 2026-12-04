<script lang="ts">
  import { RONDAS, validarBajada, type Punta, type VistaPublica } from '@cacarioca/shared';
  import { onMount, untrack } from 'svelte';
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
    type Bloque,
  } from './bloques.js';
  import Carta from './Carta.svelte';
  import Chat from './Chat.svelte';
  import FinRonda from './FinRonda.svelte';
  import Juegos from './Juegos.svelte';
  import Mano from './Mano.svelte';
  import Marcador from './Marcador.svelte';
  import { duracion, reducirMovimiento } from './movimiento.js';
  import type { Orden } from './orden.js';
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
  const JUGADAS_VISIBLES = 4;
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

  onMount(() => titulo?.focus());
</script>

<h1 class="solo-lector titulo-pantalla" tabindex="-1" bind:this={titulo}>Mesa</h1>

<header class={['cabecera tarjeta', miTurno && 'cabecera-turno']}>
  <div class="cabecera-ronda">
    <p class="ronda">Ronda {vista.ronda} de {RONDAS}</p>
    <p class="contrato">Contrato: <strong>{textoContrato(vista.contrato)}</strong></p>
  </div>
  <p class="turno" aria-live="polite">
    {#if !enJuego}
      Ronda terminada
    {:else if miTurno}
      <strong>¡Tu turno!</strong>{segundos !== null ? ` ${segundos} s` : ''}
    {:else}
      Turno de {nombreJugador(vista, vista.turnoDe)}{segundos !== null ? ` · ${segundos} s` : ''}
    {/if}
  </p>
  <button
    type="button"
    class="boton boton-secundario boton-sonido"
    aria-pressed={!estado.sonido.silenciado}
    onclick={() => estado.sonido.alternar()}
  >
    {estado.sonido.silenciado ? 'Sonido apagado' : 'Sonido'}
  </button>
</header>

<div class="anuncio" role="status" aria-live="polite">
  {#key partida.anuncios}
    <p class="solo-lector">{partida.ultimaJugada}</p>
  {/key}
</div>

{#if rivales.length > 0}
  <section aria-labelledby="titulo-rivales">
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

{#if !enJuego}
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
{/if}

<section class="centro tarjeta" aria-labelledby="titulo-centro">
  <h2 id="titulo-centro" class="solo-lector">Mazo y pozo</h2>
  <div class="pilas">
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
      <p class="pila-pie">
        Mazo<span class="pila-cantidad">{cantidadCartas(vista.cartasMazo)}</span>
      </p>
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
      <p class="pila-pie">
        Pozo<span class="pila-cantidad">{cantidadCartas(vista.cartasPozo)}</span>
      </p>
    </div>
  </div>
  {#if recientes.length > 0}
    <ol class="recientes" aria-label="Últimas jugadas">
      {#each recientes as frase, i (`${partida.anuncios}-${i}`)}
        <li class={[i === 0 && 'reciente-ultima']}>{frase}</li>
      {/each}
    </ol>
  {/if}
</section>

<section class="tarjeta" aria-labelledby="titulo-juegos">
  <h2 id="titulo-juegos">Juegos en la mesa</h2>
  <Juegos {vista} {destinos} onacomodar={acomodar} />
  {#if destinos && destinos.size === 0 && elegida}
    <p class="ayuda" role="status">{nombreCarta(elegida)} no cabe en ningún juego</p>
  {/if}
</section>

{#if enJuego}
  <section class="tarjeta zona-propia" aria-labelledby="titulo-mano">
    {#if pista}
      <p class={['pista', miTurno && 'pista-turno']} data-pista>{pista}</p>
    {/if}

    {#if !propio?.bajado}
      <Bloques
        {bloques}
        {porId}
        elegidas={seleccion.length}
        onponer={ponerEnBloque}
        ondevolver={devolverAMano}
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

    <div class="acciones-mano">
      {#if !propio?.bajado}
        {#if vista.bajada && pendientes.length > 0}
          <button type="button" class="boton boton-secundario" onclick={usarSugerencia}>
            Armar mi contrato
          </button>
        {/if}
        <button
          type="button"
          class="boton boton-primario"
          disabled={!puedeBajarme || ocupado}
          aria-describedby={motivo ? 'motivo-bajada' : undefined}
          onclick={bajarme}
        >
          Bajarme
        </button>
        {#if motivo && (vista.puedeBajarse || apartadas.size > 0)}
          <p id="motivo-bajada" class="ayuda">{motivo}</p>
        {/if}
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
      <p id="ayuda-botar" class="ayuda">
        {vista.puedeBotar && !elegida ? 'Elige una sola carta para botarla o acomodarla' : ''}
      </p>
    </div>

    {#if partida.error}
      <p class="mensaje-error" role="alert">{partida.error}</p>
    {/if}
  </section>
{/if}

<details class="tarjeta">
  <summary>Marcador</summary>
  <Marcador {vista} />
</details>

<section class="tarjeta" aria-labelledby="titulo-chat" data-seccion="chat">
  <h2 id="titulo-chat">Chat</h2>
  <Chat
    mensajes={estado.chat}
    jugadorId={vista.jugadorId}
    enviando={estado.enviandoChat}
    error={estado.errorChat}
    onenviar={(texto) => estado.enviarMensaje(texto)}
    onescribir={() => estado.limpiarErrorChat()}
  />
</section>

{#if enJuego || vista.fase.tipo === 'ronda_terminada'}
  <div class="acciones">
    <button
      class={['boton', 'boton-peligro', confirmandoSalida && 'boton-confirmar']}
      type="button"
      onclick={salir}
      onkeydown={sinRepeticion}
    >
      {confirmandoSalida ? 'Confirmar salida' : 'Salir de la partida'}
    </button>
    <p class="ayuda" role="status">
      {confirmandoSalida ? 'Si sales, la partida se cancela para todos' : ''}
    </p>
  </div>
{/if}

<style>
  .cabecera {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--espacio-2) var(--espacio-4);
  }

  .cabecera-turno {
    background: var(--color-turno-fondo);
    border: 2px solid var(--color-turno-borde);
  }

  .ronda {
    font-family: var(--fuente-titulo);
    font-size: var(--texto-l);
  }

  .contrato {
    color: var(--color-texto-atenuado);
  }

  .contrato strong {
    color: var(--color-texto);
  }

  .turno {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .turno strong {
    color: var(--color-primario);
    font-family: var(--fuente-titulo);
    font-size: var(--texto-xl);
    font-weight: 400;
  }

  .boton-sonido {
    width: auto;
    padding: 0 var(--espacio-3);
    font-size: var(--texto-s);
  }

  .rivales {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
    gap: var(--espacio-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .centro {
    justify-items: center;
  }

  .pilas {
    display: flex;
    justify-content: center;
    gap: var(--espacio-6);
  }

  .pila {
    display: grid;
    justify-items: center;
  }

  .pila-boton {
    --ancho-carta: clamp(3.5rem, 18vw, 5rem);
    display: grid;
    place-items: center;
    min-width: var(--alto-control);
    min-height: var(--alto-control);
    padding: var(--espacio-1);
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
    gap: var(--espacio-1);
    width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-s);
    text-align: center;
  }

  .reciente-ultima {
    color: var(--color-texto);
    font-weight: 700;
  }

  .zona-propia {
    gap: var(--espacio-3);
  }

  .pista {
    padding: var(--espacio-2) var(--espacio-3);
    background: var(--relleno-suave);
    border-radius: var(--radio-medio);
    font-weight: 700;
    text-align: center;
  }

  .pista-turno {
    background: var(--color-turno-fondo);
    border: 2px solid var(--color-turno-borde);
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

  .acciones-mano {
    display: grid;
    gap: var(--espacio-2);
  }

  .acciones-mano .ayuda:empty {
    display: none;
  }

  .acciones {
    display: grid;
    gap: var(--espacio-2);
  }

  details > summary {
    font-family: var(--fuente-titulo);
    font-size: var(--texto-l);
    cursor: pointer;
  }
</style>
