import { Injectable, signal } from '@angular/core';
import { Observable, of, BehaviorSubject } from 'rxjs';
import { delay, map, catchError, timeout, tap } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { Cliente, CrearClienteRequest } from '../models/cliente.model';
import { nextNumericId, readStoredJson, writeStoredJson } from './storage.util';

const STORAGE_KEY = 'clientes_list';

function sortCustomersNewestFirst(items: Cliente[]): Cliente[] {
  return [...items].sort((a, b) => b.id - a.id);
}

function normalizeMediaUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }

  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed;
  }

  const normalizedPath = trimmed.replace(/^\/+/, '');
  return `/${normalizedPath}`;
}

function mapCustomerFromSQL(raw: any): Cliente {
  return {
    id: Number(raw.id),
    nombre: raw.first_name || '',
    apellidos: raw.last_name || '',
    telefono: raw.phone,
    direccion: raw.address || '',
    referencia: raw.house_reference || '',
    comunidad: raw.city || '',
    latitud: raw.latitude !== null && raw.latitude !== undefined && raw.latitude !== '' ? Number(raw.latitude) : undefined,
    longitud: raw.longitude !== null && raw.longitude !== undefined && raw.longitude !== '' ? Number(raw.longitude) : undefined,
    fotoCasaUrl: normalizeMediaUrl(raw.photo),
    reciboUrl: normalizeMediaUrl(raw.bill),
    ineFrenteUrl: normalizeMediaUrl(raw.ine1),
    ineReversoUrl: normalizeMediaUrl(raw.ine2),
    esCliente: Boolean(raw.is_customer),
    activo: Boolean(raw.active),
    tieneContrato: Boolean(raw.has_contract),
    tipo: 'Cliente' as const,
  };
}

@Injectable({ providedIn: 'root' })
export class ClientesService {
  private data = signal<Cliente[]>([]);
  private nextId = 1;
  private changes = new BehaviorSubject<Cliente[]>([]);

  constructor(private http: HttpClient) {
    void this.syncFromBackend();
  }

  getAll(): Observable<Cliente[]> {
    return this.http.get<any[]>('/api/data/clientes').pipe(
      timeout(5000),
      map(remote => {
        const mapped = (remote || [])
          .filter((item): item is Record<string, any> => item != null)
          .map(item => mapCustomerFromSQL(item));
        const sorted = sortCustomersNewestFirst(mapped);
        this.data.set(sorted);
        writeStoredJson(STORAGE_KEY, sorted);
        this.nextId = nextNumericId(sorted);
        this.changes.next(sorted);
        return sorted;
      }),
      catchError(() => {
        const fallback = readStoredJson<Cliente[]>(STORAGE_KEY, []);
        this.data.set(fallback);
        return of(fallback);
      })
    );
  }

  getById(id: number): Observable<Cliente | undefined> {
    return of(this.data().find(c => c.id === id)).pipe(delay(200));
  }

  search(term: string): Observable<Cliente[]> {
    const t = term.toLowerCase();
    return of(this.data().filter(c =>
      c.nombre.toLowerCase().includes(t) ||
      c.apellidos.toLowerCase().includes(t) ||
      c.telefono?.includes(t) ||
      c.direccion.toLowerCase().includes(t)
    )).pipe(delay(200));
  }

  create(req: CrearClienteRequest): Observable<Cliente> {
    return this.http.post<any>('/api/data/clientes', req).pipe(
      map(res => {
        const nuevo: Cliente = { ...req, id: res.id, tieneContrato: false, tipo: 'Cliente' };
        this.data.update(list => sortCustomersNewestFirst([...list, nuevo]));
        this.persist();
        return nuevo;
      })
    );
  }

  update(id: number, req: Partial<Cliente>): Observable<Cliente> {
    return this.http.put<any>(`/api/data/clientes/${id}`, req).pipe(
      map(() => {
        this.data.update(list => sortCustomersNewestFirst(list.map(c => c.id === id ? { ...c, ...req } : c)));
        this.persist();
        return this.data().find(c => c.id === id)!;
      })
    );
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`/api/data/clientes/${id}`).pipe(
      tap(() => {
        this.data.update(list => sortCustomersNewestFirst(list.filter(c => c.id !== id)));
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
      const response = await new Promise<any[]>((resolve, reject) => {
        this.http.get<any[]>('/api/data/clientes')
          .pipe(timeout(5000))
          .subscribe({
            next: (data) => resolve(data),
            error: (err) => reject(err)
          });
      });

      if (response && response.length > 0) {
        const mapped = response
          .filter((item): item is Record<string, any> => item != null)
          .map(item => mapCustomerFromSQL(item));
        const sorted = sortCustomersNewestFirst(mapped);
        this.data.set(sorted);
        writeStoredJson(STORAGE_KEY, sorted);
        this.nextId = nextNumericId(sorted);
        this.changes.next(sorted);
      } else {
        this.data.set([]);
        writeStoredJson(STORAGE_KEY, []);
        this.changes.next([]);
      }
    } catch (err) {
      console.error('Error sincronizando clientes:', err);
      const fallback = readStoredJson<Cliente[]>(STORAGE_KEY, []);
      this.data.set(fallback);
      this.changes.next(fallback);
    }
  }
}
