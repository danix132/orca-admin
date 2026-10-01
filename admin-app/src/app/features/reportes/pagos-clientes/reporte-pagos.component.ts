import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ReportePagoCliente, FiltroReportePagos, ResumenReportePagos } from '../../../core/models/reporte.model';
import { ReportesService } from '../../../core/services/reportes.service';

@Component({
  selector: 'app-reporte-pagos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reporte-pagos.component.html',
  styleUrl: './reporte-pagos.component.scss',
})
export class ReportePagosComponent implements OnInit {
  data = signal<ReportePagoCliente[]>([]);
  resumen = signal<ResumenReportePagos | null>(null);
  loading = signal(true);

  readonly meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  readonly anios = [2024, 2025, 2026];
  readonly formas = ['Efectivo','Transferencia','Depósito'];

  filtro: FiltroReportePagos = { mes: '', anio: undefined, formaPago: undefined };

  constructor(private readonly reportesService: ReportesService) {}

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.loading.set(true);
    this.reportesService.getPagosPorCliente(this.filtro).subscribe(({ data, resumen }) => {
      this.data.set(data);
      this.resumen.set(resumen);
      this.loading.set(false);
    });
  }

  exportar(): void {
    const headers = ['Cliente','RFC','Contratos','Pagos','Total Pagado','Adeudo'];
    const rows = this.data().map(r => [
      r.clienteNombre, r.rfc, r.contratos, r.totalPagos, r.totalPagado.toFixed(2), r.adeudo.toFixed(2)
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'reporte-pagos.csv'; a.click();
    URL.revokeObjectURL(url);
  }
}
