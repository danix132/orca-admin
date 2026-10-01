import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, BehaviorSubject, ReplaySubject } from 'rxjs';
import { delay, map, switchMap, catchError, tap } from 'rxjs/operators';
import { Pago, CrearPagoRequest, FiltroPago } from '../models/pago.model';
import { nextNumericId, readStoredJson, writeStoredJson } from './storage.util';

const STORAGE_KEY = 'payments';
const API_URL = 'http://localhost:3000/api/data/pagos';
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
    if (this.loaded) {
      return of(this.data());
    }
    return this.ready$.pipe(switchMap(() => of(this.data())));
  }

  getById(id: number): Observable<Pago | undefined> {
    return of(this.data().find(p => p.id === id)).pipe(delay(200));
  }

  filter(filtro: FiltroPago): Observable<Pago[]> {
    let result = this.data();
    if (filtro.mes) result = result.filter(p => p.mes === filtro.mes);
    if (filtro.anio) result = result.filter(p => p.anio === filtro.anio);
    if (filtro.clienteId) result = result.filter(p => p.contratoId === filtro.clienteId);
    return of(result).pipe(delay(300));
  }

  create(req: CrearPagoRequest): Observable<Pago> {
    const contratoId = Number((req as any).contratoId) || 0;
    const iva = req.incluirIva ? Math.round((req.monto - req.descuento) * 0.16 * 100) / 100 : 0;
    const total = Math.round((req.monto - req.descuento + iva) * 100) / 100;
    
    const nuevo: Pago = {
      id: this.nextId++,
      contratoId,
      clienteNombre: `Cliente ${contratoId}`,
      antenaSectorial: 'Antena - Sectorial',
      numeroAntena: `A-${contratoId}`,
      monto: req.monto,
      descuento: req.descuento,
      iva,
      total,
      mes: req.mes,
      anio: req.anio,
      formaPago: req.formaPago as Pago['formaPago'],
      fechaPago: req.fechaPago,
      observaciones: req.observaciones,
    };
    
    this.data.update(list => this.sortByFechaDesc([...list, nuevo]));
    this.persist();
    return of(nuevo);
  }

  update(id: number, req: Partial<Pago>): Observable<Pago> {
    this.data.update(list => this.sortByFechaDesc(list.map(p => p.id === id ? { ...p, ...req } : p)));
    this.persist();
    return of(this.data().find(p => p.id === id)!).pipe(delay(300));
  }

  delete(id: number): Observable<void> {
    this.data.update(list => list.filter(p => p.id !== id));
    this.persist();
    return of(undefined).pipe(delay(300));
  }

  private persist(): void {
    writeStoredJson(STORAGE_KEY, this.data());
    this.changes.next(this.data());
  }

  private async syncFromBackend(): Promise<void> {
    try {
      this.http.get<any[]>(API_URL)
        .pipe(
          tap(remote => {
            if (remote && remote.length > 0) {
              // Mapear los datos del SQL al modelo Angular
              const mapped = remote
                .filter((item): item is Record<string, any> => item != null)
                .map(item => mapPaymentFromSQL(item));

              this.data.set(this.sortByFechaDesc(mapped));
              this.loaded = true;
              this.ready$.next();
            }
          }),
          catchError(err => {
            console.error('Error sincronizando pagos desde backend:', err);
            // Mostrar error para no enmascarar fallos de base de datos
            alert('Error conectando con la base de datos de pagos. Revisa la consola o asegúrate de que el backend esté conectado a Aiven.');
            this.loaded = true;
            this.ready$.next();
            return of([]);
          })
        )
        .subscribe();
    } catch (err) {
      console.error('Error en syncFromBackend:', err);
      this.loaded = true;
      this.ready$.next();
    }
  }
}
