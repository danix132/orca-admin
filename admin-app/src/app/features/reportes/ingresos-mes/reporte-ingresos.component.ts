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

  async exportar(): Promise<void> {
    const exceljsModule = await import('exceljs') as typeof import('exceljs') & { default?: typeof import('exceljs') };
    const ExcelJS = exceljsModule.default ?? exceljsModule;
    const rows = this.data().map(r => ({
      Mes: r.mes,
      Año: r.anio,
      Total_Pagos: r.totalPagos,
      Ingresos_Brutos: r.ingresosBrutos,
      IVA: r.iva,
      Ingresos_Netos: r.ingresosNetos,
      Efectivo: r.ingresosPorForma['Efectivo'] || 0,
      Transferencia: r.ingresosPorForma['Transferencia'] || 0,
      Deposito: r.ingresosPorForma['Depósito'] || 0,
      Tarjeta: r.ingresosPorForma['Tarjeta'] || 0,
    }));
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Ingresos por mes');
    worksheet.columns = [
      { header: 'Mes', key: 'Mes', width: 16 },
      { header: 'Año', key: 'Año', width: 10 },
      { header: 'Total Pagos', key: 'Total_Pagos', width: 14 },
      { header: 'Ingresos Brutos', key: 'Ingresos_Brutos', width: 18 },
      { header: 'IVA', key: 'IVA', width: 14 },
      { header: 'Ingresos Netos', key: 'Ingresos_Netos', width: 18 },
      { header: 'Efectivo', key: 'Efectivo', width: 16 },
      { header: 'Transferencia', key: 'Transferencia', width: 16 },
      { header: 'Depósito', key: 'Deposito', width: 16 },
      { header: 'Tarjeta', key: 'Tarjeta', width: 16 },
    ];
    worksheet.addRows(rows);
    worksheet.getRow(1).font = { bold: true };
    worksheet.autoFilter = { from: 'A1', to: 'J1' };
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];
    for (const column of worksheet.columns.slice(3)) {
      column.numFmt = '$#,##0.00';
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'reporte-ingresos.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
