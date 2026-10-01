import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { delay } from 'rxjs/operators';
import { ReportePagoCliente, ReporteIngresoMes, FiltroReportePagos, FiltroReporteIngresos, ResumenReportePagos, ResumenReporteIngresos } from '../models/reporte.model';

const MOCK_PAGOS_CLIENTES: ReportePagoCliente[] = [
  { clienteId: 1, clienteNombre: 'Juan Martínez López', rfc: 'MALJ850101', contratos: 1, totalPagos: 12, totalPagado: 4162.08, adeudo: 0 },
  { clienteId: 2, clienteNombre: 'María García Torres', rfc: 'GATM900215', contratos: 2, totalPagos: 10, totalPagado: 3990, adeudo: 399 },
  { clienteId: 3, clienteNombre: 'Ana López Sánchez', rfc: 'LOSA880730', contratos: 1, totalPagos: 11, totalPagado: 5489, adeudo: 0 },
  { clienteId: 4, clienteNombre: 'Roberto Díaz Fuentes', rfc: 'DIFR750520', contratos: 1, totalPagos: 8, totalPagado: 2392, adeudo: 598 },
  { clienteId: 5, clienteNombre: 'Luis Torres Mendoza', rfc: 'TOML920310', contratos: 1, totalPagos: 9, totalPagado: 3591, adeudo: 0 },
];

const MOCK_INGRESOS_MES: ReporteIngresoMes[] = [
  { mes: 'Enero',    anio: 2025, totalPagos: 42, ingresosBrutos: 14500, iva: 2320, ingresosNetos: 12180 },
  { mes: 'Febrero',  anio: 2025, totalPagos: 40, ingresosBrutos: 14100, iva: 2256, ingresosNetos: 11844 },
  { mes: 'Marzo',    anio: 2025, totalPagos: 45, ingresosBrutos: 15800, iva: 2528, ingresosNetos: 13272 },
  { mes: 'Abril',    anio: 2025, totalPagos: 38, ingresosBrutos: 13200, iva: 2112, ingresosNetos: 11088 },
  { mes: 'Mayo',     anio: 2025, totalPagos: 44, ingresosBrutos: 15400, iva: 2464, ingresosNetos: 12936 },
  { mes: 'Junio',    anio: 2025, totalPagos: 41, ingresosBrutos: 14300, iva: 2288, ingresosNetos: 12012 },
];

@Injectable({ providedIn: 'root' })
export class ReportesService {
  getPagosPorCliente(filtro?: FiltroReportePagos): Observable<{ data: ReportePagoCliente[]; resumen: ResumenReportePagos }> {
    const data = [...MOCK_PAGOS_CLIENTES];
    const resumen: ResumenReportePagos = {
      totalClientes: data.length,
      totalRecaudado: data.reduce((s, d) => s + d.totalPagado, 0),
      totalAdeudos: data.reduce((s, d) => s + d.adeudo, 0),
      clientesConAdeudo: data.filter(d => d.adeudo > 0).length,
    };
    return of({ data, resumen }).pipe(delay(500));
  }

  getIngresosPorMes(filtro?: FiltroReporteIngresos): Observable<{ data: ReporteIngresoMes[]; resumen: ResumenReporteIngresos }> {
    let data = [...MOCK_INGRESOS_MES];
    if (filtro?.anio) data = data.filter(d => d.anio === Number(filtro.anio));
    const totalAnual = data.reduce((s, d) => s + d.ingresosNetos, 0);
    const totalIva = data.reduce((s, d) => s + d.iva, 0);
    const totalPagos = data.reduce((s, d) => s + d.totalPagos, 0);
    const resumen: ResumenReporteIngresos = {
      totalAnual,
      totalIva,
      totalPagos,
      promedioPorMes: data.length > 0 ? totalAnual / data.length : 0,
    };
    return of({ data, resumen }).pipe(delay(500));
  }
}

