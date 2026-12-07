import { io } from 'socket.io-client';
import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { reconectarAlVolver } from './conexion.js';
import { codigoDeInvitacion } from './invitacion.js';
import { EstadoSala, type SocketSala } from './sala.svelte.js';

const contenedor = document.getElementById('app');
if (!contenedor) throw new Error('No existe el contenedor #app');

const socket: SocketSala = io();
reconectarAlVolver(socket);

export default mount(App, {
  target: contenedor,
  props: { estado: new EstadoSala(socket, codigoDeInvitacion()) },
});
