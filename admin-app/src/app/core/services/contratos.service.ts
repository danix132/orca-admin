import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, BehaviorSubject, ReplaySubject } from 'rxjs';
import { delay, switchMap, catchError, tap } from 'rxjs/operators';
import { Contrato, FiltroContrato, CrearContratoRequest } from '../models/contrato.model';
import { readStoredJson, writeStoredJson } from './storage.util';

const STORAGE_KEY = 'contracts';
const API_URL = '/api/data/contratos';

function mapContractFromSQL(raw: any): Contrato {
  const clienteId = Number(raw.customer_id);
  const servicioId = Number(raw.service_id);
  const antenaId = Number(raw.antenna_id);
  const sectorialId = Number(raw.sectorial_id);

  // Construir nombres desde los campos que trae el backend enriquecido
  const clienteNombre = raw.customer_name ? 
    `${raw.customer_name} ${raw.customer_lastname || ''}`.trim() : 
    `Cliente #${clienteId}`;
  
  const servicioNombre = raw.service_name || `Servicio #${servicioId}`;
  
  const antenaNombre = raw.antenna_name || `Antena ${antenaId}`;
  const sectorialNombre = raw.sectorial_name || `Sectorial ${sectorialId}`;
  const antenaSectorial = `${antenaNombre} - ${sectorialNombre}`;
  const numeroAntena = raw.antenna_numero ? `A-${raw.antenna_numero}` : `A-${antenaId}`;

  return {
    id: Number(raw.id),
    clienteId,
    clienteNombre,
    servicioId,
    servicioNombre,
    precio: Number(raw.service_price) || 0,
    sectorialId,
    antenaId,
    antenaNombre,
    sectorialNombre,
    antenaSectorial,
    numeroAntena,
    numeroContrato: `C-${raw.id}`,
    fechaInicio: raw.date_initial,
    inicioContrato: raw.date_initial,
    finContrato: raw.date_end || null,
    diaCobro: raw.date_initial ? parseInt(String(raw.date_initial).substring(8, 10), 10) : 1,
    observaciones: undefined,
    status: (() => {
      const s = raw.status;
      type SC = import('../models/contrato.model').StatusContrato;
      let out: SC = 'Activo';
      if (s === null || s === undefined) return out;
      const n = Number(s as any);
      if (Number.isFinite(n)) {
        if (n === 1) out = 'Activo';
        else if (n === 0 || n === 2) out = 'Suspendido';
        else if (n === 3) out = 'Cancelado';
        return out;
      }
      const sStr = String(s).trim().toLowerCase();
      if (sStr === 'activo' || sStr === '1') out = 'Activo';
      else if (sStr === 'suspendido' || sStr === '2' || sStr === '0') out = 'Suspendido';
      else if (sStr === 'cancelado' || sStr === '3') out = 'Cancelado';
      return out;
    })(),
  };
}

@Injectable({ providedIn: 'root' })
export class ContratosService {
  private data = signal<Contrato[]>([]);
  private nextId = 1;
  private changes = new BehaviorSubject<Contrato[]>([]);
  private ready$ = new ReplaySubject<void>(1);
  private loaded = false;

  constructor(private http: HttpClient) {
    void this.syncFromBackend();
  }

  getAll(): Observable<Contrato[]> {
    if (this.loaded) {
      return of(this.data());
    }
    return this.ready$.pipe(switchMap(() => of(this.data())));
  }

  getById(id: number): Observable<Contrato | undefined> {
    return of(this.data().find(c => c.id === id)).pipe(delay(200));
  }

  filter(filtro: FiltroContrato): Observable<Contrato[]> {
    let result = this.data();
    if (filtro.clienteId) result = result.filter(c => c.clienteId === filtro.clienteId);
    if (filtro.servicioId) result = result.filter(c => c.servicioId === filtro.servicioId);
    if (filtro.status) result = result.filter(c => c.status === filtro.status);
    return of(result).pipe(delay(300));
  }

  create(req: CrearContratoRequest): Observable<Contrato> {
    return this.http.post<any>(API_URL, req).pipe(
      delay(300),
      switchMap(() => {
        // Recargar la lista desde el backend para tener los nombres de cliente/servicio/antena
        this.loaded = false;
        void this.syncFromBackend();
        return this.ready$.pipe(switchMap(() => of(this.data()[0])));
      })
    );
  }

  update(id: number, req: Partial<Contrato>): Observable<Contrato> {
    return this.http.put<any>(`${API_URL}/${id}`, req).pipe(
      delay(300),
      switchMap(() => {
        this.loaded = false;
        void this.syncFromBackend();
        return this.ready$.pipe(switchMap(() => of(this.data().find(c => c.id === id)!)));
      })
    );
  }

  assignNetwork(id: number, antennaId: number, sectorialId: number): Observable<void> {
    return this.http.put<void>(`${API_URL}/${id}/asignacion-red`, { antennaId, sectorialId }).pipe(tap(() => {
      this.data.update(contracts => contracts.map(contract => contract.id === id
        ? { ...contract, antennaId, sectorialId }
        : contract));
      this.persist();
    }));
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${API_URL}/${id}`).pipe(
      tap(() => {
        this.data.update(list => list.filter(c => c.id !== id));
        this.persist();
      })
    );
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
              const mapped = (remote ?? [])
                .filter((item): item is Record<string, any> => item != null)
                .map(item => mapContractFromSQL(item))
                .sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
              this.data.set(mapped);
              this.nextId = Math.max(...mapped.map(c => c.id), 0) + 1;
              this.changes.next(this.data());
              this.loaded = true;
              this.ready$.next();
            }
          }),
          catchError(err => {
            console.error('Error sincronizando contratos desde backend:', err);
            const cached = readStoredJson<Contrato[]>(STORAGE_KEY, []);
            if (cached && cached.length > 0) {
              this.data.set(cached);
            }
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
