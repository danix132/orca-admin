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
    return this.http.get<any[]>('http://localhost:3000/api/data/servicios').pipe(
      map(remote => {
        if (remote && remote.length > 0) {
          const mapped = remote
            .filter((item): item is Record<string, any> => item != null)
            .map(item => mapServiceFromSQL(item));
          this.data.set(mapped);
          writeStoredJson(STORAGE_KEY, mapped);
          this.nextId = nextNumericId(mapped);
          this.loaded = true;
          this.ready$.next();
          return mapped;
        }
        return this.data();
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
    const nuevo: Servicio = { ...req, id: this.nextId++ };
    this.data.update(list => [...list, nuevo]);
    this.persist();
    return of(nuevo).pipe(delay(300));
  }

  update(id: number, req: Partial<Servicio>): Observable<Servicio> {
    this.data.update(list => list.map(s => s.id === id ? { ...s, ...req } : s));
    this.persist();
    return of(this.data().find(s => s.id === id)!).pipe(delay(300));
  }

  delete(id: number): Observable<void> {
    this.data.update(list => list.filter(s => s.id !== id));
    this.persist();
    return of(undefined).pipe(delay(300));
  }

  private persist(): void {
    writeStoredJson(STORAGE_KEY, this.data());
    this.changes.next(this.data());
  }

  private async syncFromBackend(): Promise<void> {
    try {
      const response = await new Promise<any[]>((resolve, reject) => {
        this.http.get<any[]>('http://localhost:3000/api/data/servicios')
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
