import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { DashboardService } from '../../core/services/dashboard.service';
import { DashboardMapaCliente, DashboardResumen } from '../../core/models/dashboard.model';
import { KpiCardComponent } from '../../shared/components/kpi-card/kpi-card.component';
import { DashboardMapComponent } from './dashboard-map.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, KpiCardComponent, DashboardMapComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  readonly resumen = signal<DashboardResumen | null>(null);
  readonly loading = signal(true);
  readonly mapaClientes = signal<DashboardMapaCliente[]>([]);
  readonly mapaLoading = signal(true);
  readonly mapaError = signal(false);
  readonly fechaActual = new Date();

  constructor(
    private readonly dashboardService: DashboardService,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    this.dashboardService.getClientesMapa().subscribe({
      next: (clientes) => { this.mapaClientes.set(clientes); this.mapaLoading.set(false); },
      error: () => { this.mapaError.set(true); this.mapaLoading.set(false); },
    });
    this.dashboardService.getResumen(this.getFechaLocal()).subscribe({
      next: (data) => { this.resumen.set(data); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  verClientesAtraso(nivel: string): void {
    void this.router.navigate(['/clientes'], { queryParams: { atraso: nivel } });
  }

  private getFechaLocal(): string {
    const year = this.fechaActual.getFullYear();
    const month = String(this.fechaActual.getMonth() + 1).padStart(2, '0');
    const day = String(this.fechaActual.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
