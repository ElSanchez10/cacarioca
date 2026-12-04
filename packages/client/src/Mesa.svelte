<script lang="ts">
  import {
    comodinEnPunta,
    validarBajada,
    type Carta as TipoCarta,
    type GrupoBajada,
    type Punta,
    type VistaPublica,
  } from '@cacarioca/shared';
  import { onMount, untrack } from 'svelte';
  import { scale } from 'svelte/transition';
  import Carta from './Carta.svelte';
  import Chat from './Chat.svelte';
  import FinRonda from './FinRonda.svelte';
  import Juegos from './Juegos.svelte';
  import Mano from './Mano.svelte';
  import Marcador from './Marcador.svelte';
  import { duracion } from './movimiento.js';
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

  let { estado, vista }: { estado: EstadoSala; vista: VistaPublica } = $props();

  const partida = $derived(estado.partida);

  let titulo: HTMLHeadingElement | undefined = $state();
  let seleccion = $state<string[]>([]);
  let grupos = $state<GrupoBajada[]>([]);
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
  const apartadas = $derived(new Set(grupos.flatMap((g) => g.cartaIds)));
  const validacion = $derived(validarBajada(vista.mano, grupos, vista.contrato));
  const motivo = $derived(motivoBajada(validacion, vista.contrato));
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

  function cartasDe(grupo: GrupoBajada): TipoCarta[] {
    return grupo.cartaIds.flatMap((id) => porId.get(id) ?? []);
  }

  function alternar(cartaId: string) {
    seleccion = seleccion.includes(cartaId)
      ? seleccion.filter((id) => id !== cartaId)
      : [...seleccion, cartaId];
  }

  function formarGrupo() {
    if (seleccion.length < 3) return;
    grupos = [...grupos, { cartaIds: seleccion }];
    seleccion = [];
  }

  function quitarGrupo(indice: number) {
    grupos = grupos.filter((_, i) => i !== indice);
  }

  function elegirPunta(indice: number, punta: Punta) {
    grupos = grupos.map((g, i) => (i === indice ? { ...g, punta } : g));
  }

  function usarSugerencia() {
    if (!vista.bajada) return;
    grupos = vista.bajada.map((g) => ({ ...g, cartaIds: [...g.cartaIds] }));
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
      const validos = grupos.filter((g) => g.cartaIds.every((id) => ids.has(id)));
      if (validos.length !== grupos.length) grupos = validos;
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
    <p class="ronda">Ronda {vista.ronda} de 7</p>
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
            class="pozo-carta"
            aria-hidden="true"
            in:scale={{ duration: duracion(200), start: 0.7 }}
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

    {#if grupos.length > 0}
      <div class="grupos" aria-label="Grupos para bajarte" role="group">
        {#each grupos as grupo, i (grupo.cartaIds.join())}
          {@const cartas = cartasDe(grupo)}
          <div class="grupo">
            <p class="grupo-titulo">Grupo {i + 1}</p>
            <span class="grupo-cartas">
              {#each cartas as carta (carta.id)}
                <Carta {carta} mini />
              {/each}
            </span>
            {#if comodinEnPunta(cartas)}
              <span class="grupo-punta" role="group" aria-label={`Comodín del grupo ${i + 1}`}>
                <button
                  type="button"
                  class="boton boton-secundario"
                  aria-pressed={grupo.punta === 'abajo'}
                  onclick={() => elegirPunta(i, 'abajo')}
                >
                  Comodín al inicio
                </button>
                <button
                  type="button"
                  class="boton boton-secundario"
                  aria-pressed={grupo.punta !== 'abajo'}
                  onclick={() => elegirPunta(i, 'arriba')}
                >
                  Comodín al final
                </button>
              </span>
            {/if}
            <button
              type="button"
              class="boton boton-enlace grupo-quitar"
              aria-label={`Deshacer el grupo ${i + 1}`}
              onclick={() => quitarGrupo(i)}
            >
              Deshacer
            </button>
          </div>
        {/each}
      </div>
    {/if}

    <Mano mano={vista.mano} {seleccion} {apartadas} bind:orden onalternar={alternar} />

    <div class="acciones-mano">
      {#if !propio?.bajado}
        <button
          type="button"
          class="boton boton-secundario"
          disabled={seleccion.length < 3}
          onclick={formarGrupo}
        >
          Formar grupo
        </button>
        {#if vista.bajada && grupos.length === 0}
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
        {#if motivo && (vista.puedeBajarse || grupos.length > 0)}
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

  .grupos {
    display: grid;
    gap: var(--espacio-2);
  }

  .grupo {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--espacio-2);
    padding: var(--espacio-2);
    border: 2px dashed var(--borde-translucido);
    border-radius: var(--radio-medio);
  }

  .grupo-titulo {
    font-size: var(--texto-xs);
    font-weight: 800;
  }

  .grupo-cartas {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
  }

  .grupo-punta {
    display: flex;
    gap: var(--espacio-1);
  }

  .grupo-punta .boton {
    width: auto;
    padding: 0 var(--espacio-2);
    font-size: var(--texto-xs);
  }

  .grupo-punta .boton[aria-pressed='true'] {
    outline: 2px solid var(--color-primario);
    outline-offset: -2px;
  }

  .grupo-quitar {
    width: auto;
    margin-left: auto;
    padding: 0 var(--espacio-2);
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
