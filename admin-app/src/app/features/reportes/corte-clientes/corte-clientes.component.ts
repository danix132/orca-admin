import { Component, computed, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { catchError, forkJoin, of } from 'rxjs';
import { CorteCliente } from '../../../core/models/reporte.model';
import { ReportesService } from '../../../core/services/reportes.service';
import { matchesSearchTerms } from '../../../shared/utils/search.util';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';

type CorteColumnKey = keyof CorteCliente;
type FiltroMesesAtraso = 'un-mes' | 'dos-meses' | 'tres-o-mas';

interface CorteColumn {
  key: CorteColumnKey;
  label: string;
}

interface SectorialOrdenable {
  id: number;
  nombre: string;
  torreKey: string;
  torreNombre: string;
}

interface TorreOrdenable {
  id: string;
  nombre: string;
}

const COLUMNS: CorteColumn[] = [
  { key: 'clienteNombre', label: 'Cliente' },
  { key: 'telefono', label: 'Teléfono' },
  { key: 'antenaSectorial', label: 'Torre / sectorial' },
  { key: 'referencia', label: 'Referencia' },
  { key: 'adeudo', label: 'Mensualidad que debe' },
];

@Component({
  selector: 'app-corte-clientes',
  standalone: true,
  imports: [CommonModule, FormsModule, ModalComponent, PaginationComponent, CdkDrag, CdkDragHandle, CdkDropList],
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
  readonly filtroMesesAtraso = signal<Set<FiltroMesesAtraso>>(new Set());
  readonly ordenSectoriales = signal<number[]>([]);
  readonly ordenSectorialesBorrador = signal<number[]>([]);
  readonly torreSeleccionada = signal('');
  readonly editorOrdenAbierto = signal(false);
  readonly guardandoOrden = signal(false);
  readonly mensajeOrden = signal('');
  readonly errorOrden = signal('');
  readonly currentPage = signal(1);
  readonly pageSize = 10;
  readonly columnas = COLUMNS;

  readonly comunidades = computed(() => [...new Set(this.data().map(row => row.comunidad).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')));
  readonly antenas = computed(() => [...new Set(this.data().map(row => row.antenaSectorial).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')));
  readonly sectorialesOrdenadas = computed(() => this.crearListaSectoriales(this.ordenSectoriales()));
  readonly sectorialesBorrador = computed(() => this.crearListaSectoriales(this.ordenSectorialesBorrador()));
  readonly torresEnEdicion = computed(() => {
    const torres = new Map<string, TorreOrdenable>();
    for (const sectorial of this.sectorialesBorrador()) {
      if (!torres.has(sectorial.torreKey)) torres.set(sectorial.torreKey, { id: sectorial.torreKey, nombre: sectorial.torreNombre });
    }
    return [...torres.values()];
  });
  readonly torreSeleccionadaNombre = computed(() => this.torresEnEdicion().find(torre => torre.id === this.torreSeleccionada())?.nombre ?? '');
  readonly sectorialesEnEdicion = computed(() => this.sectorialesBorrador().filter(sectorial => sectorial.torreKey === this.torreSeleccionada()));
  readonly filasFiltradas = computed(() => {
    const community = this.comunidadFiltro();
    const antenna = this.antenaFiltro();
    const monthsFilter = this.filtroMesesAtraso();
    const posiciones = new Map(this.ordenSectoriales().map((id, index) => [id, index]));
    return this.data().filter(row => {
      const matchesTerm = matchesSearchTerms(
        [row.clienteNombre, row.telefono, row.numeroContrato, row.numeroAntena],
        this.busqueda(),
      );
      const matchesMonths = monthsFilter.size === 0
        || (monthsFilter.has('un-mes') && row.mesesAtraso === 1)
        || (monthsFilter.has('dos-meses') && row.mesesAtraso === 2)
        || (monthsFilter.has('tres-o-mas') && row.mesesAtraso >= 3);
      return matchesTerm && matchesMonths && (!community || row.comunidad === community)
        && (!antenna || row.antenaSectorial === antenna);
    }).sort((a, b) => {
      const posicionA = posiciones.get(a.sectorialId) ?? Number.MAX_SAFE_INTEGER;
      const posicionB = posiciones.get(b.sectorialId) ?? Number.MAX_SAFE_INTEGER;
      return posicionA - posicionB
        || a.comunidad.localeCompare(b.comunidad, 'es')
        || a.clienteNombre.localeCompare(b.clienteNombre, 'es')
        || a.contratoId - b.contratoId;
    });
  });
  readonly filasPagina = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filasFiltradas().slice(start, start + this.pageSize);
  });
  readonly deudaTotal = computed(() => this.filasFiltradas().reduce((total, row) => total + row.adeudo, 0));

  constructor(private readonly reportesService: ReportesService) {}

  private crearListaSectoriales(orden: number[]): SectorialOrdenable[] {
    const sectoriales = new Map<number, SectorialOrdenable>();
    for (const row of this.data()) {
      if (row.sectorialId > 0) {
        const torreId = Number(row.torreId || 0);
        const torreNombre = row.torreNombre || 'Sin torre asignada';
        sectoriales.set(row.sectorialId, {
          id: row.sectorialId,
          nombre: row.sectorialNombre || row.antenaSectorial || `Sectorial ${row.sectorialId}`,
          torreKey: torreId > 0 ? `id:${torreId}` : `nombre:${torreNombre}`,
          torreNombre,
        });
      }
    }
    const posiciones = new Map(orden.map((id, index) => [id, index]));
    return [...sectoriales.values()].sort((a, b) => {
      const posicionA = posiciones.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const posicionB = posiciones.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return posicionA - posicionB || a.nombre.localeCompare(b.nombre, 'es');
    });
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      reporte: this.reportesService.getClientesCorte(),
      orden: this.reportesService.getOrdenCorteClientes().pipe(catchError(() => {
        this.errorOrden.set('No se pudo cargar el orden compartido. Se muestra el orden alfabético.');
        return of({ ordenSectoriales: [] });
      })),
    }).subscribe({
      next: ({ reporte, orden }) => {
        this.data.set(reporte.data);
        this.ordenSectoriales.set(this.completarOrden(orden.ordenSectoriales, reporte.data));
        this.currentPage.set(1);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('No se pudo cargar la lista de clientes con atraso.');
        this.loading.set(false);
      },
    });
  }

  actualizarBusqueda(value: string): void {
    this.busqueda.set(value);
    this.currentPage.set(1);
  }

  actualizarComunidad(value: string): void {
    this.comunidadFiltro.set(value);
    this.currentPage.set(1);
  }

  actualizarAntena(value: string): void {
    this.antenaFiltro.set(value);
    this.currentPage.set(1);
  }

  actualizarFiltroMesesAtraso(filtro: FiltroMesesAtraso, checked: boolean): void {
    const selected = new Set(this.filtroMesesAtraso());
    if (checked) selected.add(filtro);
    else selected.delete(filtro);
    this.filtroMesesAtraso.set(selected);
    this.currentPage.set(1);
  }

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.comunidadFiltro.set('');
    this.antenaFiltro.set('');
    this.filtroMesesAtraso.set(new Set());
    this.currentPage.set(1);
  }

  abrirEditorOrden(): void {
    this.ordenSectorialesBorrador.set([...this.ordenSectoriales()]);
    this.torreSeleccionada.set(this.torresEnEdicion()[0]?.id ?? '');
    this.mensajeOrden.set('');
    this.errorOrden.set('');
    this.editorOrdenAbierto.set(true);
  }

  cerrarEditorOrden(): void {
    if (this.guardandoOrden()) return;
    this.ordenSectorialesBorrador.set([...this.ordenSectoriales()]);
    this.editorOrdenAbierto.set(false);
  }

  moverSectorialArrastrando(event: Pick<CdkDragDrop<SectorialOrdenable[]>, 'previousIndex' | 'currentIndex'>): void {
    this.reordenarSectoriales(this.sectorialesEnEdicion().map(sectorial => sectorial.id), event.previousIndex, event.currentIndex);
  }

  cambiarPosicionTorre(torreKey: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    const torres = this.torresEnEdicion();
    const indiceActual = torres.findIndex(torre => torre.id === torreKey);
    const posicion = Number(input.value);
    if (indiceActual < 0) return;
    if (!Number.isInteger(posicion) || posicion < 1 || posicion > torres.length) {
      input.value = String(indiceActual + 1);
      return;
    }
    this.reordenarTorres(indiceActual, posicion - 1);
  }

  seleccionarTorre(torreKey: string): void {
    this.torreSeleccionada.set(torreKey);
  }

  private reordenarTorres(previousIndex: number, currentIndex: number): void {
    if (previousIndex === currentIndex || this.guardandoOrden()) return;
    const torres = [...this.torresEnEdicion()];
    if (previousIndex < 0 || currentIndex < 0 || previousIndex >= torres.length || currentIndex >= torres.length) return;
    moveItemInArray(torres, previousIndex, currentIndex);
    const sectoriales = this.sectorialesBorrador();
    this.ordenSectorialesBorrador.set(torres.flatMap(torre =>
      sectoriales.filter(sectorial => sectorial.torreKey === torre.id).map(sectorial => sectorial.id)
    ));
    this.mensajeOrden.set('');
  }

  private reordenarSectoriales(ids: number[], previousIndex: number, currentIndex: number): void {
    if (previousIndex === currentIndex || this.guardandoOrden()) return;
    const orden = [...this.ordenSectorialesBorrador()];
    const idsDeLaTorre = new Set(ids);
    const posiciones = orden.reduce<number[]>((indices, id, index) => {
      if (idsDeLaTorre.has(id)) indices.push(index);
      return indices;
    }, []);
    if (posiciones.length !== ids.length || previousIndex < 0 || currentIndex < 0 || currentIndex >= posiciones.length) return;
    const ordenDeLaTorre = posiciones.map(index => orden[index]);
    moveItemInArray(ordenDeLaTorre, previousIndex, currentIndex);
    const ordenRestante = orden.filter(id => !idsDeLaTorre.has(id));
    ordenRestante.splice(posiciones[0], 0, ...ordenDeLaTorre);
    this.ordenSectorialesBorrador.set(ordenRestante);
    this.mensajeOrden.set('');
  }

  manejarTecladoOrden(event: KeyboardEvent, id: number): void {
    if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key) || this.guardandoOrden()) return;
    event.preventDefault();
    const sectoriales = this.sectorialesEnEdicion().map(sectorial => sectorial.id);
    const indice = sectoriales.indexOf(id);
    const nuevoIndice = indice + (event.key === 'ArrowUp' ? -1 : 1);
    if (indice < 0 || nuevoIndice < 0 || nuevoIndice >= sectoriales.length) return;
    this.reordenarSectoriales(sectoriales, indice, nuevoIndice);
  }

  guardarOrden(): void {
    this.guardandoOrden.set(true);
    this.mensajeOrden.set('');
    this.errorOrden.set('');
    this.reportesService.guardarOrdenCorteClientes(this.ordenSectorialesBorrador()).subscribe({
      next: ({ ordenSectoriales }) => {
        const ordenCompleto = this.completarOrden(ordenSectoriales, this.data());
        this.ordenSectoriales.set(ordenCompleto);
        this.ordenSectorialesBorrador.set(ordenCompleto);
        this.editorOrdenAbierto.set(false);
        this.mensajeOrden.set('Orden guardado y compartido con todos los equipos.');
        this.guardandoOrden.set(false);
      },
      error: () => {
        this.errorOrden.set('No se pudo guardar el orden compartido.');
        this.guardandoOrden.set(false);
      },
    });
  }

  private completarOrden(ordenGuardado: number[], filas: CorteCliente[]): number[] {
    const nombres = new Map<number, string>();
    const torresPorSectorial = new Map<number, string>();
    for (const row of filas) {
      if (row.sectorialId > 0) {
        const torreId = Number(row.torreId || 0);
        const torreNombre = row.torreNombre || 'Sin torre asignada';
        nombres.set(row.sectorialId, row.sectorialNombre || row.antenaSectorial || `Sectorial ${row.sectorialId}`);
        torresPorSectorial.set(row.sectorialId, torreId > 0 ? `id:${torreId}` : `nombre:${torreNombre}`);
      }
    }
    const disponibles = new Set(nombres.keys());
    const guardados = [...new Set(ordenGuardado)].filter(id => disponibles.has(id));
    const nuevos = [...disponibles].filter(id => !guardados.includes(id))
      .sort((a, b) => nombres.get(a)!.localeCompare(nombres.get(b)!, 'es'));
    const torres = new Map<string, number[]>();
    for (const id of [...guardados, ...nuevos]) {
      const torre = torresPorSectorial.get(id) ?? `id:${id}`;
      if (!torres.has(torre)) torres.set(torre, []);
      torres.get(torre)!.push(id);
    }
    return [...torres.values()].flat();
  }

  mostrarValor(row: CorteCliente, key: CorteColumnKey): string {
    const value = row[key];
    if (key === 'adeudo') {
      const adeudo = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value) || 0);
      return `${adeudo}\n${row.mesesPendientes.join(', ')}`;
    }
    if (key === 'mesesAtraso') {
      return `${value} ${value === 1 ? 'mes' : 'meses'}`;
    }
    return value === null || value === undefined || value === '' ? '-' : String(value);
  }

  async exportar(): Promise<void> {
    const columns = this.columnas;
    const filasExportadas = this.filasFiltradas();
    const adeudoExportado = filasExportadas.reduce((total, row) => total + row.adeudo, 0);

    const printedAt = new Date();
    this.fechaImpresion.set(this.formatearFecha(printedAt));
    const exceljsModule = await import('exceljs') as typeof import('exceljs') & { default?: typeof import('exceljs') };
    const ExcelJS = exceljsModule.default ?? exceljsModule;
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Corte de clientes');
    worksheet.columns = columns.map(column => ({ key: column.key, width: this.anchoColumna(column.key) }));

    worksheet.addRow(['LISTA DE CORTE DE CLIENTES']);
    worksheet.addRow([`Fecha de impresión: ${this.formatearFecha(printedAt)}`]);
    worksheet.addRow([`Contratos con atraso: ${filasExportadas.length} | Adeudo estimado: ${this.formatearMoneda(adeudoExportado)}`]);
    const header = worksheet.addRow(columns.map(column => column.label));
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
    const filasPorTorre = new Map<string, CorteCliente[]>();
    for (const row of filasExportadas) {
      const torre = row.torreNombre.trim() || 'Sin torre';
      const filas = filasPorTorre.get(torre) ?? [];
      filas.push(row);
      filasPorTorre.set(torre, filas);
    }
    for (const [indice, filas] of [...filasPorTorre.values()].entries()) {
      if (indice > 0) worksheet.addRow(Array(columns.length).fill(null));
      for (const row of filas) {
        const excelRow = worksheet.addRow(columns.map(column => {
          if (column.key === 'adeudo') {
            return `${this.formatearMoneda(row.adeudo)}\n${row.mesesPendientes.join(', ')}`;
          }
          return String(row[column.key] ?? '');
        }));
        excelRow.height = 30;
        if (row.mesesAtraso >= 1) {
          const color = row.mesesAtraso === 1 ? 'FFFFEB9C' : row.mesesAtraso === 2 ? 'FFFFC000' : 'FFFF0000';
          excelRow.eachCell(cell => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
            if (row.mesesAtraso >= 3) cell.font = { color: { argb: 'FFFFFFFF' } };
          });
        }
      }
    }

    for (let row = 1; row <= 3; row++) {
      if (columns.length > 1) worksheet.mergeCells(row, 1, row, columns.length);
    }
    worksheet.getRow(1).font = { bold: true, size: 16 };
    worksheet.getRow(2).font = { italic: true, color: { argb: 'FF52616B' } };
    worksheet.views = [{ state: 'frozen', ySplit: 4 }];
    if (filasExportadas.length > 0) {
      worksheet.autoFilter = {
        from: worksheet.getCell(4, 1).address,
        to: worksheet.getCell(worksheet.rowCount, columns.length).address,
      };
    }
    columns.forEach((column, index) => {
      if (column.key === 'adeudo') {
        worksheet.getColumn(index + 1).alignment = { vertical: 'top', wrapText: true };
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
    if (key === 'clienteNombre' || key === 'antenaSectorial' || key === 'referencia') return 28;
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