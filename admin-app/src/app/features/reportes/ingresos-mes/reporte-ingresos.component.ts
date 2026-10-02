import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ReporteIngresoMes, FiltroReporteIngresos, ResumenReporteIngresos } from '../../../core/models/reporte.model';
import { ReportesService } from '../../../core/services/reportes.service';

@Component({
  selector: 'app-reporte-ingresos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reporte-ingresos.component.html',
  styleUrl: './reporte-ingresos.component.scss',
})
export class ReporteIngresosComponent implements OnInit {
  data = signal<ReporteIngresoMes[]>([]);
  resumen = signal<ResumenReporteIngresos | null>(null);
  loading = signal(true);

  readonly meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  readonly anios = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 3 + i);
  readonly formas = [
    { value: 'Efectivo', label: 'Efectivo' },
    { value: 'Tarjeta', label: 'Tarjeta de crédito o débito' },
  ];
  filtro: FiltroReporteIngresos = { mes: '', anio: undefined, formaPago: undefined };

  constructor(private readonly reportesService: ReportesService) {}

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.loading.set(true);
    this.reportesService.getIngresosPorMes(this.filtro).subscribe({
      next: ({ data, resumen }) => {
        this.data.set(data);
        this.resumen.set(resumen);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  exportar(): void {
    const headers = ['Mes','Año','Total Pagos','Ingresos Brutos','IVA','Ingresos Netos','Efectivo','Transferencia','Depósito','Tarjeta'];
    const rows = this.data().map(r => [r.mes, r.anio, r.totalPagos, r.ingresosBrutos.toFixed(2), r.iva.toFixed(2), r.ingresosNetos.toFixed(2),
      ...['Efectivo', 'Transferencia', 'Depósito', 'Tarjeta'].map(method => (r.ingresosPorForma[method] || 0).toFixed(2))]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'reporte-ingresos.csv'; a.click();
    URL.revokeObjectURL(url);
  }
}
