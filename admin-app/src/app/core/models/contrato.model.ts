export type StatusContrato = 'Activo' | 'Suspendido' | 'Cancelado';
export const DIA_COBRO = 5;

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
  status: StatusContrato;
  /** IP del cliente en la antena a la que pertenece; servirá para manejar los cortes. */
  ip?: string;
  ineFrenteUrl?: string;
  ineReversoUrl?: string;
  reciboUrl?: string;
  fotoCasaUrl?: string;
  latitud?: number;
  longitud?: number;
  /** Nota para ubicar la casa, p. ej. "casa azul junto a la tienda". */
  referencia?: string;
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
  ip?: string;
  ineFrenteUrl?: string;
  ineReversoUrl?: string;
  reciboUrl?: string;
  fotoCasaUrl?: string;
  /** Cadena vacía borra la ubicación guardada. */
  latitud?: number | '';
  longitud?: number | '';
  referencia?: string;
}

export type TipoArchivoContrato = 'foto-casa' | 'recibo-luz' | 'ine-frente' | 'ine-reverso';

export interface FiltroContrato {
  fechaInicio?: string;
  fechaFin?: string;
  clienteId?: number;
  servicioId?: number;
  status?: string;
}
