<script lang="ts">
  import { MINIMO_JUGADORES, type VistaSala } from '@cacarioca/shared';
  import { onMount, tick } from 'svelte';
  import Chat from './Chat.svelte';
  import { enlaceInvitacion } from './invitacion.js';
  import ListaJugadores from './ListaJugadores.svelte';
  import Opciones from './Opciones.svelte';
  import Revancha from './Revancha.svelte';
  import type { EstadoSala } from './sala.svelte.js';

  const DURACION_COPIADO_MS = 2_000;

  let { estado, vista, jugadorId }: { estado: EstadoSala; vista: VistaSala; jugadorId: string } =
    $props();

  let titulo: HTMLHeadingElement | undefined = $state();
  let copiado = $state(false);
  let copiaFallida = $state(false);
  let temporizador: ReturnType<typeof setTimeout> | undefined;

  const enlace = $derived(enlaceInvitacion(vista.codigo));
  const faltanJugadores = $derived(vista.jugadores.length < MINIMO_JUGADORES);
  const ayudasIniciar = $derived(
    [vista.revancha && 'ayuda-iniciar-revancha', faltanJugadores && 'ayuda-iniciar']
      .filter(Boolean)
      .join(' '),
  );

  onMount(() => {
    titulo?.focus();
    return () => clearTimeout(temporizador);
  });

  async function copiar() {
    clearTimeout(temporizador);
    copiado = false;
    await tick();
    try {
      await navigator.clipboard.writeText(enlace);
      copiaFallida = false;
      copiado = true;
      temporizador = setTimeout(() => (copiado = false), DURACION_COPIADO_MS);
    } catch {
      copiado = false;
      copiaFallida = true;
    }
  }
</script>

<h1
  class="titulo-pantalla codigo-sala"
  tabindex="-1"
  aria-describedby={estado.partida.cancelacion ? 'aviso-cancelada' : undefined}
  bind:this={titulo}
>
  <span class="etiqueta">Sala</span>
  <span class="valor">
    {#each vista.codigo as letra, i (i)}<span class="ficha">{letra}</span>{/each}
  </span>
</h1>

{#if estado.partida.cancelacion}
  <p id="aviso-cancelada" class="aviso">{estado.partida.cancelacion}</p>
{/if}

<section class="tarjeta" aria-labelledby="titulo-enlace">
  <h2 id="titulo-enlace">Invita con este enlace</h2>
  <p class="enlace">
    {enlace.slice(0, enlace.indexOf('?'))}<wbr />{enlace.slice(enlace.indexOf('?'))}
  </p>
  <button class="boton boton-secundario" type="button" onclick={copiar}>
    {copiado ? '¡Copiado!' : 'Copiar enlace'}
  </button>
  <p class="solo-lector" role="status">{copiado ? '¡Copiado!' : ''}</p>
  {#if copiaFallida}
    <p class="mensaje-error" role="alert">No se pudo copiar; copia el enlace a mano</p>
  {/if}
</section>

<ListaJugadores
  {vista}
  {jugadorId}
  soyAnfitrion={estado.soyAnfitrion}
  enviando={estado.enviando}
  error={estado.errorExpulsar}
  onexpulsar={(id) => estado.expulsar(id)}
/>

<Opciones
  opciones={vista.opciones}
  soyAnfitrion={estado.soyAnfitrion}
  enviando={estado.enviando}
  error={estado.errorOpciones}
  oncambiar={(opciones) => estado.cambiarOpciones(opciones)}
/>

<section class="tarjeta" aria-labelledby="titulo-chat" data-seccion="chat">
  <h2 id="titulo-chat">Chat</h2>
  <Chat
    mensajes={estado.chat}
    {jugadorId}
    enviando={estado.enviandoChat}
    error={estado.errorChat}
    onenviar={(texto) => estado.enviarMensaje(texto)}
    onescribir={() => estado.limpiarErrorChat()}
  />
</section>

<div class="acciones">
  {#if vista.revancha}
    <Revancha
      listos={vista.revancha.length}
      total={vista.jugadores.length}
      yaAcepte={vista.revancha.includes(jugadorId)}
      enviando={estado.enviando}
      error={estado.errorRevancha}
      onaceptar={() => estado.aceptarRevancha()}
      etiqueta="Jugar otra vez"
    />
  {/if}
  {#if estado.soyAnfitrion}
    <button
      class={['boton', vista.revancha ? 'boton-secundario' : 'boton-primario']}
      type="button"
      onclick={() => estado.iniciar()}
      disabled={estado.enviando || faltanJugadores}
      aria-describedby={ayudasIniciar || undefined}
    >
      Iniciar
    </button>
    {#if vista.revancha}
      <p id="ayuda-iniciar-revancha" class="ayuda">Iniciar empieza ya, sin esperar a los demás</p>
    {/if}
    {#if faltanJugadores}
      <p id="ayuda-iniciar" class="ayuda">Se necesitan al menos 2 jugadores</p>
    {/if}
  {:else}
    <p class="espera" role="status">Esperando a que el anfitrión inicie la partida</p>
  {/if}
  {#if estado.error}
    <p class="mensaje-error" role="alert">{estado.error}</p>
  {/if}
  <button class="boton boton-peligro" type="button" onclick={() => estado.salir()}>Salir</button>
</div>

<style>
  .codigo-sala {
    line-height: 1.1;
    text-align: center;
  }

  .etiqueta {
    display: block;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-m);
    font-weight: 600;
  }

  .valor {
    display: block;
    margin-top: var(--espacio-3);
    line-height: 1.8;
  }

  .ficha {
    padding: 0.2em 0.38em;
    margin: 0 4px;
    background: linear-gradient(170deg, var(--color-primario-activo), var(--color-primario));
    border-radius: 10px;
    box-shadow:
      0 4px 0 var(--acento-sombra),
      inset 0 2px 0 rgba(255, 255, 255, 0.5);
    color: var(--color-sobre-primario);
    font-family: var(--fuente-titulo);
    font-size: 1.9rem;
    font-weight: 400;
    letter-spacing: 0;
  }

  @media (max-width: 400px) {
    .ficha {
      font-size: 1.6rem;
    }
  }

  .aviso {
    padding: var(--espacio-3) var(--espacio-4);
    background: var(--color-aviso-fondo);
    color: var(--color-aviso-texto);
    border-left: 4px solid var(--color-aviso-borde);
    border-radius: var(--radio-chico);
    font-size: var(--texto-s);
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .enlace {
    padding: var(--espacio-3);
    background: var(--color-fondo);
    border: 1px solid var(--borde-translucido);
    border-radius: var(--radio-medio);
    font-family: var(--fuente-mono);
    font-size: var(--texto-s);
    overflow-wrap: anywhere;
    user-select: all;
  }

  .acciones {
    display: grid;
    gap: var(--espacio-3);
  }

  .espera {
    color: var(--color-texto-atenuado);
    text-align: center;
  }
</style>
