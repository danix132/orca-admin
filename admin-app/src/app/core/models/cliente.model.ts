export interface Cliente {
  id: number;
  nombre: string;
  apellidos: string;
  direccion: string;
  comunidad: string;
  telefono?: string;
  esCliente: boolean;
  activo: boolean;
  tieneContrato: boolean;
  tipo: 'Cliente';
}

export interface CrearClienteRequest {
  nombre: string;
  apellidos: string;
  direccion: string;
  comunidad: string;
  telefono?: string;
  esCliente: boolean;
  activo: boolean;
}
