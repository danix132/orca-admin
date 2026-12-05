import { Injectable, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of, BehaviorSubject, ReplaySubject } from 'rxjs';
import { delay, map, switchMap, catchError, tap } from 'rxjs/operators';
import { Pago, CrearPagoRequest, FiltroPago, PeriodoPago } from '../models/pago.model';
import { nextNumericId, readStoredJson, writeStoredJson } from './storage.util';

const STORAGE_KEY = 'payments';
const API_URL = '/api/data/pagos';
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function normalizeMesPago(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return 'Enero';

  const asNumber = Number(raw);
  if (Number.isFinite(asNumber) && asNumber >= 1 && asNumber <= 12) {
    return MESES[asNumber - 1];
  }

  const idx = MESES.findIndex((m) => m.toLowerCase() === raw.toLowerCase());
  return idx >= 0 ? MESES[idx] : raw;
}

function normalizeFormaPago(payWay: unknown): any {
  const code = String(payWay ?? '').trim().toUpperCase();
  switch(code) {
    case 'E': return 'Efectivo';
    case 'T': return 'Transferencia';
    case 'D': return 'Depósito';
    case 'C': return 'Tarjeta';
    default: return code || 'Efectivo';
  }
}

  // Mapeo de campos SQL a modelo Angular
function mapPaymentFromSQL(raw: any): Pago {
  // Construir nombre del cliente desde first_name y last_name
  const clienteNombre = (raw.first_name || raw.last_name) ?
    `${raw.first_name || ''} ${raw.last_name || ''}`.trim() :
    `Cliente ${raw.contract_id}`;
  
  // Usar el nuevo campo antena_sectorial_nombre
  const antenaSectorial = raw.antena_sectorial_nombre || 'Sin Asignar';
  
  const numeroAntena = raw.antenna_no || `A-${raw.contract_id}`;
  
  // Combinar fecha y hora para un timestamp completo
  const fechaPago = (raw.date_payment && raw.time_payment) 
    ? `${String(raw.date_payment).substring(0, 10)}T${raw.time_payment}`
    : new Date().toISOString();

  return {
    id: Number(raw.id),
    contratoId: Number(raw.contract_id),
    clienteNombre,
    antenaSectorial,
    numeroAntena,
    monto: Number(raw.amount) || 0,
    descuento: Number(raw.discount) || 0,
    iva: raw.require_tax ? Math.round((Number(raw.amount) - Number(raw.discount)) * 0.16 * 100) / 100 : 0,
    total: Number(raw.amount) - Number(raw.discount) + (raw.require_tax ? Math.round((Number(raw.amount) - Number(raw.discount)) * 0.16 * 100) / 100 : 0),
    mes: normalizeMesPago(raw.month_payment),
    anio: Number(raw.year_payment),
    formaPago: normalizeFormaPago(raw.pay_way),
    fechaPago,
    observaciones: raw.observation,
  };
}

@Injectable({ providedIn: 'root' })
export class PagosService {
  private data = signal<Pago[]>([]);
  private nextId = 1;
  private changes = new BehaviorSubject<Pago[]>([]);
  private ready$ = new ReplaySubject<void>(1);
  private loaded = false;

  constructor(private http: HttpClient) {
    void this.syncFromBackend();
  }

  private sortByFechaDesc(list: Pago[]): Pago[] {
    return [...list].sort((a, b) => {
      // Comparar fecha y hora completa en formato ISO 8601
      const fa = a.fechaPago || '';
      const fb = b.fechaPago || '';
      // Ordenar de forma descendente (más reciente primero)
      const dateDiff = fb.localeCompare(fa);
      if (dateDiff !== 0) {
        return dateDiff;
      }
      // Si tienen la misma fecha y hora, desempatar por ID (más reciente/alto primero)
      return b.id - a.id;
    });
  }

  getAll(): Observable<Pago[]> {
    return this.refreshFromBackend();
  }

  getById(id: number): Observable<Pago | undefined> {
    return of(this.data().find(p => p.id === id)).pipe(delay(200));
  }

  filter(filtro: FiltroPago): Observable<Pago[]> {
    let params = new HttpParams().set('_refresh', Date.now().toString());
    for (const [key, value] of Object.entries(filtro)) {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return this.http.get<any[]>(API_URL, { params }).pipe(
      map(remote => (remote || []).map(mapPaymentFromSQL))
    );
  }

  create(req: CrearPagoRequest): Observable<Pago> {
    return this.http.post<{ id: number }>(API_URL, req).pipe(
      switchMap(({ id }) => this.refreshFromBackend().pipe(
        map(payments => payments.find(payment => payment.id === id)!)
      ))
    );
  }

  createMany(requests: CrearPagoRequest[]): Observable<Pago[]> {
    return this.http.post<{ ids: number[] }>(`${API_URL}/lote`, { pagos: requests }).pipe(
      switchMap(({ ids }) => this.refreshFromBackend().pipe(
        map(payments => ids.map(id => {
          const payment = payments.find(item => item.id === id);
          if (!payment) throw new Error(`No se encontró el pago registrado ${id}.`);
          return payment;
        }))
      ))
    );
  }

  getPeriodosPendientes(contratoId: number): Observable<PeriodoPago[]> {
    return this.http.get<{ periodosPendientes: PeriodoPago[] }>(`${API_URL}/contratos/${contratoId}/periodos-pendientes`)
      .pipe(map(response => response.periodosPendientes));
  }

  update(id: number, req: Partial<Pago>): Observable<Pago> {
    return this.http.put(`${API_URL}/${id}`, req).pipe(
      switchMap(() => this.refreshFromBackend().pipe(
        map(payments => payments.find(payment => payment.id === id)!)
      ))
    );
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${API_URL}/${id}`).pipe(tap(() => {
      this.data.update(list => list.filter(payment => payment.id !== id));
      this.persist();
    }));
  }

  private persist(): void {
    writeStoredJson(STORAGE_KEY, this.data());
    this.changes.next(this.data());
  }

  private refreshFromBackend(): Observable<Pago[]> {
    const params = new HttpParams().set('_refresh', Date.now().toString());
    return this.http.get<any[]>(API_URL, { params }).pipe(
      map(remote => this.sortByFechaDesc((remote || [])
        .filter((item): item is Record<string, any> => item != null)
        .map(item => mapPaymentFromSQL(item)))),
      tap(payments => {
        this.data.set(payments);
        this.nextId = nextNumericId(payments);
        this.loaded = true;
        this.persist();
        this.ready$.next();
      })
    );
  }

  private async syncFromBackend(): Promise<void> {
    try {
      this.refreshFromBackend()
        .pipe(catchError(err => {
          console.error('Error sincronizando pagos desde backend:', err);
          alert('Error conectando con la base de datos de pagos. Revisa la consola o asegúrate de que el backend esté conectado a Aiven.');
          this.loaded = true;
          this.ready$.next();
          return of([]);
        }))
        .subscribe();
    } catch (err) {
      console.error('Error en syncFromBackend:', err);
      this.loaded = true;
      this.ready$.next();
    }
  }
}
