/** Evita que Enter o Espacio mantenidos activen el botón una y otra vez. */
export function sinRepeticion(evento: KeyboardEvent): void {
  if (evento.repeat && (evento.key === 'Enter' || evento.key === ' ')) evento.preventDefault();
}
