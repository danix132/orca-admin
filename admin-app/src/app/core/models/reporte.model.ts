export interface ReportePagoCliente {
  clienteId: number;
  clienteNombre: string;
  rfc?: string;
  contratos: number;
  totalPagos: number;
  totalPagado: number;
  adeudo: number;
  antenaSectorial?: string;
}

export interface CorteCliente {
  contratoId: number;
  clienteId: number;
  clienteNombre: string;
  comunidad: string;
  direccion: string;
  referencia?: string;
  telefono: string;
  numeroContrato: string;
  numeroAntena: string;
  sectorialId: number;
  torreId?: number;
  torreNombre: string;
  sectorialNombre?: string;
  antenaSectorial: string;
  servicio: string;
  mensualidad: number;
  mesesAtraso: number;
  mesesPendientes: string[];
  adeudo: number;
}

export interface ReporteIngresoMes {
  mes: string;
  anio: number;
  totalPagos: number;
  ingresosBrutos: number;
  iva: number;
  ingresosNetos: number;
  ingresosPorForma: Record<string, number>;
}

export interface FiltroReportePagos {
  mes?: string;
  anio?: number;
  estatus?: string;
  antenaId?: number;
  sectorialId?: number;
  formaPago?: string;
}

export interface FiltroReporteIngresos {
  mes?: string;
  anio?: number;
  formaPago?: string;
}

export interface ResumenReportePagos {
  totalClientes: number;
  totalRecaudado: number;
  totalAdeudos: number;
  clientesConAdeudo: number;
}

export interface ResumenReporteIngresos {
  ingresosBrutos: number;
  totalAnual: number;
  totalIva: number;
  totalPagos: number;
  promedioPorMes: number;
  ingresosPorForma: Record<string, number>;
}
