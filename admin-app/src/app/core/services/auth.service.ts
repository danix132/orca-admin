import { Injectable, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { AuthUser, LoginRequest } from '../models/auth.model';

const TOKEN_KEY = 'orca_token';
const USER_KEY = 'orca_user';

function readSessionJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}

function writeSessionJson<T>(key: string, value: T): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // La sesión permanece en memoria si el navegador bloquea el almacenamiento.
  }
}

function removeSessionValue(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // No hay almacenamiento persistente que limpiar.
  }
}

function clearLegacySession(): void {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  } catch {
    // El almacenamiento anterior puede estar bloqueado por el navegador.
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly currentUser = signal<AuthUser | null>(this.loadUser());

  readonly user = this.currentUser.asReadonly();
  readonly isAuthenticated = computed(() => !!this.currentUser());

  constructor(
    private readonly router: Router,
    private readonly http: HttpClient,
  ) {
    clearLegacySession();
  }

  login(credentials: LoginRequest): Observable<AuthUser> {
    return this.http.post<{ success: boolean; data: { token: string; user: AuthUser } }>('/api/auth/login', credentials).pipe(
      map((response) => response.data.user),
      tap((user) => this.setSession(user)),
      catchError((error) => {
        const message = error?.error?.message || 'Credenciales incorrectas.';
        return throwError(() => ({ error: { message } }));
      }),
    );
  }

  refreshSession(): Observable<AuthUser> {
    return this.http.post<{ success: boolean; data: { token: string; user: AuthUser } }>('/api/auth/refresh', {}).pipe(
      map(response => response.data.user),
      tap(user => this.setSession(user)),
    );
  }

  logout(): void {
    if (!this.currentUser()) return;
    this.http.post('/api/auth/logout', {}).subscribe({ error: () => undefined });
    removeSessionValue(TOKEN_KEY);
    removeSessionValue(USER_KEY);
    this.currentUser.set(null);
    void this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return readSessionJson<string | null>(TOKEN_KEY, null);
  }

  private setSession(user: AuthUser): void {
    writeSessionJson(TOKEN_KEY, user.token);
    writeSessionJson(USER_KEY, user);
    this.currentUser.set(user);
  }

  private loadUser(): AuthUser | null {
    return readSessionJson<AuthUser | null>(USER_KEY, null);
  }
}
