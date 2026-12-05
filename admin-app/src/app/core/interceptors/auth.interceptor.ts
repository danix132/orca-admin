import { HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, finalize, shareReplay, switchMap } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';

let refreshRequest: Observable<import('../models/auth.model').AuthUser> | null = null;

export const authInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn) => {
  const auth = inject(AuthService);
  const token = auth.getToken();
  const isSessionRequest = ['/api/auth/login', '/api/auth/logout', '/api/auth/refresh'].some(path => req.url.endsWith(path));

  const request = token && !isSessionRequest
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(request).pipe(catchError((error: unknown) => {
    if (error instanceof HttpErrorResponse && error.status === 401 && !isSessionRequest && auth.isAuthenticated()) {
      refreshRequest ??= auth.refreshSession().pipe(
        finalize(() => { refreshRequest = null; }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );

      return refreshRequest.pipe(
        switchMap(user => next(req.clone({ setHeaders: { Authorization: `Bearer ${user.token}` } }))),
        catchError(refreshError => {
          auth.logout();
          return throwError(() => refreshError);
        }),
      );
    }
    return throwError(() => error);
  }));
};
