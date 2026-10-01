import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { DashboardResumen } from '../models/dashboard.model';

const API_URL = 'http://localhost:3000/api/data/dashboard/resumen';

const EMPTY_RESUMEN: DashboardResumen = {
  clientesConContrato: 0,
  clientesActivos: 0,
  clientesSuspendidos: 0,
  pendientesPago: 0,
  pendientesFotografia: 0,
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

  getResumen(): Observable<DashboardResumen> {
    return this.http.get<any>(API_URL).pipe(
      catchError(err => {
        console.error('Error fetching dashboard resumen:', err);
        return of(EMPTY_RESUMEN);
      })
    );
  }
}

