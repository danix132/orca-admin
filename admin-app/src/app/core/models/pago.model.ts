export type FormaPago = 'Efectivo' | 'Transferencia' | 'Depósito' | 'Tarjeta' | string;

export interface Pago {
  id: number;
  contratoId: number;
  clienteNombre: string;
  antenaSectorial: string;
  numeroAntena: string;
  monto: number;
  descuento: number;
  iva: number;
  total: number;
  mes: string;
  anio: number;
  formaPago: FormaPago;
  fechaPago: string;
  observaciones?: string;
}

export interface CrearPagoRequest {
  contratoId: number;
  mes: string;
  anio: number;
  fechaPago: string;
  formaPago: string;
  incluirIva: boolean;
  monto: number;
  descuento: number;
  observaciones?: string;
}

export interface PeriodoPago {
  mes: string;
  anio: number;
}

export interface FiltroPago {
  fechaInicio?: string;
  fechaFin?: string;
  nombre?: string;
  clienteId?: number;
  mes?: string;
  anio?: number;
}
