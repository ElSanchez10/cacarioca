<script lang="ts">
  import { MAXIMO_JUGADORES, type VistaSala } from '@cacarioca/shared';
  import { onMount, tick } from 'svelte';
  import { sinRepeticion } from './teclado.js';

  const PLAZO_CONFIRMAR_EXPULSION_MS = 5_000;

  let {
    vista,
    jugadorId,
    soyAnfitrion,
    enviando,
    error,
    onexpulsar,
  }: {
    vista: VistaSala;
    jugadorId: string;
    soyAnfitrion: boolean;
    enviando: boolean;
    error: string;
    /** Devuelve si el servidor aceptó la expulsión. */
    onexpulsar: (jugadorId: string) => Promise<boolean>;
  } = $props();

  let titulo: HTMLHeadingElement | undefined = $state();
  /** Jugador cuya expulsión espera confirmación. */
  let confirmandoId = $state<string | null>(null);
  let plazo: ReturnType<typeof setTimeout> | undefined;

  const confirmando = $derived(vista.jugadores.find((j) => j.id === confirmandoId));

  onMount(() => () => clearTimeout(plazo));

  function cancelar() {
    clearTimeout(plazo);
    confirmandoId = null;
  }

  async function expulsar(id: string, boton: HTMLButtonElement) {
    if (confirmandoId !== id) {
      cancelar();
      confirmandoId = id;
      plazo = setTimeout(cancelar, PLAZO_CONFIRMAR_EXPULSION_MS);
      return;
    }
    cancelar();
    const expulsado = await onexpulsar(id);
    await tick();
    if (expulsado) titulo?.focus();
    else boton.focus();
  }
</script>

<section class="tarjeta" aria-labelledby="titulo-jugadores">
  <h2 id="titulo-jugadores" tabindex="-1" bind:this={titulo}>
    Jugadores ({vista.jugadores.length}/{MAXIMO_JUGADORES})
  </h2>
  <ul class="jugadores">
    {#each vista.jugadores as jugador, posicion (jugador.id)}
      {@const listo = vista.revancha?.includes(jugador.id) ?? false}
      <li
        class="jugador"
        class:desconectado={!jugador.conectado}
        data-jugador={jugador.id}
        data-listo={listo}
        data-conectado={jugador.conectado}
      >
        <span class="avatar avatar-{posicion % 4}" aria-hidden="true">
          {jugador.nombre.slice(0, 1).toUpperCase()}
        </span>
        <span class="nombre">
          {jugador.nombre}
          {#if jugador.id === jugadorId}<span class="tu">(tú)</span>{/if}
        </span>
        <span class="marcas">
          {#if jugador.id === vista.anfitrionId}<span class="marca anfitrion">Anfitrión</span>{/if}
          {#if !jugador.conectado}<span class="marca">desconectado</span>{/if}
          {#if listo}<span class="marca listo">Listo</span>{/if}
        </span>
        {#if soyAnfitrion && jugador.id !== jugadorId}
          {@const confirmar = confirmandoId === jugador.id}
          <button
            type="button"
            class={['boton', 'boton-peligro', 'expulsar', confirmar && 'boton-peligro-confirmar']}
            aria-label={confirmar
              ? `Confirmar expulsión de ${jugador.nombre}`
              : `Expulsar a ${jugador.nombre}`}
            disabled={enviando}
            onclick={(evento) => expulsar(jugador.id, evento.currentTarget)}
            onblur={() => {
              if (confirmar) cancelar();
            }}
            onkeydown={(evento) => {
              sinRepeticion(evento);
              if (evento.key === 'Escape') cancelar();
            }}
          >
            {confirmar ? 'Confirmar' : 'Expulsar'}
          </button>
        {/if}
      </li>
    {/each}
  </ul>
  {#if soyAnfitrion}
    <p id="ayuda-expulsar" class="ayuda" role="status">
      {confirmando ? `Pulsa Confirmar para sacar a ${confirmando.nombre} de la sala` : ''}
    </p>
  {/if}
  {#if error}
    <p id="error-expulsar" class="mensaje-error" role="alert">{error}</p>
  {/if}
</section>

<style>
  .jugadores {
    display: grid;
    gap: var(--espacio-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .jugador {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--espacio-2) 10px;
    min-height: var(--alto-control);
    padding: 8px 12px;
    background: var(--relleno-suave);
    border-radius: 12px;
  }

  .avatar {
    display: grid;
    flex: 0 0 auto;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    font-family: var(--fuente-titulo);
  }

  .avatar-0 {
    background: var(--color-avatar-rojo);
    color: var(--color-sobre-avatar);
  }

  .avatar-1 {
    background: var(--color-avatar-amarillo);
    color: var(--color-sobre-avatar);
  }

  .avatar-2 {
    background: var(--color-avatar-verde);
    color: var(--color-sobre-avatar);
  }

  .avatar-3 {
    background: var(--color-avatar-azul);
    color: var(--color-sobre-avatar);
  }

  .nombre {
    flex: 1 1 6rem;
    min-width: 0;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .tu {
    color: var(--color-texto-atenuado);
    font-weight: 400;
  }

  .desconectado .nombre {
    color: var(--color-texto-atenuado);
  }

  .marcas {
    display: flex;
    flex-wrap: wrap;
    gap: var(--espacio-1) var(--espacio-2);
    min-width: 0;
  }

  .marca {
    padding: 2px var(--espacio-2);
    border: 1.5px solid var(--color-primario);
    border-radius: var(--radio-pildora);
    color: var(--color-primario);
    font-size: var(--texto-xs);
    font-weight: 900;
    white-space: nowrap;
  }

  .anfitrion {
    background: var(--color-primario);
    border-color: var(--color-primario);
    color: var(--color-sobre-primario);
  }

  .listo {
    background: var(--color-exito-fondo);
    border-color: var(--color-exito);
    color: var(--color-exito-texto);
  }

  .expulsar {
    flex: 0 0 auto;
    width: auto;
    min-height: var(--alto-control);
    margin-left: auto;
    padding: 0 var(--espacio-4);
    font-size: var(--texto-s);
  }

  .boton-peligro-confirmar:not(:disabled) {
    background: var(--color-peligro);
    border-color: var(--color-peligro);
    color: var(--color-sobre-peligro);
  }

  .boton-peligro-confirmar:hover:not(:disabled) {
    background: var(--color-peligro-hover);
    border-color: var(--color-peligro-hover);
  }
</style>
