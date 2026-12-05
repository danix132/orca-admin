import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { inject } from '@angular/core';
import { map } from 'rxjs/operators';
import { AuthUser } from '../models/auth.model';
import { AuthService } from '../services/auth.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor refresh', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let currentToken: string;
  let logout: jasmine.Spy;

  beforeEach(() => {
    currentToken = 'expired-access-token';
    logout = jasmine.createSpy('logout');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useFactory: () => {
            const client = inject(HttpClient);
            return {
              getToken: () => currentToken,
              isAuthenticated: () => true,
              refreshSession: () => client.post<{ success: boolean; data: { user: AuthUser } }>('/api/auth/refresh', {})
                .pipe(map(response => {
                  currentToken = response.data.user.token;
                  return response.data.user;
                })),
              logout,
            } as unknown as AuthService;
          },
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('renews the token and retries a protected request after 401', () => {
    let response: { ok: boolean } | undefined;
    http.get<{ ok: boolean }>('/api/data/clientes').subscribe(value => response = value);

    const firstRequest = httpTesting.expectOne('/api/data/clientes');
    expect(firstRequest.request.headers.get('Authorization')).toBe('Bearer expired-access-token');
    firstRequest.flush({ message: 'Token expirado' }, { status: 401, statusText: 'Unauthorized' });

    const refreshRequest = httpTesting.expectOne('/api/auth/refresh');
    expect(refreshRequest.request.method).toBe('POST');
    const user: AuthUser = {
      id: 1,
      nombre: 'Prueba',
      apellidos: 'Usuario',
      email: 'test@example.com',
      rol: 'Administrador',
      permisos: [],
      token: 'fresh-access-token',
    };
    refreshRequest.flush({ success: true, data: { user } });

    const retry = httpTesting.expectOne('/api/data/clientes');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer fresh-access-token');
    retry.flush({ ok: true });

    expect(response).toEqual({ ok: true });
    expect(logout).not.toHaveBeenCalled();
  });
});