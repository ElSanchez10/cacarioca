<script lang="ts">
  import { LARGO_MAXIMO_MENSAJE, type MensajeChat } from '@cacarioca/shared';
  import { onMount, tick, untrack } from 'svelte';
  import { sinRepeticion } from './teclado.js';

  /** Distancia al final, en px, con la que se considera que la lista está al final. */
  const MARGEN_FINAL = 24;
  const RESTANTES_AVISO = 20;
  const AVISOS_RESTANTES = [20, 10, 5, 1, 0];

  const EMOJIS = [
    { emoji: '👍', nombre: 'Enviar me gusta' },
    { emoji: '😂', nombre: 'Enviar risa' },
    { emoji: '😮', nombre: 'Enviar sorpresa' },
    { emoji: '😢', nombre: 'Enviar tristeza' },
    { emoji: '🎉', nombre: 'Enviar celebración' },
    { emoji: '👏', nombre: 'Enviar aplausos' },
  ];

  /** Emojis del selector del chat compacto, que se insertan en el campo. */
  const EMOJIS_SELECTOR = [
    '😂',
    '😅',
    '😮',
    '😱',
    '🤔',
    '😤',
    '😎',
    '🥳',
    '🤦',
    '😭',
    '😡',
    '🥺',
    '🙄',
    '😏',
    '😜',
    '🤪',
    '😇',
    '🤩',
    '😒',
    '🫡',
    '🫠',
    '😬',
    '🤯',
    '🫣',
    '😈',
    '🤡',
    '🥶',
    '🤑',
    '🤫',
    '😳',
    '🫥',
    '😑',
    '🤥',
    '😴',
    '🥸',
    '🙌',
    '👏',
    '👍',
    '👎',
    '💪',
    '🤝',
    '✌️',
    '🤌',
    '☝️',
    '🫵',
    '🔥',
    '💀',
    '🎉',
    '💯',
    '⭐',
    '🏆',
    '💎',
    '❌',
    '✅',
    '❤️',
    '💔',
    '😍',
    '🥰',
    '💋',
    '👻',
    '🎭',
    '💸',
    '🎪',
    '🫶',
  ];

  let {
    mensajes,
    jugadorId,
    enviando,
    error,
    compacto = false,
    onenviar,
    onescribir,
  }: {
    mensajes: MensajeChat[];
    jugadorId: string;
    enviando: boolean;
    error: string;
    /** Mensajes en una línea «Nombre: texto» y emojis en un selector que los inserta. */
    compacto?: boolean;
    /** Devuelve si el servidor aceptó el mensaje. */
    onenviar: (texto: string) => Promise<boolean>;
    onescribir: () => void;
  } = $props();

  let texto = $state('');
  let lista: HTMLDivElement | undefined = $state();
  let campo: HTMLInputElement | undefined = $state();
  let hayNuevos = $state(false);
  let selectorAbierto = $state(false);
  let ultimoId = untrack(() => mensajes.at(-1)?.id ?? 0);

  const restantes = $derived(LARGO_MAXIMO_MENSAJE - texto.length);
  const avisoRestantes = $derived.by(() => {
    if (!AVISOS_RESTANTES.includes(restantes)) return '';
    return restantes === 1 ? 'Queda 1 carácter' : `Quedan ${restantes} caracteres`;
  });

  function alFinal(): boolean {
    if (!lista) return true;
    return lista.scrollHeight - lista.scrollTop - lista.clientHeight <= MARGEN_FINAL;
  }

  function bajar() {
    if (lista) lista.scrollTop = lista.scrollHeight;
    hayNuevos = false;
  }

  $effect.pre(() => {
    const ultimo = mensajes.at(-1);
    if (!ultimo || ultimo.id === ultimoId) return;
    ultimoId = ultimo.id;
    const seguir = alFinal() || ultimo.jugadorId === jugadorId;
    void tick().then(() => {
      if (seguir) bajar();
      else hayNuevos = true;
    });
  });

  onMount(() => bajar());

  async function enviar(evento: SubmitEvent) {
    evento.preventDefault();
    if (enviando || texto.trim() === '') return;
    if (await onenviar(texto)) texto = '';
    selectorAbierto = false;
    await tick();
    campo?.focus();
  }

  async function enviarEmoji(boton: HTMLButtonElement, emoji: string) {
    if (enviando) return;
    await onenviar(emoji);
    await tick();
    boton.focus();
  }

  function escribir() {
    if (error) onescribir();
  }

  /** Inserta el emoji en la posición del cursor y deja el foco en el campo. */
  async function insertarEmoji(emoji: string) {
    const inicio = campo?.selectionStart ?? texto.length;
    const fin = campo?.selectionEnd ?? inicio;
    const nuevo = texto.slice(0, inicio) + emoji + texto.slice(fin);
    if (nuevo.length > LARGO_MAXIMO_MENSAJE) return;
    texto = nuevo;
    escribir();
    await tick();
    campo?.focus();
    const posicion = inicio + emoji.length;
    campo?.setSelectionRange(posicion, posicion);
  }

  function alDesplazar() {
    if (hayNuevos && alFinal()) hayNuevos = false;
  }
