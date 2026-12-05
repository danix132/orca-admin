import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { DashboardMapaCliente, DashboardResumen } from '../models/dashboard.model';

const API_URL = '/api/data/dashboard/resumen';
const API_BASE_URL = '/api/data/dashboard';

const EMPTY_RESUMEN: DashboardResumen = {
  clientesConContrato: 0,
  clientesActivos: 0,
  clientesSuspendidos: 0,
  pendientesPago: 0,
  pendientesFotografia: 0,
  alCorriente: 0,
  atraso1Mes: 0,
  atraso2Meses: 0,
  atraso3Meses: 0,
  montoDia: 0,
  descuentoDia: 0,
  ivaDia: 0,
  totalNetoDia: 0,
};

@Injectable({ providedIn: 'root' })
export class DashboardService {
  constructor(private http: HttpClient) { }

  getResumen(fecha: string): Observable<DashboardResumen> {
    return this.http.get<any>(API_URL, { params: { fecha } }).pipe(
      catchError(err => {
        console.error('Error fetching dashboard resumen:', err);
        return of(EMPTY_RESUMEN);
      })
    );
  }

  getClientesMapa(): Observable<DashboardMapaCliente[]> {
    return this.http.get<{ data: DashboardMapaCliente[] }>(`${API_BASE_URL}/clientes-mapa`).pipe(
      map(response => response.data || []),
    );
  }

  getClientesAtraso(nivel: string): Observable<number[]> {
    return this.http.get<{ clienteIds: number[] }>(`${API_BASE_URL}/clientes-atraso`, { params: { nivel } }).pipe(
      map(response => response.clienteIds || []),
    );
  }
}

