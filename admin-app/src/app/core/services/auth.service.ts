import { Injectable, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { AuthUser, LoginRequest } from '../models/auth.model';
import { readStoredJson, removeStoredValue, writeStoredJson } from './storage.util';

const TOKEN_KEY = 'orca_token';
const USER_KEY = 'orca_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly currentUser = signal<AuthUser | null>(this.loadUser());

  readonly user = this.currentUser.asReadonly();
  readonly isAuthenticated = computed(() => !!this.currentUser());

  constructor(
    private readonly router: Router,
    private readonly http: HttpClient,
  ) {}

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

  logout(): void {
    this.http.post('/api/auth/logout', {}).subscribe({ error: () => undefined });
    removeStoredValue(TOKEN_KEY);
    removeStoredValue(USER_KEY);
    this.currentUser.set(null);
    void this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return readStoredJson<string | null>(TOKEN_KEY, null);
  }

  private setSession(user: AuthUser): void {
    writeStoredJson(TOKEN_KEY, user.token);
    writeStoredJson(USER_KEY, user);
    this.currentUser.set(user);
  }

  private loadUser(): AuthUser | null {
    return readStoredJson<AuthUser | null>(USER_KEY, null);
  }
}
