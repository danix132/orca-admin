export interface ReportePagoCliente {
  clienteId: number;
  clienteNombre: string;
  rfc?: string;
  contratos: number;
  totalPagos: number;
  totalPagado: number;
  adeudo: number;
}

export interface ReporteIngresoMes {
  mes: string;
  anio: number;
  totalPagos: number;
  ingresosBrutos: number;
  iva: number;
  ingresosNetos: number;
}

export interface FiltroReportePagos {
  mes?: string;
  anio?: number;
  estatus?: string;
  antenaId?: number;
  formaPago?: string;
}

export interface FiltroReporteIngresos {
  mes?: string;
  anio?: number;
}

export interface ResumenReportePagos {
  totalClientes: number;
  totalRecaudado: number;
  totalAdeudos: number;
  clientesConAdeudo: number;
}

export interface ResumenReporteIngresos {
  totalAnual: number;
  totalIva: number;
  totalPagos: number;
  promedioPorMes: number;
}
