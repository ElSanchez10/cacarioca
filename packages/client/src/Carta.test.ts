import type { Carta as TipoCarta, Numero, Palo } from '@cacarioca/shared';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Carta from './Carta.svelte';

const PALOS: [Palo, string, string][] = [
  ['picas', 'picas', '♠'],
  ['corazones', 'corazones', '♥'],
  ['diamantes', 'diamantes', '♦'],
  ['treboles', 'tréboles', '♣'],
];
const RANGOS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

describe('Carta', () => {
  it('cada una de las 52 cartas muestra su número y palo con su nombre accesible', () => {
    for (const [palo, nombrePalo, simbolo] of PALOS) {
      for (const [i, rango] of RANGOS.entries()) {
        const numero = (i + 1) as Numero;
        const { unmount } = render(Carta, {
          carta: { id: `${palo}-${numero}`, tipo: 'normal', palo, numero },
        });
        const nombre = `${numero === 1 ? 'As' : rango} de ${nombrePalo}`;
        const imagen = screen.getByRole('img', { name: nombre });

        expect(imagen.textContent).toContain(rango);
        expect(imagen.textContent).toContain(simbolo);
        expect(imagen.classList.contains('carta-roja')).toBe(
          palo === 'corazones' || palo === 'diamantes',
        );
        unmount();
      }
    }
  });

  it('el comodín se reconoce por su nombre, su retrato y su índice', () => {
    render(Carta, { carta: { id: 'comodin-1', tipo: 'comodin' } });
    const comodin = screen.getByRole('img', { name: 'Comodín' });
    expect(comodin.querySelector('.retrato img')).not.toBeNull();
    expect(comodin.textContent).toContain('★');
  });

  it('sin carta dibuja el dorso de Carioca', () => {
    render(Carta, { carta: null, mini: true });
    const dorso = screen.getByRole('img', { name: 'Carta boca abajo' });
    expect(dorso.classList.contains('carta-dorso')).toBe(true);
    expect(dorso.textContent).toContain('C');
  });

  it('como botón, marca la selección sin depender del color y avisa al activarse', async () => {
    const onactivar = vi.fn();
    const carta: TipoCarta = { id: 'picas-7-1', tipo: 'normal', palo: 'picas', numero: 7 };
    render(Carta, { carta, seleccionada: true, onactivar });
    const boton = screen.getByRole('button', { name: '7 de picas', pressed: true });

    expect(boton.textContent).toContain('✓');
    await fireEvent.click(boton);
    expect(onactivar).toHaveBeenCalledOnce();
  });

  it('marca dónde cabe con un signo y se deshabilita si no está disponible', () => {
    const carta: TipoCarta = { id: 'picas-7-1', tipo: 'normal', palo: 'picas', numero: 7 };
    render(Carta, { carta, cabe: true, apagada: true, deshabilitada: true, onactivar: () => {} });
    const boton = screen.getByRole('button', { name: '7 de picas' });

    expect(boton.textContent).toContain('+');
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    expect(boton.classList.contains('carta-apagada')).toBe(true);
  });
});
