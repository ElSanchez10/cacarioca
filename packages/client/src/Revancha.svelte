<script lang="ts">
  import { sinRepeticion } from './teclado.js';

  let {
    listos,
    total,
    yaAcepte,
    enviando,
    error,
    onaceptar,
    etiqueta = 'Jugar otra vez',
  }: {
    listos: number;
    total: number;
    yaAcepte: boolean;
    enviando: boolean;
    error: string;
    onaceptar: () => void;
    etiqueta?: string;
  } = $props();

  function aceptar() {
    if (yaAcepte || enviando) return;
    onaceptar();
  }
</script>

<div class="revancha" data-revancha data-ya-acepte={yaAcepte}>
  <p class="revancha-progreso" role="status" aria-live="polite" aria-atomic="true">
    Listos: {listos} de {total}
  </p>
  <button
    class={['boton', 'boton-primario', (yaAcepte || enviando) && 'revancha-esperando']}
    type="button"
    aria-disabled={yaAcepte || enviando}
    aria-describedby={error ? 'error-revancha' : undefined}
    onclick={aceptar}
    onkeydown={sinRepeticion}
  >
    {yaAcepte ? 'Esperando a los demás…' : etiqueta}
  </button>
  {#if error}
    <p id="error-revancha" class="mensaje-error" role="alert">{error}</p>
  {/if}
</div>

<style>
  .revancha {
    display: grid;
    gap: var(--espacio-3);
  }

  .revancha-progreso {
    color: var(--color-texto-atenuado);
    font-size: var(--texto-s);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .boton.revancha-esperando,
  .boton.revancha-esperando:hover {
    background: var(--color-deshabilitado-fondo);
    border-color: var(--color-deshabilitado-fondo);
    color: var(--color-texto-atenuado);
    cursor: not-allowed;
  }
</style>
