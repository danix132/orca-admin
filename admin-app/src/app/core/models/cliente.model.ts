export interface Cliente {
  id: number;
  nombre: string;
  apellidos: string;
  direccion: string;
  referencia?: string;
  comunidad: string;
  telefono?: string;
  ineFrenteUrl?: string;
  ineReversoUrl?: string;
  reciboUrl?: string;
  fotoCasaUrl?: string;
  latitud?: number;
  longitud?: number;
  esCliente: boolean;
  activo: boolean;
  tieneContrato: boolean;
  tipo: 'Cliente';
}

export interface CrearClienteRequest {
  nombre: string;
  apellidos: string;
  direccion: string;
  referencia?: string;
  comunidad: string;
  telefono?: string;
  esCliente: boolean;
  activo: boolean;
}
