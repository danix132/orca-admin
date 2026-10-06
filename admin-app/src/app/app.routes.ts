import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';
import { AdminLayoutComponent } from './layout/admin-layout/admin-layout.component';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./pages/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    component: AdminLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./pages/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'clientes',
        loadComponent: () =>
          import('./features/clientes/clientes.component').then((m) => m.ClientesComponent),
      },
      {
        path: 'pagos',
        loadComponent: () =>
          import('./features/pagos/pagos.component').then((m) => m.PagosComponent),
      },
      {
        path: 'contratos',
        loadComponent: () =>
          import('./features/contratos/contratos.component').then((m) => m.ContratosComponent),
      },
      {
        path: 'antenas',
        loadComponent: () =>
          import('./features/antenas/antenas.component').then((m) => m.AntenasComponent),
      },
      {
        path: 'sectoriales',
        loadComponent: () =>
          import('./features/sectoriales/sectoriales.component').then((m) => m.SectorialesComponent),
      },
      {
        path: 'servicios',
        loadComponent: () =>
          import('./features/servicios/servicios.component').then((m) => m.ServiciosComponent),
      },
      {
        path: 'reportes/corte-clientes',
        loadComponent: () =>
          import('./features/reportes/corte-clientes/corte-clientes.component').then((m) => m.CorteClientesComponent),
      },
      {
        path: 'reportes/pagos-clientes',
        loadComponent: () =>
          import('./features/reportes/pagos-clientes/reporte-pagos.component').then((m) => m.ReportePagosComponent),
      },
      {
        path: 'reportes/ingresos-mes',
        loadComponent: () =>
          import('./features/reportes/ingresos-mes/reporte-ingresos.component').then((m) => m.ReporteIngresosComponent),
      },
      {
        path: 'usuarios/accesos',
        loadComponent: () =>
          import('./features/usuarios/accesos/accesos.component').then((m) => m.AccesosComponent),
      },
      {
        path: 'usuarios/roles',
        loadComponent: () =>
          import('./features/usuarios/roles/roles.component').then((m) => m.RolesComponent),
      },
      {
        path: 'usuarios/grupos',
        loadComponent: () =>
          import('./features/usuarios/grupos/grupos.component').then((m) => m.GruposComponent),
      },
    ],
  },
  {
    path: '**',
    loadComponent: () =>
      import('./pages/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
