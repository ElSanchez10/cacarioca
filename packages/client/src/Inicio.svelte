<script lang="ts">
  import { LARGO_MAXIMO_NOMBRE } from '@cacarioca/shared';
  import { onMount, tick, untrack } from 'svelte';
  import { normalizarCodigo } from './invitacion.js';
  import type { Carta as TipoCarta } from '@cacarioca/shared';
  import Carta from './Carta.svelte';
  import type { EstadoSala } from './sala.svelte.js';

  const LOGO: (TipoCarta | null)[] = [
    { id: 'logo-a', tipo: 'normal', palo: 'corazones', numero: 1 },
    { id: 'logo-k', tipo: 'normal', palo: 'picas', numero: 13 },
    { id: 'logo-comodin', tipo: 'comodin' },
    null,
  ];

  let { estado }: { estado: EstadoSala } = $props();

  // Valor inicial: después lo cambia el jugador.
  let nombre = $state(untrack(() => estado.nombreGuardado));
  let codigo = $state('');
  let campoNombre: HTMLInputElement | undefined = $state();
  let campoCodigo: HTMLInputElement | undefined = $state();
  let titulo: HTMLHeadingElement | undefined = $state();

  onMount(() => {
    if (estado.invitacion) campoNombre?.focus();
    else titulo?.focus();
  });

  /** Tras un error, el foco vuelve al campo afectado (los controles se deshabilitan al enviar). */
  async function enfocarError() {
    if (!estado.error) return;
    await tick();
    (estado.campoConError === 'codigo' ? campoCodigo : campoNombre)?.focus();
  }

  async function crear(evento: SubmitEvent) {
    evento.preventDefault();
    await estado.crear(nombre);
    await enfocarError();
  }

  async function unirse(evento: SubmitEvent) {
    evento.preventDefault();
    await estado.unirse(estado.invitacion || codigo, nombre);
    await enfocarError();
  }

  function escribirCodigo() {
    codigo = normalizarCodigo(codigo);
    estado.limpiarError();
  }

  const errorEn = (campo: 'nombre' | 'codigo') =>
    estado.error !== '' && estado.campoConError === campo;
</script>

{#snippet campoDeNombre()}
  <div class="campo">
    <label for="nombre">Tu nombre</label>
    <input
      id="nombre"
      bind:this={campoNombre}
      bind:value={nombre}
      oninput={() => estado.limpiarError()}
      maxlength={LARGO_MAXIMO_NOMBRE}
      autocomplete="nickname"
      disabled={estado.enviando}
      aria-invalid={errorEn('nombre')}
      aria-describedby={errorEn('nombre') ? 'error-inicio' : undefined}
    />
  </div>
{/snippet}

<h1 class="logo titulo-pantalla" tabindex="-1" bind:this={titulo}>
  <span class="logo-marca" aria-hidden="true">
    {#each LOGO as carta, i (i)}
      <span style:--r="{-15 + i * 10}deg"><Carta {carta} mini /></span>
    {/each}
  </span>
  Cacarioca
</h1>

{#if estado.invitacion}
  <form class="tarjeta" onsubmit={unirse}>
    <h2 class="invitacion">
      Te invitaron a la sala <span class="codigo-en-linea">{estado.invitacion}</span>
    </h2>
    {@render campoDeNombre()}
    <button class="boton boton-primario" type="submit" disabled={estado.enviando}>Unirse</button>
    <button
      class="boton boton-enlace"
      type="button"
      onclick={() => estado.dejarInvitacion()}
      disabled={estado.enviando}
    >
      Crear o entrar a otra sala
    </button>
  </form>
{:else}
  <div class="tarjeta">
    <form class="formulario" onsubmit={crear}>
      {@render campoDeNombre()}
      <button class="boton boton-primario" type="submit" disabled={estado.enviando}>
        Crear sala
      </button>
    </form>
    <div class="separador" aria-hidden="true"></div>
    <form class="formulario" onsubmit={unirse}>
      <div class="campo">
        <label for="codigo">Código de sala</label>
        <input
          id="codigo"
          class="codigo"
          bind:this={campoCodigo}
          bind:value={codigo}
          oninput={escribirCodigo}
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          disabled={estado.enviando}
          aria-invalid={errorEn('codigo')}
          aria-describedby={errorEn('codigo') ? 'error-inicio' : undefined}
        />
      </div>
      <button class="boton boton-secundario" type="submit" disabled={estado.enviando}>
        Unirse
      </button>
    </form>
  </div>
{/if}

<p class="ayuda" role="status">{estado.enviando ? 'Conectando…' : ''}</p>

{#if estado.error}
  <p id="error-inicio" class="mensaje-error" role="alert">{estado.error}</p>
{/if}

<style>
  .logo {
    color: var(--color-primario);
    font-family: var(--fuente-titulo);
    font-size: var(--texto-titulo);
    font-weight: 400;
    line-height: 1.1;
    text-align: center;
    text-shadow: 0 3px 0 rgba(0, 0, 0, 0.35);
  }

  .logo-marca {
    display: flex;
    justify-content: center;
    gap: 3px;
    margin-bottom: var(--espacio-1);
  }

  .logo-marca > span {
    --ancho-mini: 2rem;
    transform: rotate(var(--r));
    text-shadow: none;
  }

  .formulario {
    display: grid;
    gap: var(--espacio-4);
    min-width: 0;
  }

  .separador {
    height: 1px;
    margin: var(--espacio-1) 0;
    background: var(--borde-translucido);
  }

  .codigo {
    font-family: var(--fuente-titulo);
    font-weight: 400;
    padding-left: calc(var(--espacio-3) + 0.3em);
    letter-spacing: 0.3em;
    text-align: center;
    text-transform: uppercase;
  }

  .invitacion {
    font-size: var(--texto-xl);
    text-align: center;
  }

  .codigo-en-linea {
    font-family: var(--fuente-mono);
    font-weight: 700;
    letter-spacing: 0.1em;
    white-space: nowrap;
  }
</style>
