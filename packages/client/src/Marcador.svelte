<script lang="ts">
  import { CONTRATOS, type VistaPublica } from '@cacarioca/shared';
  import { textoContrato } from './textos.js';

  let { vista }: { vista: VistaPublica } = $props();

  function puntos(ronda: number, jugadorId: string): string {
    const resultado = vista.resultados.find((r) => r.ronda === ronda);
    const valor = resultado?.puntos.find((p) => p.jugadorId === jugadorId)?.puntos;
    if (valor === undefined) return '—';
    return resultado?.ganadorId === jugadorId ? `${valor} ★` : String(valor);
  }
</script>

<div class="marcador-contenedor">
  <table class="marcador">
    <caption class="solo-lector">Puntos por ronda; ★ marca a quien ganó la ronda</caption>
    <thead>
      <tr>
        <th scope="col">Ronda</th>
        {#each vista.jugadores as jugador (jugador.id)}
          <th scope="col">{jugador.nombre}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each CONTRATOS as contrato, i (i)}
        <tr class={[i + 1 === vista.ronda && 'marcador-actual']}>
          <th scope="row">
            {i + 1}<span class="marcador-contrato">{textoContrato(contrato)}</span>
          </th>
          {#each vista.jugadores as jugador (jugador.id)}
            <td>{puntos(i + 1, jugador.id)}</td>
          {/each}
        </tr>
      {/each}
    </tbody>
    <tfoot>
      <tr>
        <th scope="row">Total</th>
        {#each vista.jugadores as jugador (jugador.id)}
          <td>{jugador.puntos}</td>
        {/each}
      </tr>
    </tfoot>
  </table>
</div>

<style>
  .marcador-contenedor {
    max-width: 100%;
    overflow-x: auto;
  }

  .marcador {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--texto-s);
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: var(--espacio-1) var(--espacio-2);
    border-bottom: 1px solid var(--borde-translucido);
    text-align: center;
  }

  thead th {
    overflow-wrap: anywhere;
  }

  tbody th,
  tfoot th {
    text-align: left;
  }

  .marcador-contrato {
    display: block;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-xs);
    font-weight: 400;
  }

  .marcador-actual {
    background: var(--relleno-suave);
  }

  tfoot td,
  tfoot th {
    font-weight: 900;
    border-bottom: 0;
  }
</style>
