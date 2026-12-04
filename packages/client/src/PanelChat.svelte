<script lang="ts">
  import { onMount } from 'svelte';
  import Chat from './Chat.svelte';
  import type { EstadoSala } from './sala.svelte.js';

  const CLAVE_LETRA = 'cacarioca:chat-letra';
  /** Tamaños de letra del chat, en rem. */
  const TAMANOS_LETRA = [0.76, 0.84, 0.93, 1.02, 1.12, 1.22];
  const LETRA_INICIAL = 2;

  let {
    estado,
    jugadorId,
    recordatorio,
    urgente,
    lateral,
    enfocar,
    oncerrar,
  }: {
    estado: EstadoSala;
    jugadorId: string;
    /** Texto del turno propio que el panel tapa en la mesa; vacío si no es el turno. */
    recordatorio: string;
    urgente: boolean;
    /** Fijo al costado de la mesa, con todo el alto de la ventana. */
    lateral: boolean;
    /** Si el foco pasa al panel al abrirse. */
    enfocar: boolean;
    oncerrar: () => void;
  } = $props();

  let titulo: HTMLHeadingElement | undefined = $state();
  let letra = $state(leerLetra());

  function leerLetra(): number {
    try {
      const guardado = Number(localStorage.getItem(CLAVE_LETRA) ?? Number.NaN);
      return Number.isInteger(guardado) && TAMANOS_LETRA[guardado] !== undefined
        ? guardado
        : LETRA_INICIAL;
    } catch {
      return LETRA_INICIAL;
    }
  }

  function cambiarLetra(paso: number) {
    letra = Math.min(TAMANOS_LETRA.length - 1, Math.max(0, letra + paso));
    try {
      localStorage.setItem(CLAVE_LETRA, String(letra));
    } catch {
      // Sin almacenamiento, el tamaño dura mientras la página siga abierta.
    }
  }

  onMount(() => {
    if (enfocar) titulo?.focus();
  });

  function alPulsar(evento: KeyboardEvent) {
    if (evento.key !== 'Escape') return;
    evento.preventDefault();
    oncerrar();
  }
</script>

<div
  id="panel-chat"
  class={['panel-chat', lateral && 'panel-lateral']}
  role="dialog"
  aria-modal="false"
  aria-labelledby="titulo-panel-chat"
  data-panel-chat
  tabindex="-1"
  style={`--chat-fs: ${TAMANOS_LETRA[letra]}rem`}
  onkeydown={alPulsar}
>
  <div class="panel-chat-cabecera">
    <h2 id="titulo-panel-chat" tabindex="-1" bind:this={titulo}>
      <span aria-hidden="true">💬</span> Chat
    </h2>
    {#if recordatorio && !lateral}
      <span class={['panel-chat-turno', urgente && 'panel-chat-urgente']} aria-hidden="true">
        {recordatorio}
      </span>
    {/if}
    <button
      class="panel-chat-icono"
      type="button"
      aria-label="Reducir texto"
      disabled={letra === 0}
      onclick={() => cambiarLetra(-1)}
    >
      A−
    </button>
    <button
      class="panel-chat-icono"
      type="button"
      aria-label="Aumentar texto"
      disabled={letra === TAMANOS_LETRA.length - 1}
      onclick={() => cambiarLetra(1)}
    >
      A+
    </button>
    <button class="panel-chat-icono" type="button" aria-label="Cerrar chat" onclick={oncerrar}>
      <span aria-hidden="true">✕</span>
    </button>
  </div>
  <div class="panel-chat-cuerpo">
    <Chat
      mensajes={estado.chat}
      {jugadorId}
      enviando={estado.enviandoChat}
      error={estado.errorChat}
      compacto
      onenviar={(texto) => estado.enviarMensaje(texto)}
      onescribir={() => estado.limpiarErrorChat()}
    />
  </div>
</div>

<style>
  .panel-chat {
    position: fixed;
    top: 48px;
    right: var(--espacio-2);
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: min(360px, calc(100vw - 2 * var(--espacio-2)));
    height: min(45dvh, 420px);
    overflow: hidden;
    background: color-mix(in srgb, var(--tapete-oscuro) 97%, transparent);
    backdrop-filter: blur(10px);
    border: 1px solid var(--borde-translucido);
    border-radius: 14px;
    box-shadow: var(--sombra-banner);
    animation: panel-entra var(--transicion) both;
  }

  @media (max-height: 500px) {
    .panel-chat {
      top: 40px;
      width: min(300px, calc(100vw - 2 * var(--espacio-2)));
      height: calc(100dvh - 48px);
    }
  }

  .panel-lateral {
    top: var(--espacio-4);
    right: var(--espacio-4);
    width: 300px;
    height: calc(100dvh - 2 * var(--espacio-4));
    animation: none;
  }

  @keyframes panel-entra {
    from {
      opacity: 0;
      transform: translateY(-8px);
    }

    to {
      opacity: 1;
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .panel-chat {
      animation: none;
    }
  }

  .panel-chat-cabecera {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 2px;
    padding: 7px 10px 6px;
    border-bottom: 1px solid var(--borde-translucido);
  }

  .panel-chat-cabecera h2 {
    flex: 1 1 auto;
    white-space: nowrap;
    color: var(--color-primario);
    font: 400 0.9rem / 1.2 var(--fuente-titulo);
  }

  .panel-chat-turno {
    margin-right: 4px;
    color: var(--color-primario);
    font: 700 var(--texto-xs) / 1.2 var(--fuente-mono);
  }

  .panel-chat-urgente {
    color: var(--color-peligro-texto);
  }

  .panel-chat-icono {
    flex: 0 0 auto;
    min-width: 36px;
    min-height: 36px;
    padding: 3px 5px;
    background: none;
    border: 0;
    border-radius: 7px;
    color: var(--color-primario);
    font: 900 0.85rem / 1 var(--fuente-base);
    cursor: pointer;
  }

  .panel-chat-icono:hover:not(:disabled) {
    background: var(--color-turno-fondo);
  }

  .panel-chat-icono:disabled {
    color: var(--color-deshabilitado-texto);
    cursor: not-allowed;
  }

  .panel-chat-cuerpo {
    display: flex;
    flex: 1 1 auto;
    min-height: 0;
    padding: var(--espacio-2);
    --alto-chat: none;
  }

  .panel-chat-cuerpo > :global(.chat) {
    flex: 1 1 auto;
    grid-template-rows: minmax(0, 1fr) auto auto auto auto;
    min-height: 0;
  }

  .panel-chat-cuerpo :global(.chat-lista) {
    min-height: 6rem;
  }

  :global(.pagina:has(.panel-lateral)) {
    padding-right: calc(300px + 2 * var(--espacio-4));
  }
</style>
