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
    numeroAntena: `${raw.number || raw.id}`,
    descripcion: raw.description,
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
    return this.http.get<any[]>('http://localhost:3000/api/data/antenas').pipe(
      map(remote => {
        if (remote && remote.length > 0) {
          const mapped = remote
            .filter((item): item is Record<string, any> => item != null)
            .map(item => mapAntennaFromSQL(item));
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
    const nuevo: Antena = { ...req, id: this.nextId++ };
    this.data.update(list => [...list, nuevo]);
    this.persist();
    return of(nuevo).pipe(delay(300));
  }

  update(id: number, req: Partial<Antena>): Observable<Antena> {
    this.data.update(list => list.map(a => a.id === id ? { ...a, ...req } : a));
    this.persist();
    return of(this.data().find(a => a.id === id)!).pipe(delay(300));
  }

  delete(id: number): Observable<void> {
    this.data.update(list => list.filter(a => a.id !== id));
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
        this.http.get<any[]>('http://localhost:3000/api/data/antenas')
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
