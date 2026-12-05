export interface DashboardResumen {
  clientesConContrato: number;
  clientesActivos: number;
  clientesSuspendidos: number;
  pendientesPago: number;
  pendientesFotografia: number;
  alCorriente: number;
  atraso1Mes: number;
  atraso2Meses: number;
  atraso3Meses: number;
  montoDia: number;
  descuentoDia: number;
  ivaDia: number;
  totalNetoDia: number;
}

export interface DashboardMapaCliente {
  /** Un cliente con varios contratos aparece una vez por cada contrato con ubicación. */
  contratoId?: number;
  clienteId: number;
  clienteNombre: string;
  latitud: number;
  longitud: number;
  torreId: number;
  torreNombre: string;
}

export interface KpiCard {
  titulo: string;
  valor: number | string;
  icono: string;
  color: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'purple';
  subtitulo?: string;
  link?: string;
  prefijo?: string;
}
