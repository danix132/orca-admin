import { Injectable, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { map, catchError, tap } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { UsuarioAcceso, CrearUsuarioRequest } from '../models/usuario.model';
import { readStoredJson, writeStoredJson } from './storage.util';

const STORAGE_KEY = 'users_list';

// Solo módulos que el backend puede guardar (ver MODULE_ALIASES en backend/routes/users.js).
export const MODULOS_DISPONIBLES = [
  'clientes', 'pagos', 'contratos', 'antenas', 'sectoriales', 'servicios', 'reportes', 'usuarios'
];

@Injectable({ providedIn: 'root' })
export class UsuariosService {
  private data = signal<UsuarioAcceso[]>([]);

  constructor(private http: HttpClient) {}

  getRoles(): Observable<string[]> {
    return this.http.get<any[]>('/api/data/roles').pipe(
      map(roles => (roles || [])
        .filter(role => Boolean(role.status) && !Boolean(role.is_group))
        .map(role => String(role.name)))
    );
  }

  getAll(): Observable<UsuarioAcceso[]> {
    return this.http.get<{ data?: any[] }>('/api/users', { params: { page: '1', pageSize: '100' } }).pipe(
      map(response => {
        const mapped = (response.data || []).map(item => this.mapUser(item));
        this.data.set(mapped);
        writeStoredJson(STORAGE_KEY, mapped);
        return mapped;
      }),
      catchError(() => {
        const fallback = readStoredJson<UsuarioAcceso[]>(STORAGE_KEY, []);
        this.data.set(fallback);
        return of(fallback);
      })
    );
  }

  getById(id: number): Observable<UsuarioAcceso | undefined> {
    return of(this.data().find(u => u.id === id));
  }

  search(term: string): Observable<UsuarioAcceso[]> {
    const t = term.toLowerCase();
    return of(this.data().filter(u => u.nombre.toLowerCase().includes(t) || u.email.toLowerCase().includes(t)));
  }

  create(req: CrearUsuarioRequest): Observable<UsuarioAcceso> {
    return this.http.post<{ data: any }>('/api/users', {
      first_name: req.nombre,
      last_name: req.apellidos,
      email: req.email,
      password: req.password,
      role: req.rol,
      active: req.activo,
      phone: req.telefono,
      avatar: req.foto,
      permisos: req.permisos,
    }).pipe(
      map(response => this.mapUser(response.data)),
      tap(user => {
        this.data.update(list => [...list, user]);
        this.persist();
      })
    );
  }

  update(id: number, req: Partial<UsuarioAcceso> & { password?: string }): Observable<UsuarioAcceso> {
    const body: Record<string, unknown> = {
      first_name: req.nombre,
      last_name: req.apellidos,
      email: req.email,
      role: req.rol,
      active: req.activo,
      phone: req.telefono,
      avatar: req.foto,
      permisos: req.permisos,
    };
    if (req.password && req.password !== '********') body['password'] = req.password;
    return this.http.put<{ data: any }>(`/api/users/${id}`, body).pipe(
      map(response => this.mapUser(response.data)),
      tap(user => {
        this.data.update(list => list.map(item => item.id === id ? user : item));
        this.persist();
      })
    );
  }

  delete(id: number): Observable<void> {
    return this.http.delete(`/api/users/${id}`).pipe(map(() => {
      this.data.update(list => list.filter(user => user.id !== id));
      this.persist();
    }));
  }

  private persist(): void {
    writeStoredJson(STORAGE_KEY, this.data());
  }

  private mapUser(item: any): UsuarioAcceso {
    const permisos = Array.isArray(item.permissions) ? item.permissions : [];
    return {
      id: Number(item.id),
      nombre: item.first_name || '',
      apellidos: item.last_name || '',
      email: item.email || '',
      esGrupo: false,
      activo: Boolean(item.is_active ?? item.active),
      rol: item.role || item.role_name || 'Usuario',
      modulos: permisos.map((permission: { modulo: string }) => permission.modulo),
      fechaRegistro: item.created ? String(item.created).slice(0, 10) : '',
      telefono: item.phone || '',
      foto: item.avatar || '',
      permisos,
    };
  }
}
