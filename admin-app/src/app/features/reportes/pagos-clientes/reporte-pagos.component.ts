import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ReportePagoCliente, FiltroReportePagos, ResumenReportePagos } from '../../../core/models/reporte.model';
import { ReportesService } from '../../../core/services/reportes.service';
import { Antena, Sectorial } from '../../../core/models/antena.model';
import { AntenasService } from '../../../core/services/antenas.service';
import { SectorialesService } from '../../../core/services/sectoriales.service';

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
  antenas = signal<Antena[]>([]);
  sectoriales = signal<Sectorial[]>([]);
  sectorialesFiltradas = signal<Sectorial[]>([]);

  readonly meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  readonly anios = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 3 + i);
  readonly formas = [
    { value: 'Efectivo', label: 'Efectivo' },
    { value: 'Tarjeta', label: 'Tarjeta de crédito o débito' },
  ];

  filtro: FiltroReportePagos = { mes: '', anio: undefined, formaPago: undefined, antenaId: undefined, sectorialId: undefined };

  constructor(
    private readonly reportesService: ReportesService,
    private readonly antenasService: AntenasService,
    private readonly sectorialesService: SectorialesService,
  ) {}

  ngOnInit(): void {
    this.cargar();
    this.antenasService.getAll().subscribe(data => this.antenas.set(data));
    this.sectorialesService.getAll().subscribe(data => {
      this.sectoriales.set(data);
      this.filtrarSectoriales();
    });
  }

  filtrarSectoriales(): void {
    const antenaId = Number(this.filtro.antenaId);
    this.sectorialesFiltradas.set(this.sectoriales().filter(s => !antenaId || s.antenaId === antenaId));
  }

  cargar(): void {
    this.loading.set(true);
    this.reportesService.getPagosPorCliente(this.filtro).subscribe({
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
      Cliente: r.clienteNombre,
      Antena_Sectorial: r.antenaSectorial || '',
      Contratos: r.contratos,
      Pagos: r.totalPagos,
      Total_Pagado: r.totalPagado,
      Adeudo_Mes_Actual: r.adeudo,
    }));
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Pagos por cliente');
    worksheet.columns = [
      { header: 'Cliente', key: 'Cliente' },
      { header: 'Antena_Sectorial', key: 'Antena_Sectorial' },
      { header: 'Contratos', key: 'Contratos' },
      { header: 'Pagos', key: 'Pagos' },
      { header: 'Total_Pagado', key: 'Total_Pagado' },
      { header: 'Adeudo_Mes_Actual', key: 'Adeudo_Mes_Actual' },
    ];
    worksheet.addRows(rows);

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'reporte-pagos.xlsx';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
