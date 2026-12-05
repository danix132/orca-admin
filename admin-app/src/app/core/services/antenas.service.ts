import { Injectable, signal } from '@angular/core';
import { Observable, of, BehaviorSubject, ReplaySubject } from 'rxjs';
import { delay, switchMap, map, catchError } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { Antena } from '../models/antena.model';
import { nextNumericId, readStoredJson, writeStoredJson } from './storage.util';

const STORAGE_KEY = 'antennas_list';

// Mapeo de campos SQL a modelo Angular
function mapAntennaFromSQL(raw: any): Antena {
  return {
    id: Number(raw.id),
    nombre: raw.name || '',
    numeroAntena: String(raw.number ?? ''),
    ubicacion: raw.location || '',
    coordenadas: raw.coordinates || '',
    descripcion: raw.description || '',
    activo: Boolean(raw.active),
    sectoriales: [],
  };
}

@Injectable({ providedIn: 'root' })
export class AntenasService {
  private data = signal<Antena[]>([]);
  private nextId = 1;
  private changes = new BehaviorSubject<Antena[]>([]);
  private ready$ = new ReplaySubject<void>(1);
  private loaded = false;

  constructor(private http: HttpClient) {
    void this.syncFromBackend();
  }

  getAll(): Observable<Antena[]> {
    return this.http.get<any[]>('/api/data/antenas').pipe(
      map(remote => {
        const mapped = (remote || [])
          .filter((item): item is Record<string, any> => item != null)
          .map(item => mapAntennaFromSQL(item));
        this.data.set(mapped);
        writeStoredJson(STORAGE_KEY, mapped);
        this.nextId = nextNumericId(mapped);
        this.loaded = true;
        this.ready$.next();
        return mapped;
      }),
      catchError(() => {
        const fallback = readStoredJson<Antena[]>(STORAGE_KEY, []);
        this.data.set(fallback);
        this.loaded = true;
        this.ready$.next();
        return of(fallback);
      })
    );
  }

  getById(id: number): Observable<Antena | undefined> {
    return of(this.data().find(a => a.id === id)).pipe(delay(200));
  }

  search(term: string): Observable<Antena[]> {
    const t = term.toLowerCase();
    return of(this.data().filter(a => a.nombre.toLowerCase().includes(t) || a.numeroAntena?.toLowerCase().includes(t))).pipe(delay(200));
  }

  create(req: Omit<Antena, 'id'>): Observable<Antena> {
    return this.http.post<{ id: number }>('/api/data/antenas', req).pipe(map(({ id }) => {
      const nuevo: Antena = { ...req, id };
      this.data.update(list => [...list, nuevo]);
      this.persist();
      return nuevo;
    }));
  }

  update(id: number, req: Partial<Antena>): Observable<Antena> {
    return this.http.put(`/api/data/antenas/${id}`, req).pipe(map(() => {
      const existente = this.data().find(a => a.id === id) ?? { id, nombre: '', activo: false };
      const actualizado = { ...existente, ...req, id };
      this.data.update(list => list.map(a => a.id === id ? actualizado : a));
      this.persist();
      return actualizado;
    }));
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`/api/data/antenas/${id}`).pipe(map(() => {
      this.data.update(list => list.filter(a => a.id !== id));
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
        this.http.get<any[]>('/api/data/antenas')
          .subscribe({
            next: (data) => resolve(data),
            error: (err) => reject(err)
          });
      });

      if (response && response.length > 0) {
        const mapped = response
          .filter((item): item is Record<string, any> => item != null)
          .map(item => mapAntennaFromSQL(item));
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
      console.error('Error sincronizando antenas desde backend:', err);
      const fallback = readStoredJson<Antena[]>(STORAGE_KEY, []);
      this.data.set(fallback);
      this.loaded = true;
      this.ready$.next();
      this.changes.next(fallback);
    }
  }
}
