export type StatusContrato = 'Activo' | 'Suspendido' | 'Cancelado';

export interface Contrato {
  id: number;
  clienteId: number;
  clienteNombre: string;
  servicioId: number;
  servicioNombre: string;
  precio: number;
  sectorialId: number;
  antenaId?: number;
  antenaNombre?: string;
  sectorialNombre?: string;
  antenaSectorial?: string;
  numeroAntena?: string;
  numeroContrato?: string;
  inicioContrato?: string;
  fechaInicio?: string;
  finContrato?: string | null;
  diaCobro?: number;
  observaciones?: string;
  status: StatusContrato;
}

export interface CrearContratoRequest {
  clienteId: number;
  servicioId: number;
  antenaId: number;
  sectorialId: number;
  diaCobro: number;
  fechaInicio: string;
  fechaFin?: string;
  precio: number;
  status: string;
  observaciones?: string;
}

export interface FiltroContrato {
  fechaInicio?: string;
  fechaFin?: string;
  clienteId?: number;
  servicioId?: number;
  status?: string;
}
