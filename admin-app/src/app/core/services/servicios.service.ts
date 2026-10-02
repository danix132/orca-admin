import { Injectable, signal } from '@angular/core';
import { Observable, of, BehaviorSubject, ReplaySubject } from 'rxjs';
import { delay, switchMap, map, catchError } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { Servicio } from '../models/servicio.model';
import { nextNumericId, readStoredJson, writeStoredJson } from './storage.util';

const STORAGE_KEY = 'services_list';

// Mapeo de campos SQL a modelo Angular
function mapServiceFromSQL(raw: any): Servicio {
  return {
    id: Number(raw.id),
    nombre: raw.name || '',
    precio: Number(raw.price) || 0,
    descripcion: raw.description,
    activo: Boolean(raw.active),
  };
}

@Injectable({ providedIn: 'root' })
export class ServiciosService {
  private data = signal<Servicio[]>([]);
  private nextId = 1;
  private changes = new BehaviorSubject<Servicio[]>([]);
  private ready$ = new ReplaySubject<void>(1);
  private loaded = false;

  constructor(private http: HttpClient) {
    void this.syncFromBackend();
  }

  getAll(): Observable<Servicio[]> {
    return this.http.get<any[]>('/api/data/servicios').pipe(
      map(remote => {
        const mapped = (remote || [])
          .filter((item): item is Record<string, any> => item != null)
          .map(item => mapServiceFromSQL(item));
        this.data.set(mapped);
        writeStoredJson(STORAGE_KEY, mapped);
        this.nextId = nextNumericId(mapped);
        this.loaded = true;
        this.ready$.next();
        return mapped;
      }),
      catchError(() => {
        const fallback = readStoredJson<Servicio[]>(STORAGE_KEY, []);
        this.data.set(fallback);
        this.loaded = true;
        this.ready$.next();
        return of(fallback);
      })
    );
  }

  getById(id: number): Observable<Servicio | undefined> {
    return of(this.data().find(s => s.id === id)).pipe(delay(200));
  }

  search(term: string): Observable<Servicio[]> {
    const t = term.toLowerCase();
    return of(this.data().filter(s => s.nombre.toLowerCase().includes(t))).pipe(delay(200));
  }

  create(req: Omit<Servicio, 'id'>): Observable<Servicio> {
    return this.http.post<{ id: number }>('/api/data/servicios', req).pipe(map(({ id }) => {
      const nuevo: Servicio = { ...req, id };
      this.data.update(list => [...list, nuevo]);
      this.persist();
      return nuevo;
    }));
  }

  update(id: number, req: Partial<Servicio>): Observable<Servicio> {
    return this.http.put(`/api/data/servicios/${id}`, req).pipe(map(() => {
      const existente = this.data().find(s => s.id === id) ?? { id, nombre: '', precio: 0, activo: false };
      const actualizado = { ...existente, ...req, id };
      this.data.update(list => list.map(s => s.id === id ? actualizado : s));
      this.persist();
      return actualizado;
    }));
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`/api/data/servicios/${id}`).pipe(map(() => {
      this.data.update(list => list.filter(s => s.id !== id));
      this.persist();
    }));
  }

  private persist(): void {
    writeStoredJson(STORAGE_KEY, this.data());
    this.changes.next(this.data());
  }

  private async syncFromBackend(): Promise<void> {
    try {
      const response = await new Promise<any[]>((resolve, reject) => {
        this.http.get<any[]>('/api/data/servicios')
          .subscribe({
            next: (data) => resolve(data),
            error: (err) => reject(err)
          });
      });

      if (response && response.length > 0) {
        const mapped = response
          .filter((item): item is Record<string, any> => item != null)
          .map(item => mapServiceFromSQL(item));
        this.data.set(mapped);
        writeStoredJson(STORAGE_KEY, mapped);
        this.nextId = nextNumericId(mapped);
        this.changes.next(this.data());
        this.loaded = true;
        this.ready$.next();
        return;
      }

      if (response && response.length === 0) {
        this.changes.next([]);
        this.loaded = true;
        this.ready$.next();
        return;
      }

      this.loaded = true;
      this.ready$.next();
      this.changes.next(this.data());
    } catch (err) {
      console.error('Error sincronizando servicios desde backend:', err);
      const fallback = readStoredJson<Servicio[]>(STORAGE_KEY, []);
      this.data.set(fallback);
      this.loaded = true;
      this.ready$.next();
      this.changes.next(fallback);
    }
  }
}