</script>

<div class={['chat', compacto && 'chat-compacto']} data-chat data-enviando={enviando}>
  <div class="chat-zona">
    <div
      class="chat-lista"
      role="log"
      aria-label="Mensajes del chat"
      bind:this={lista}
      onscroll={alDesplazar}
    >
      {#if mensajes.length === 0}
        <p class="chat-vacio">Todavía no hay mensajes. Escribe el primero</p>
      {/if}
      <ol class="chat-mensajes">
        {#each mensajes as mensaje (mensaje.id)}
          {@const propio = mensaje.jugadorId === jugadorId}
          {#if compacto}
            <li
              class={['chat-linea', propio && 'chat-propio']}
              data-propio={propio}
              data-jugador={mensaje.jugadorId}
            >
              <span class="chat-nombre">{mensaje.nombre}:</span>
              {mensaje.texto}
            </li>
          {:else}
            <li
              class={['chat-mensaje', propio && 'chat-propio']}
              data-propio={propio}
              data-jugador={mensaje.jugadorId}
            >
              <span class="chat-autor">{propio ? 'Tú' : mensaje.nombre}</span>
              <p
                class={[
                  'chat-texto',
                  EMOJIS.some((e) => e.emoji === mensaje.texto) && 'chat-emoji',
                ]}
              >
                {mensaje.texto}
              </p>
            </li>
          {/if}
        {/each}
      </ol>
    </div>
    {#if hayNuevos}
      <button class="chat-nuevos" type="button" onclick={bajar}>
        <span aria-hidden="true">↓</span> Mensajes nuevos
      </button>
    {/if}
  </div>

  {#if compacto}
    {#if selectorAbierto}
      <div id="chat-selector" class="chat-selector" role="group" aria-label="Emojis">
        {#each EMOJIS_SELECTOR as emoji (emoji)}
          <button
            type="button"
            class="chat-selector-emoji"
            aria-label={`Insertar ${emoji}`}
            onclick={() => insertarEmoji(emoji)}
          >
            {emoji}
          </button>
        {/each}
      </div>
    {/if}
  {:else}
    <div class="chat-emojis" role="group" aria-label="Emojis rápidos">
      {#each EMOJIS as { emoji, nombre } (emoji)}
        <button
          class="chat-emoji-boton"
          type="button"
          aria-label={nombre}
          data-emoji={emoji}
          disabled={enviando}
          onclick={(evento) => enviarEmoji(evento.currentTarget, emoji)}
          onkeydown={sinRepeticion}
        >
          <span aria-hidden="true">{emoji}</span>
        </button>
      {/each}
    </div>
  {/if}

  <form class="chat-form" onsubmit={enviar}>
    {#if compacto}
      <button
        type="button"
        class="chat-icono"
        aria-label="Emojis"
        aria-expanded={selectorAbierto}
        aria-controls="chat-selector"
        onclick={() => (selectorAbierto = !selectorAbierto)}
      >
        <span aria-hidden="true">😊</span>
      </button>
    {/if}
    <div class="campo">
      <label class="solo-lector" for="chat-texto">Escribe un mensaje</label>
      <input
        id="chat-texto"
        type="text"
        placeholder="Escribe un mensaje"
        maxlength={LARGO_MAXIMO_MENSAJE}
        autocomplete="off"
        autocapitalize="sentences"
        enterkeyhint="send"
        aria-invalid={error !== ''}
        aria-describedby={error ? 'chat-contador chat-error' : 'chat-contador'}
        bind:value={texto}
        bind:this={campo}
        oninput={escribir}
      />
    </div>
    {#if compacto}
      <button
        class="chat-icono chat-icono-enviar"
        type="submit"
        aria-label="Enviar"
        disabled={enviando || texto.trim() === ''}
      >
        <span aria-hidden="true">➤</span>
      </button>
    {:else}
      <button
        class="boton boton-primario chat-enviar"
        type="submit"
        disabled={enviando || texto.trim() === ''}
      >
        Enviar
      </button>
    {/if}
  </form>
  <p
    id="chat-contador"
    class={['chat-contador', restantes <= RESTANTES_AVISO && 'chat-contador-limite']}
    aria-hidden="true"
  >
    {texto.length}/{LARGO_MAXIMO_MENSAJE}
  </p>
  <p class="solo-lector" role="status">{avisoRestantes}</p>
  {#if error}
    <p id="chat-error" class="mensaje-error" role="alert">{error}</p>
  {/if}
</div>

<style>
  .chat {
    display: grid;
    gap: var(--espacio-3);
    min-width: 0;
  }

  .chat[data-enviando='true'] {
    cursor: progress;
  }

  .chat-zona {
    position: relative;
    min-width: 0;
    min-height: 0;
  }

  .chat-lista {
    min-height: 8rem;
    max-height: var(--alto-chat, 16rem);
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--espacio-2);
    background: var(--color-fondo);
    border: 1px solid var(--color-borde);
    border-radius: var(--radio-medio);
  }

  .chat-vacio {
    padding: var(--espacio-4);
    color: var(--color-texto-atenuado);
    font-size: var(--texto-s);
    text-align: center;
  }

  .chat-mensajes {
    display: grid;
    gap: var(--espacio-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .chat-mensaje {
    justify-self: start;
    max-width: 85%;
    min-width: 0;
    padding: var(--espacio-2) var(--espacio-3);
    background: var(--color-superficie);
    border: 1px solid var(--color-borde);
    border-radius: var(--radio-medio);
  }

  .chat-propio {
    justify-self: end;
    background: var(--color-turno-fondo);
    border-color: var(--color-turno-borde);
  }

  .chat-autor {
    display: block;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-xs);
    font-weight: 600;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .chat-texto {
    color: var(--color-texto);
    font-size: var(--texto-m);
    line-height: 1.4;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .chat-emoji {
    font-size: var(--texto-xl);
    line-height: 1.2;
  }

  .chat-nuevos {
    position: absolute;
    bottom: var(--espacio-2);
    left: 50%;
    min-height: var(--alto-control);
    padding: 0 var(--espacio-4);
    background: var(--color-primario);
    color: var(--color-sobre-primario);
    border: 2px solid var(--color-primario);
    border-radius: var(--radio-pildora);
    box-shadow: var(--sombra-banner);
    font: 600 var(--texto-s) / 1.2 var(--fuente-base);
    transform: translateX(-50%);
    cursor: pointer;
  }

  .chat-nuevos:hover {
    background: var(--color-primario-hover);
  }

  .chat-nuevos:active {
    background: var(--color-primario-activo);
    transform: translate(-50%, 1px);
  }

  .chat-emojis {
    display: flex;
    flex-wrap: wrap;
    gap: var(--espacio-1);
  }

  .chat-emoji-boton {
    flex: 1 1 var(--alto-control);
    min-width: var(--alto-control);
    min-height: var(--alto-control);
    background: var(--color-superficie);
    border: 2px solid var(--color-borde-campo);
    border-radius: var(--radio-medio);
    font-size: var(--texto-l);
    line-height: 1;
    cursor: pointer;
  }

  .chat-emoji-boton:hover:not(:disabled) {
    background: var(--color-turno-fondo);
  }

  .chat-emoji-boton:active:not(:disabled) {
    transform: translateY(1px);
  }

  .chat-emoji-boton:disabled {
    background: var(--color-deshabilitado-fondo);
    border-color: var(--color-deshabilitado-fondo);
    color: var(--color-deshabilitado-texto);
    cursor: not-allowed;
  }

  .chat-form {
    display: flex;
    align-items: flex-end;
    gap: var(--espacio-2);
  }

  .chat-form .campo {
    flex: 1 1 auto;
    min-width: 0;
  }

  .chat-enviar {
    flex: 0 0 auto;
    width: auto;
    min-width: 5.5rem;
    padding: 0 var(--espacio-4);
  }

  .chat-compacto {
    gap: var(--espacio-2);
  }

  .chat-compacto .chat-lista {
    padding: 6px 10px 4px;
    background: transparent;
    border: 0;
    border-radius: 0;
  }

  .chat-compacto .chat-mensajes {
    gap: 1px;
  }

  .chat-linea {
    justify-self: stretch;
    padding: 1px 0;
    color: var(--color-texto);
    font-size: var(--chat-fs, 0.93rem);
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .chat-nombre {
    margin-right: 4px;
    color: var(--color-primario);
    font-size: calc(var(--chat-fs, 0.93rem) * 0.9);
    font-weight: 900;
  }

  .chat-linea.chat-propio {
    background: none;
  }

  .chat-linea.chat-propio .chat-nombre {
    color: color-mix(in srgb, var(--color-avatar-azul) 55%, white);
  }

  .chat-selector {
    display: flex;
    flex-wrap: wrap;
    gap: 1px;
    max-height: 96px;
    padding: 5px;
    overflow-y: auto;
    background: var(--color-fondo);
    border: 1px solid var(--color-borde);
    border-radius: var(--radio-medio);
  }

  .chat-selector-emoji {
    min-width: 34px;
    min-height: 34px;
    padding: 3px;
    background: none;
    border: 0;
    border-radius: 5px;
    font-size: 1.05rem;
    line-height: 1;
    cursor: pointer;
  }

  .chat-selector-emoji:hover {
    background: var(--color-turno-fondo);
  }

  .chat-compacto .chat-form {
    align-items: center;
    gap: 5px;
  }

  .chat-icono {
    flex: 0 0 auto;
    min-width: 36px;
    min-height: 36px;
    padding: 3px 5px;
    background: none;
    border: 0;
    border-radius: 7px;
    color: var(--color-primario);
    font: 900 1rem / 1 var(--fuente-base);
    cursor: pointer;
  }

  .chat-icono:hover:not(:disabled) {
    background: var(--color-turno-fondo);
  }

  .chat-icono:disabled {
    color: var(--color-deshabilitado-texto);
    cursor: not-allowed;
  }

  .chat-contador {
    color: var(--color-texto-atenuado);
    font-size: var(--texto-xs);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .chat-contador-limite {
    color: var(--color-peligro-texto);
    font-weight: 700;
  }
</style>
