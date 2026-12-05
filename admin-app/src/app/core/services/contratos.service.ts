import { Injectable, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of, BehaviorSubject, ReplaySubject } from 'rxjs';
import { delay, switchMap, catchError, tap, map } from 'rxjs/operators';
import { Contrato, DIA_COBRO, FiltroContrato, CrearContratoRequest, StatusContrato, TipoArchivoContrato } from '../models/contrato.model';
import { readStoredJson, writeStoredJson } from './storage.util';
import { normalizeMediaUrl } from '../../shared/utils/media.util';

const STORAGE_KEY = 'contracts';
const API_URL = '/api/data/contratos';

export function normalizeSQLDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const dateText = value instanceof Date ? value.toISOString() : String(value).trim();
  const dateOnly = dateText.match(/^(\d{4}-\d{2}-\d{2})/);
  if (dateOnly) return dateOnly[1];
  const parsed = new Date(dateText);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function parseStoredCoordinate(value: unknown): number | undefined {
  if (value === null || value === undefined || String(value).trim() === '') return undefined;
  const coordinate = Number(value);
  return Number.isFinite(coordinate) ? coordinate : undefined;
}

// active ('S' suspendido, 'C' cancelado) manda sobre status: los contratos antiguos suspendidos conservan status=1.
export function statusDeContrato(status: unknown, active?: unknown): StatusContrato {
  const estado = String(active ?? '').trim().toUpperCase();
  if (estado === 'S') return 'Suspendido';
  if (estado === 'C') return 'Cancelado';
  if (status === null || status === undefined) return 'Activo';
  const numero = Number(status);
  if (Number.isFinite(numero)) {
    if (numero === 0) return 'Suspendido';
    return numero === 2 || numero === 3 ? 'Cancelado' : 'Activo';
  }
  const texto = String(status).trim().toLowerCase();
  if (texto === 'suspendido') return 'Suspendido';
  return texto === 'cancelado' ? 'Cancelado' : 'Activo';
}

export function mapContractFromSQL(raw: any): Contrato {
  const clienteId = Number(raw.customer_id);
  const servicioId = Number(raw.service_id);
  const antenaId = Number(raw.antenna_id);
  const sectorialId = Number(raw.sectorial_id);

  // Construir nombres desde los campos que trae el backend enriquecido
  const clienteNombre = raw.customer_name ? 
    `${raw.customer_name} ${raw.customer_lastname || ''}`.trim() : 
    `Cliente #${clienteId}`;
  
  const servicioNombre = raw.service_name || `Servicio #${servicioId}`;
  
  const antenaNombre = raw.antenna_name || (antenaId > 0 ? `Antena ${antenaId}` : '');
  const sectorialNombre = raw.sectorial_name || (sectorialId > 0 ? `Sectorial ${sectorialId}` : '');
  const antenaSectorial = [antenaNombre, sectorialNombre].filter(Boolean).join(' - ');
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
    fechaInicio: normalizeSQLDate(raw.date_initial) ?? '',
    inicioContrato: normalizeSQLDate(raw.date_initial) ?? '',
    finContrato: normalizeSQLDate(raw.date_end),
    diaCobro: DIA_COBRO,
    ip: raw.ip_address ? String(raw.ip_address) : undefined,
    referencia: raw.house_reference ? String(raw.house_reference).trim() || undefined : undefined,
    fotoCasaUrl: normalizeMediaUrl(raw.photo),
    reciboUrl: normalizeMediaUrl(raw.bill),
    ineFrenteUrl: normalizeMediaUrl(raw.ine1),
    ineReversoUrl: normalizeMediaUrl(raw.ine2),
    latitud: parseStoredCoordinate(raw.latitude),
    longitud: parseStoredCoordinate(raw.longitude),
    status: statusDeContrato(raw.status, raw.active),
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

  refreshAll(): Observable<Contrato[]> {
    const params = new HttpParams().set('_refresh', Date.now().toString());
    return this.http.get<any[]>(API_URL, { params }).pipe(
      map(remote => (remote || [])
        .filter((item): item is Record<string, any> => item != null)
        .map(item => mapContractFromSQL(item))
        .sort((a, b) => b.id - a.id)),
      tap(contracts => {
        this.data.set(contracts);
        this.nextId = Math.max(...contracts.map(contract => contract.id), 0) + 1;
        this.changes.next(contracts);
        this.loaded = true;
        writeStoredJson(STORAGE_KEY, contracts);
        this.ready$.next();
      })
    );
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

  update(id: number, req: Partial<CrearContratoRequest>): Observable<Contrato> {
    return this.http.put<any>(`${API_URL}/${id}`, req).pipe(
      delay(300),
      switchMap(() => {
        this.loaded = false;
        void this.syncFromBackend();
        return this.ready$.pipe(switchMap(() => of(this.data().find(c => c.id === id)!)));
      })
    );
  }

  uploadFile(file: File, type: TipoArchivoContrato): Observable<string> {
    const form = new FormData();
    form.append('archivo', file, file.name);
    form.append('tipo', type);
    return this.http.post<{ url: string }>(`${API_URL}/archivos`, form).pipe(map(response => response.url));
  }

  assignNetwork(id: number, antennaId: number, sectorialId: number): Observable<void> {
    return this.http.put<void>(`${API_URL}/${id}/asignacion-red`, { antennaId, sectorialId }).pipe(tap(() => {
      this.data.update(contracts => contracts.map(contract => contract.id === id
        ? { ...contract, antennaId, sectorialId }
        : contract));
      this.persist();
    }));
  }

  reassignNetwork(contractIds: number[], antennaId: number, sectorialId: number): Observable<{ success: boolean; reasignados: number }> {
    return this.http.put<{ success: boolean; reasignados: number }>(`${API_URL}/reasignacion-red/lote`, {
      contractIds,
      antennaId,
      sectorialId,
    });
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
