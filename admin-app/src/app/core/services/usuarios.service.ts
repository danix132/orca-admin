import { Injectable, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { delay, map, catchError } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { UsuarioAcceso, CrearUsuarioRequest } from '../models/usuario.model';
import { nextNumericId, readStoredJson, writeStoredJson } from './storage.util';

const STORAGE_KEY = 'users_list';

export const MODULOS_DISPONIBLES = [
  'dashboard', 'clientes', 'pagos', 'contratos', 'antenas', 'sectoriales', 'servicios', 'reportes', 'usuarios'
];

@Injectable({ providedIn: 'root' })
export class UsuariosService {
  private data = signal<UsuarioAcceso[]>([]);
  private nextId = 1;

  constructor(private http: HttpClient) {
    void this.syncFromBackend();
  }

  getAll(): Observable<UsuarioAcceso[]> {
    return this.http.get<any[]>('http://localhost:3000/api/users').pipe(
      map(remote => {
        if (remote && remote.length > 0) {
          const mapped = remote
            .filter((item): item is Record<string, any> => item != null)
            .map((item: any) => ({
              id: Number(item['id']),
              nombre: `${item['first_name'] || ''} ${item['last_name'] || ''}`.trim(),
              apellidos: item['last_name'] || '',
              email: item['email'],
              esGrupo: false,
              activo: item['is_active'],
              rol: item['roles'] && item['roles'][0] ? item['roles'][0].name : 'Usuario',
              roles: item['roles'] || [],
              modulos: [],
              fechaRegistro: new Date().toISOString().split('T')[0],
              permisos: []
            } as UsuarioAcceso));
          this.data.set(mapped);
          writeStoredJson(STORAGE_KEY, mapped);
          this.nextId = nextNumericId(mapped);
          return mapped;
        }
        return this.data();
      }),
      catchError(() => {
        const fallback = readStoredJson<UsuarioAcceso[]>(STORAGE_KEY, []);
        this.data.set(fallback);
        return of(fallback);
      })
    );
  }

  getById(id: number): Observable<UsuarioAcceso | undefined> {
    return of(this.data().find(u => u.id === id)).pipe(delay(200));
  }

  search(term: string): Observable<UsuarioAcceso[]> {
    const t = term.toLowerCase();
    return of(this.data().filter(u => u.nombre.toLowerCase().includes(t) || u.email.toLowerCase().includes(t))).pipe(delay(200));
  }

  create(req: CrearUsuarioRequest): Observable<UsuarioAcceso> {
    const nuevo: UsuarioAcceso = {
      ...req,
      id: this.nextId++,
      esGrupo: false,
      activo: true,
      fechaRegistro: new Date().toISOString().split('T')[0],
    };
    this.data.update(list => [...list, nuevo]);
    this.persist();
    return of(nuevo).pipe(delay(300));
  }

  update(id: number, req: Partial<UsuarioAcceso>): Observable<UsuarioAcceso> {
    this.data.update(list => list.map(u => u.id === id ? { ...u, ...req } : u));
    this.persist();
    return of(this.data().find(u => u.id === id)!).pipe(delay(300));
  }

  delete(id: number): Observable<void> {
    this.data.update(list => list.filter(u => u.id !== id));
    this.persist();
    return of(undefined).pipe(delay(300));
  }

  private persist(): void {
    writeStoredJson(STORAGE_KEY, this.data());
  }

  private async syncFromBackend(): Promise<void> {
    try {
      const response = await new Promise<any[]>((resolve, reject) => {
        this.http.get<any[]>('http://localhost:3000/api/auth/users')
          .subscribe({
            next: (data) => resolve(data),
            error: (err) => reject(err)
          });
      });

      if (response && response.length > 0) {
        const mapped = response
          .filter((item): item is Record<string, any> => item != null)
          .map((item: any) => ({
            id: Number(item['id']),
            nombre: `${item['first_name'] || ''} ${item['last_name'] || ''}`.trim(),
            apellidos: item['last_name'] || '',
            email: item['email'],
            esGrupo: false,
            activo: item['is_active'],
            rol: item['roles'] && item['roles'][0] ? item['roles'][0].name : 'Usuario',
            roles: item['roles'] || [],
            modulos: [],
            fechaRegistro: new Date().toISOString().split('T')[0],
            permisos: []
          } as UsuarioAcceso));
        this.data.set(mapped);
        writeStoredJson(STORAGE_KEY, mapped);
        this.nextId = nextNumericId(mapped);
      } else {
        this.data.set([]);
      }
    } catch (err) {
      console.error('Error sincronizando usuarios:', err);
      const fallback = readStoredJson<UsuarioAcceso[]>(STORAGE_KEY, []);
      this.data.set(fallback);
    }
  }
}
