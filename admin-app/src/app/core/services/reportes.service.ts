import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { CorteCliente, ReportePagoCliente, ReporteIngresoMes, FiltroReportePagos, FiltroReporteIngresos, ResumenReportePagos, ResumenReporteIngresos } from '../models/reporte.model';

@Injectable({ providedIn: 'root' })
export class ReportesService {
  constructor(private readonly http: HttpClient) {}

  getPagosPorCliente(filtro: FiltroReportePagos): Observable<{ data: ReportePagoCliente[]; resumen: ResumenReportePagos }> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filtro)) {
      if (value !== undefined && value !== '') params = params.set(key, String(value));
    }
    return this.http.get<{ data: ReportePagoCliente[]; resumen: ResumenReportePagos }>('/api/data/reportes/pagos-clientes', { params });
  }

  getClientesCorte(): Observable<{ data: CorteCliente[] }> {
    return this.http.get<{ data: CorteCliente[] }>('/api/data/reportes/corte-clientes');
  }

  getOrdenCorteClientes(): Observable<{ ordenSectoriales: number[] }> {
    return this.http.get<{ ordenSectoriales: number[] }>('/api/data/reportes/corte-clientes/orden');
  }

  guardarOrdenCorteClientes(ordenSectoriales: number[]): Observable<{ success: boolean; ordenSectoriales: number[] }> {
    return this.http.put<{ success: boolean; ordenSectoriales: number[] }>(
      '/api/data/reportes/corte-clientes/orden',
      { ordenSectoriales }
    );
  }

  getIngresosPorMes(filtro: FiltroReporteIngresos): Observable<{ data: ReporteIngresoMes[]; resumen: ResumenReporteIngresos }> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filtro)) {
      if (value !== undefined && value !== '') params = params.set(key, String(value));
    }
    return this.http.get<{ data: ReporteIngresoMes[]; resumen: ResumenReporteIngresos }>('/api/data/reportes/ingresos-mes', {
      params,
    });
  }
}

