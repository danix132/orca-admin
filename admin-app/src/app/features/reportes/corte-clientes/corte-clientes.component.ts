import { Component, computed, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CorteCliente } from '../../../core/models/reporte.model';
import { ReportesService } from '../../../core/services/reportes.service';

type CorteColumnKey = keyof CorteCliente;

interface CorteColumn {
  key: CorteColumnKey;
  label: string;
}

const COLUMNS: CorteColumn[] = [
  { key: 'clienteNombre', label: 'Cliente' },
  { key: 'numeroAntena', label: 'Número' },
  { key: 'telefono', label: 'Teléfono' },
  { key: 'antenaSectorial', label: 'Torre / sectorial' },
  { key: 'adeudo', label: 'Mensualidad que debe' },
];

@Component({
  selector: 'app-corte-clientes',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './corte-clientes.component.html',
  styleUrl: './corte-clientes.component.scss',
})
export class CorteClientesComponent implements OnInit {
  readonly data = signal<CorteCliente[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly fechaImpresion = signal(this.formatearFecha(new Date()));
  readonly busqueda = signal('');
  readonly comunidadFiltro = signal('');
  readonly antenaFiltro = signal('');
  readonly columnas = COLUMNS;

  readonly comunidades = computed(() => [...new Set(this.data().map(row => row.comunidad).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')));
  readonly antenas = computed(() => [...new Set(this.data().map(row => row.antenaSectorial).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')));
  readonly filasFiltradas = computed(() => {
    const term = this.busqueda().trim().toLocaleLowerCase();
    const community = this.comunidadFiltro();
    const antenna = this.antenaFiltro();
    return this.data().filter(row => {
      const matchesTerm = !term || [row.clienteNombre, row.telefono, row.numeroContrato, row.numeroAntena]
        .some(value => value?.toLocaleLowerCase().includes(term));
      return matchesTerm && (!community || row.comunidad === community) && (!antenna || row.antenaSectorial === antenna);
    });
  });
  readonly deudaTotal = computed(() => this.filasFiltradas().reduce((total, row) => total + row.adeudo, 0));

  constructor(private readonly reportesService: ReportesService) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.loading.set(true);
    this.error.set('');
    this.reportesService.getClientesCorte().subscribe({
      next: ({ data }) => {
        this.data.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('No se pudo cargar la lista de clientes con atraso.');
        this.loading.set(false);
      },
    });
  }

  mostrarValor(row: CorteCliente, key: CorteColumnKey): string {
    const value = row[key];
    if (key === 'adeudo') {
      return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value) || 0);
    }
    if (key === 'mesesAtraso') {
      return `${value} ${value === 1 ? 'mes' : 'meses'}`;
    }
    return value === null || value === undefined || value === '' ? '-' : String(value);
  }

  async exportar(): Promise<void> {
    const columns = this.columnas;

    const printedAt = new Date();
    this.fechaImpresion.set(this.formatearFecha(printedAt));
    const exceljsModule = await import('exceljs') as typeof import('exceljs') & { default?: typeof import('exceljs') };
    const ExcelJS = exceljsModule.default ?? exceljsModule;
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Corte de clientes');
    worksheet.columns = columns.map(column => ({ key: column.key, width: this.anchoColumna(column.key) }));

    worksheet.addRow(['LISTA DE CORTE DE CLIENTES']);
    worksheet.addRow([`Fecha de impresión: ${this.formatearFecha(printedAt)}`]);
    worksheet.addRow([`Contratos con atraso: ${this.filasFiltradas().length} | Adeudo estimado: ${this.formatearMoneda(this.deudaTotal())}`]);
    const header = worksheet.addRow(columns.map(column => column.label));
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
    worksheet.addRows(this.filasFiltradas().map(row => columns.map(column => row[column.key])));

    for (let row = 1; row <= 3; row++) {
      if (columns.length > 1) worksheet.mergeCells(row, 1, row, columns.length);
    }
    worksheet.getRow(1).font = { bold: true, size: 16 };
    worksheet.getRow(2).font = { italic: true, color: { argb: 'FF52616B' } };
    worksheet.views = [{ state: 'frozen', ySplit: 4 }];
    if (this.filasFiltradas().length > 0) {
      worksheet.autoFilter = {
        from: worksheet.getCell(4, 1).address,
        to: worksheet.getCell(4 + this.filasFiltradas().length, columns.length).address,
      };
    }
    columns.forEach((column, index) => {
      if (column.key === 'adeudo') {
        worksheet.getColumn(index + 1).numFmt = '$#,##0.00';
      }
    });
    worksheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `corte-clientes-${printedAt.getFullYear()}-${String(printedAt.getMonth() + 1).padStart(2, '0')}-${String(printedAt.getDate()).padStart(2, '0')}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private anchoColumna(key: CorteColumnKey): number {
    if (key === 'clienteNombre' || key === 'antenaSectorial') return 28;
    if (key === 'adeudo') return 20;
    return 16;
  }

  private formatearFecha(date: Date): string {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' }).format(date);
  }

  private formatearMoneda(amount: number): string {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount);
  }
}