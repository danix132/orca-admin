import { Component, signal, computed, OnInit, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Pago, FormaPago, CrearPagoRequest, PeriodoPago } from '../../core/models/pago.model';
import { Contrato } from '../../core/models/contrato.model';
import { PagosService } from '../../core/services/pagos.service';
import { ContratosService } from '../../core/services/contratos.service';
import { NotificationService } from '../../core/services/notification.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ActionDropdownComponent, DropdownAction } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { ToggleSwitchComponent } from '../../shared/components/toggle-switch/toggle-switch.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { matchesSearchTerms, normalizeSearchText } from '../../shared/utils/search.util';

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const FORMAS_PAGO = [
  { value: 'Efectivo', label: 'Efectivo' },
  { value: 'Tarjeta', label: 'Tarjeta de crédito o débito' },
];

@Component({
  selector: 'app-pagos',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    PaginationComponent, ActionDropdownComponent,
    ConfirmDialogComponent, ModalComponent, ToggleSwitchComponent, EmptyStateComponent
  ],
  templateUrl: './pagos.component.html',
  styleUrl: './pagos.component.scss',
})
export class PagosComponent implements OnInit, OnDestroy {
  pagos = signal<Pago[]>([]);
  filtrados = signal<Pago[]>([]);
  contratos = signal<Contrato[]>([]);
  loading = signal(true);

  readonly contratoBusqueda = signal('');
  readonly contratoSeleccionado = signal<Contrato | null>(null);
  readonly periodosPendientes = signal<PeriodoPago[]>([]);
  readonly periodosPendientesSeleccionados = signal<string[]>([]);
  readonly cargandoPeriodosPendientes = signal(false);
  readonly errorPeriodosPendientes = signal('');
  readonly pagoMultipleSeleccionado = computed(() => !this.editingId() && this.periodosPendientesSeleccionados().length > 1);
  readonly contratosFiltrados = computed(() => {
    return this.contratos()
      .filter(c => c.status === 'Activo' && matchesSearchTerms(
        [c.clienteNombre, c.servicioNombre, c.numeroContrato, c.numeroAntena],
        this.contratoBusqueda(),
      ))
      .sort((a, b) => a.clienteNombre.localeCompare(b.clienteNombre, 'es'))
      .slice(0, 30);
  });

  // Hora original del pago en edición; el backend no la actualiza al editar
  private horaPagoEdicion = '00:00:00';
  private solicitudPeriodosPendientes = 0;
  private solicitudBusqueda = 0;
  private reinicioPaginaPendiente = false;
  private ultimaActualizacion = 0;
  private ultimoAvisoError = 0;
  private temporizadorActualizacion?: number;
  private observacionAutomatica = '';

  // Nombres únicos de clientes para autocompletado
  clientesNombres = computed(() => {
    const nombres = new Set([...this.pagos(), ...this.filtrados()].map(p => p.clienteNombre));
    return Array.from(nombres).sort();
  });

  filtroNombreVal = signal('');
  showDropdown = signal(false);

  sugerencias = computed(() => {
    const term = normalizeSearchText(this.filtroNombreVal());
    const todas = this.clientesNombres();
    if (!term) return todas.slice(0, 15); // Si no hay texto, solo mostrar las primeras 15
    return todas.filter(nombre => normalizeSearchText(nombre).includes(term)).slice(0, 15);
  });

  seleccionarCliente(nombre: string): void {
    this.filtroForm.patchValue({ nombre });
    this.showDropdown.set(false);
  }

  hideDropdownDelay(): void {
    setTimeout(() => this.showDropdown.set(false), 200); // 200ms de retraso para permitir el click
  }

  showModal = signal(false);
  guardandoLote = signal(false);
  showConfirm = signal(false);
  editingId = signal<number | null>(null);
  deletingId = signal<number | null>(null);
  ultimoPagoInfo = signal<string>('');

  currentPage = signal(1);
  readonly pageSize = 10;

  readonly meses = MESES;
  readonly formasPago = FORMAS_PAGO;
  readonly aniosDisponibles = (() => {
    const anioActual = new Date().getFullYear();
    const anios = [];
    for (let i = 2024; i <= anioActual + 2; i++) {
      anios.push(i);
    }
    return anios;
  })();

  readonly dropdownActions: DropdownAction[] = [
    { label: 'Imprimir', icon: 'bi-printer', action: 'print' },
    { label: 'Editar', icon: 'bi-pencil', action: 'edit' },
    { label: 'Eliminar', icon: 'bi-trash', action: 'delete', danger: true },
  ];

  readonly filtroForm = this.fb.group({
    fechaInicio: [''],
    nombre: [''],
    mes: [''],
    anio: [''],
  });

  readonly form = this.fb.nonNullable.group({
    contratoId: [0, [Validators.required, Validators.min(1)]],
    mes: ['', Validators.required],
    anio: [new Date().getFullYear(), Validators.required],
    fechaPago: [this.getFechaHoy(), Validators.required],
    formaPago: ['Efectivo', Validators.required],
    incluirIva: [false],
    monto: [0, [Validators.required, Validators.min(0.01)]],
    descuento: [0, Validators.min(0)],
    observaciones: [''],
  });

  get periodoPagoNoCoincide(): boolean {
    const { mes, anio, fechaPago } = this.form.getRawValue();
    if (!mes || !fechaPago) return false;
    const fecha = new Date(`${fechaPago}T00:00:00`);
    return mes !== this.meses[fecha.getMonth()] || Number(anio) !== fecha.getFullYear();
  }

  constructor(
    private readonly pagosService: PagosService,
    private readonly contratosService: ContratosService,
    private readonly notifications: NotificationService,
    private readonly fb: FormBuilder,
  ) {}

  ngOnInit(): void {
    this.load();
    this.temporizadorActualizacion = window.setInterval(() => this.actualizarSiVisible(), 30_000);
    this.contratosService.getAll().subscribe(data => this.contratos.set(data));
    
    // Escuchar cambios en el filtro de nombre para búsqueda en tiempo real
    this.filtroForm.get('nombre')?.valueChanges.subscribe((val) => {
      this.filtroNombreVal.set(val || '');
      this.buscar();
    });

    // Escuchar cambios en el contratoId para calcular el siguiente mes a pagar
    this.form.get('contratoId')?.valueChanges.subscribe(contratoId => {
      const id = Number(contratoId);
      if (id > 0 && !this.editingId()) {
        this.calcularSiguienteMesPago(id);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.temporizadorActualizacion !== undefined) window.clearInterval(this.temporizadorActualizacion);
  }

  @HostListener('window:focus')
  onWindowFocus(): void {
    this.actualizarSiVisible();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.actualizarSiVisible();
  }

  private actualizarSiVisible(): void {
    if (document.visibilityState !== 'visible' || Date.now() - this.ultimaActualizacion < 5_000) return;
    this.ultimaActualizacion = Date.now();
    this.load();
  }

  load(): void {
    if (this.pagos().length === 0) this.loading.set(true);
    this.pagosService.getAll().subscribe({
      next: (data) => {
        this.pagos.set(data);
        this.loading.set(false);
        const filtros = this.filtroForm.getRawValue();
        if (Object.values(filtros).some(Boolean)) this.buscar(false);
        else this.mostrarFiltrados(data, false);
      },
      error: () => {
        this.loading.set(false);
        if (Date.now() - this.ultimoAvisoError > 120_000) {
          this.notifications.warning('No se pudo actualizar la lista de pagos. Se volverá a intentar automáticamente.');
          this.ultimoAvisoError = Date.now();
        }
      },
    });
  }

  buscar(reiniciarPagina = true): void {
    // getRawValue evita leer el valor anterior cuando se invoca desde valueChanges de un control.
    const f = this.filtroForm.getRawValue();
    if (reiniciarPagina) this.reinicioPaginaPendiente = true;
    const solicitud = ++this.solicitudBusqueda;
    this.pagosService.filter({
      fechaInicio: f.fechaInicio || undefined,
      nombre: (f.nombre || '').trim() || undefined,
      mes: f.mes || undefined,
      anio: f.anio ? Number(f.anio) : undefined,
    }).subscribe(data => {
      if (solicitud !== this.solicitudBusqueda) return;
      const reiniciar = this.reinicioPaginaPendiente;
      this.reinicioPaginaPendiente = false;
      this.mostrarFiltrados(data, reiniciar);
    }, () => {
      if (solicitud !== this.solicitudBusqueda) return;
      this.reinicioPaginaPendiente = false;
      if (Date.now() - this.ultimoAvisoError > 120_000) {
        this.notifications.warning('No se pudieron aplicar los filtros. Inténtalo de nuevo.');
        this.ultimoAvisoError = Date.now();
      }
    });
  }

  getFechaHoy(): string {
    const hoy = new Date();
    const año = hoy.getFullYear();
    const mes = String(hoy.getMonth() + 1).padStart(2, '0');
    const dia = String(hoy.getDate()).padStart(2, '0');
    return `${año}-${mes}-${dia}`;
  }

  limpiar(): void {
    // Sin emitir eventos: reset() dispara una búsqueda con filtros a medio limpiar y deja la lista filtrada.
    this.filtroForm.reset({ fechaInicio: '', nombre: '', mes: '', anio: '' }, { emitEvent: false });
    this.filtroNombreVal.set('');
    this.solicitudBusqueda++;
    this.reinicioPaginaPendiente = false;
    this.mostrarFiltrados(this.pagos(), true);
  }

  // La página solo se reinicia al cambiar filtros; en refrescos se conserva sin pasar del último número.
  private mostrarFiltrados(data: Pago[], reiniciarPagina: boolean): void {
    this.filtrados.set(data);
    const totalPaginas = Math.max(1, Math.ceil(data.length / this.pageSize));
    this.currentPage.set(reiniciarPagina ? 1 : Math.min(this.currentPage(), totalPaginas));
  }

  get paginados(): Pago[] {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filtrados().slice(start, start + this.pageSize);
  }

  get calculado(): { iva: number; total: number } {
    const v = this.form.getRawValue();
    const base = v.monto - v.descuento;
    const iva = v.incluirIva ? Math.round(base * 0.16 * 100) / 100 : 0;
    const total = Math.round((base + iva) * 100) / 100;
    return { iva, total };
  }

  openNew(): void {
    this.editingId.set(null);
    this.guardandoLote.set(false);
    this.limpiarPeriodosPendientes();
    const anioActual = new Date().getFullYear();
    this.form.reset({ 
      anio: anioActual, 
      incluirIva: false, 
      monto: 0, 
      descuento: 0, 
      contratoId: 0,
      fechaPago: this.getFechaHoy(),
      formaPago: 'Efectivo'
    });
    this.ultimoPagoInfo.set('');
    this.contratoBusqueda.set('');
    this.contratoSeleccionado.set(null);
    this.showModal.set(true);
    this.contratosService.refreshAll().subscribe({
      next: contratos => this.contratos.set(contratos),
      error: () => this.notifications.warning('No se pudieron actualizar los contratos. Inténtalo de nuevo.'),
    });
  }

  openEdit(p: Pago): void {
    this.editingId.set(p.id);
    this.limpiarPeriodosPendientes();
    this.horaPagoEdicion = p.fechaPago.slice(11, 19) || '00:00:00';
    this.form.patchValue({ ...p, fechaPago: p.fechaPago.slice(0, 10), incluirIva: p.iva > 0 });
    this.contratoBusqueda.set('');
    this.contratoSeleccionado.set(this.contratos().find(c => c.id === p.contratoId) ?? null);
    this.showModal.set(true);
  }

  seleccionarContrato(contrato: Contrato): void {
    this.contratoSeleccionado.set(contrato);
    this.form.controls.contratoId.setValue(contrato.id);
    this.cargarPeriodosPendientes(contrato.id);
  }

  cambiarContrato(): void {
    this.contratoSeleccionado.set(null);
    this.contratoBusqueda.set('');
    this.ultimoPagoInfo.set('');
    this.form.controls.contratoId.setValue(0);
    this.limpiarPeriodosPendientes();
  }

  private limpiarPeriodosPendientes(): void {
    this.solicitudPeriodosPendientes++;
    this.periodosPendientes.set([]);
    this.periodosPendientesSeleccionados.set([]);
    this.cargandoPeriodosPendientes.set(false);
    this.errorPeriodosPendientes.set('');
    this.actualizarObservacionPendiente();
  }

  private cargarPeriodosPendientes(contratoId: number): void {
    const solicitud = ++this.solicitudPeriodosPendientes;
    this.periodosPendientes.set([]);
    this.periodosPendientesSeleccionados.set([]);
    this.cargandoPeriodosPendientes.set(true);
    this.errorPeriodosPendientes.set('');
    this.pagosService.getPeriodosPendientes(contratoId).subscribe({
      next: periodos => {
        if (solicitud !== this.solicitudPeriodosPendientes) return;
        this.periodosPendientes.set(periodos);
        this.periodosPendientesSeleccionados.set(periodos.map(periodo => this.clavePeriodo(periodo)));
        if (periodos.length) this.form.patchValue({ mes: periodos[0].mes, anio: periodos[0].anio });
        this.cargandoPeriodosPendientes.set(false);
        this.actualizarObservacionPendiente();
      },
      error: () => {
        if (solicitud !== this.solicitudPeriodosPendientes) return;
        this.errorPeriodosPendientes.set('No se pudieron cargar los meses pendientes. Puedes registrar un solo mes.');
        this.cargandoPeriodosPendientes.set(false);
      },
    });
  }

  clavePeriodo(periodo: PeriodoPago): string {
    return `${periodo.anio}-${String(this.meses.indexOf(periodo.mes) + 1).padStart(2, '0')}`;
  }

  cambiarSeleccionPeriodo(periodo: PeriodoPago, event: Event): void {
    const key = this.clavePeriodo(periodo);
    const seleccionados = new Set(this.periodosPendientesSeleccionados());
    if ((event.target as HTMLInputElement).checked) seleccionados.add(key);
    else seleccionados.delete(key);
    this.periodosPendientesSeleccionados.set([...seleccionados]);
    if (seleccionados.size === 1) {
      const periodoRestante = this.periodosPendientes().find(item => this.clavePeriodo(item) === seleccionados.values().next().value);
      if (periodoRestante) this.form.patchValue({ mes: periodoRestante.mes, anio: periodoRestante.anio });
    }
    this.actualizarObservacionPendiente();
  }

  private actualizarObservacionPendiente(): void {
    const control = this.form.controls.observaciones;
    const actual = control.value.trim();
    const notaManual = this.observacionAutomatica && actual.startsWith(this.observacionAutomatica)
      ? actual.slice(this.observacionAutomatica.length).trim()
      : actual;
    const periodos = this.periodosPendientes();
    const seleccionados = this.periodosPendientesSeleccionados();
    let mensaje = '';

    if (periodos.length > 1 && seleccionados.length === 1) {
      const periodoPagado = periodos.find(item => this.clavePeriodo(item) === seleccionados[0]);
      const periodosPendientes = periodos.filter(item => !seleccionados.includes(this.clavePeriodo(item)));
      if (periodoPagado && periodosPendientes.length) {
        const nombrePeriodo = (item: PeriodoPago) => `${item.mes} ${item.anio}`;
        const mesesPendientes = periodosPendientes.map(nombrePeriodo);
        const saldoPendiente = mesesPendientes.length === 1
          ? `el mes de ${mesesPendientes[0]}`
          : `los meses de ${mesesPendientes.slice(0, -1).join(', ')} y ${mesesPendientes.at(-1)}`;
        mensaje = `Agradecemos su pago correspondiente a ${nombrePeriodo(periodoPagado)}. Le informamos que mantiene un saldo pendiente por ${saldoPendiente}. Para cualquier aclaración o plan de pago, favor de comunicarse con nosotros.`;
      }
    }

    this.observacionAutomatica = mensaje;
    control.setValue([mensaje, notaManual].filter(Boolean).join('\n\n'), { emitEvent: false });
  }

  tieneHora(p: Pago): boolean {
    const hora = p.fechaPago.slice(11, 19);
    return !!hora && hora !== '00:00:00';
  }

  onAction(action: string, p: Pago): void {
    if (action === 'print') this.printTicket(p);
    if (action === 'edit') this.openEdit(p);
    if (action === 'delete') { this.deletingId.set(p.id); this.showConfirm.set(true); }
  }

  calcularSiguienteMesPago(contratoId: number): void {
    // Obtener el contrato para sacar el precio
    const contrato = this.contratos().find(c => c.id === contratoId);
    
    if (contrato && contrato.precio) {
      this.form.patchValue({ monto: contrato.precio });
    } else {
      console.warn('No se encontró el contrato o no tiene precio:', contratoId, contrato);
    }

    // Obtener todos los pagos del contrato seleccionado
    const pagosContrato = this.pagos().filter(p => p.contratoId === contratoId);
    
    if (pagosContrato.length === 0) {
      // Si no hay pagos, usar el mes actual
      const hoy = new Date();
      const mesActual = this.meses[hoy.getMonth()];
      const anioActual = hoy.getFullYear();
      this.form.patchValue({ mes: mesActual, anio: anioActual });
      this.ultimoPagoInfo.set('Este contrato no tiene pagos registrados. Se sugiere el mes actual.');
      return;
    }

    // Encontrar el pago más reciente (mayor año y mes)
    const pagoMasReciente = pagosContrato.reduce((max, pago) => {
      const indiceMaxMes = this.meses.indexOf(max.mes);
      const indicePagoMes = this.meses.indexOf(pago.mes);
      
      if (pago.anio > max.anio || (pago.anio === max.anio && indicePagoMes > indiceMaxMes)) {
        return pago;
      }
      return max;
    });

    // Calcular el siguiente mes
    const indiceMesActual = this.meses.indexOf(pagoMasReciente.mes);
    let siguienteMes: string;
    let siguienteAnio: number;

    if (indiceMesActual === 11) { // Diciembre
      siguienteMes = this.meses[0]; // Enero
      siguienteAnio = pagoMasReciente.anio + 1;
    } else {
      siguienteMes = this.meses[indiceMesActual + 1];
      siguienteAnio = pagoMasReciente.anio;
    }

    // Establecer el siguiente mes en el formulario
    this.form.patchValue({ mes: siguienteMes, anio: siguienteAnio });
    this.ultimoPagoInfo.set(`Último pago registrado: ${pagoMasReciente.mes} ${pagoMasReciente.anio}. Se sugiere pagar: ${siguienteMes} ${siguienteAnio}.`);
  }

  printTicket(pago: Pago): void {
    const printWindow = window.open('', '_blank', 'width=850,height=1100');
    if (!printWindow) return;
    this.escribirTickets(printWindow, [pago]);
  }

  private escribirTickets(printWindow: Window, pagos: Pago[]): void {
    const printDocument = this.crearDocumentoTickets(pagos);
    if (!printDocument) return;

    printWindow.document.open();
    printWindow.document.write(`<!DOCTYPE html>${printDocument.documentElement.outerHTML}`);
    printWindow.document.close();
  }

  private crearDocumentoTickets(pagos: Pago[]): Document | null {
    if (!pagos.length) return null;

    const fecha = new Date();
    const fechaStr = fecha.toLocaleString('es-MX', { 
      day: 'numeric', 
      month: 'long', 
      year: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit' 
    });

    const folio = this.formatearFolio(pagos[0].id, fecha);

    const ticketHTML = `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Ticket Orca</title>
  <style>
    @page { size: letter portrait; margin: 0; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; background: white; color: black; }
    
    .page { width: 216mm; height: 279.4mm; background: white; }
    .page + .page { page-break-before: always; break-before: page; }
    .top-half { width: 100%; height: 139.7mm; padding: 8mm; display: flex; gap: 4mm; }
    
    /* Ticket sin borde exterior */
    .ticket { 
      flex: 1; 
      background: white; 
      padding: 4mm;
      display: flex;
      flex-direction: column;
    }
    
    /* 1. Logo centrado */
    .logo-wrap { text-align: center; margin-bottom: 2mm; }
    .logo { width: 45mm; height: auto; }
    
    /* 2. Nombre empresa */
    .company { 
      text-align: center; 
      font-size: 13px; 
      font-weight: normal; 
      color: black; 
      margin-bottom: 1mm; 
    }
    
    /* 3. Dirección */
    .address { 
      text-align: center; 
      font-size: 11px; 
      color: black; 
      margin-bottom: 2mm; 
    }
    
    /* 4. Primera línea divisoria (gris oscuro) */
    .divider { 
      border-top: 1px solid #666; 
      width: 100%; 
      margin: 2mm 0; 
    }
    
    /* 5. Datos del cliente (alineados a la izquierda) */
    .info { margin-bottom: 2mm; font-size: 12px; }
    .info-row { 
      display: flex; 
      margin-bottom: 0.8mm; 
      color: black; 
    }
    .label { font-weight: bold; min-width: 28mm; }
    .value { font-weight: normal; flex: 1; }
    
    /* 6. Espacio en blanco */
    .spacer { height: 2mm; }
    
    /* 7. Tabla - ZONA GRIS 1 (encabezado) */
    .service-table { 
      width: 100%; 
      border-collapse: collapse; 
      font-size: 12px; 
      margin-bottom: 2mm;
    }
    .service-table thead { 
      background: #d9d9d9; 
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .service-table th { 
      padding: 2mm; 
      text-align: center; 
      font-weight: bold; 
      color: black;
      border: none;
    }
    .service-table td { 
      padding: 2mm; 
      background: white; 
      color: black;
      border: none;
    }
    .service-table td:first-child { text-align: left; }
    .service-table td:last-child { text-align: right; }
    
    /* 8. Segunda línea divisoria */
    .divider2 { 
      border-top: 1px solid #666; 
      width: 100%; 
      margin: 2mm 0; 
    }
    
    /* 9. Bloque totales a la derecha - ZONAS GRISES 2 y 3 */
    .totals-wrap { 
      display: flex; 
      justify-content: flex-end; 
      margin-bottom: 2mm; 
    }
    .totals { 
      width: 35mm; 
      font-size: 12px;
    }
    .totals-row { 
      display: flex; 
      justify-content: space-between; 
      align-items: center;
      margin-bottom: 1mm;
    }
    .totals-row span:first-child { 
      background: #d9d9d9;
      padding: 1.5mm 2mm;
      font-weight: bold;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .totals-row span:last-child { 
      font-weight: bold;
      padding: 1.5mm 2mm;
    }
    
    /* 10. Barra inferior - ZONA GRIS 4 */
    .footer-bar { 
      background: #d9d9d9; 
      padding: 2mm; 
      text-align: center; 
      font-size: 12px; 
      font-weight: bold;
      color: black; 
      margin-top: auto;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    
    /* 11. Texto final */
    .copy-text { 
      text-align: center; 
      font-size: 13px; 
      font-weight: bold; 
      color: black; 
      margin-top: 2mm; 
    }
    
    .bottom-half { height: 139.7mm; }

    @media print { 
      body { margin: 0; }
      .page { margin: 0; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="top-half">
      <!-- Ticket Cliente -->
      <div class="ticket">
        <div class="logo-wrap">
          <img src="/assets/logo-orca.png" alt="Logo" class="logo">
        </div>
        
        <div class="company">Orca Comunicaciones</div>
        <div class="address">Av. 20 de Noviembre, Local 80, San Blas, El Fuerte, Sinaloa.</div>
        
        <div class="divider"></div>
        
        <div class="info">
          <div class="info-row">
            <span class="label">No. de folio:</span>
            <span class="value" data-ticket-field="folio">${folio}</span>
          </div>
          <div class="info-row">
            <span class="label">Cliente:</span>
            <span class="value" data-ticket-field="cliente">${pagos[0].clienteNombre}</span>
          </div>
          <div class="info-row">
            <span class="label">Domicilio:</span>
            <span class="value">-</span>
          </div>
          <div class="info-row">
            <span class="label">No. de antena:</span>
            <span class="value" data-ticket-field="antena">${pagos[0].numeroAntena}</span>
          </div>
          <div class="info-row">
            <span class="label">Mes de pago:</span>
            <span class="value" data-ticket-field="periodo">${pagos[0].mes} ${pagos[0].anio}</span>
          </div>
          <div class="info-row">
            <span class="label">Observaciones:</span>
            <span class="value" data-ticket-field="observaciones">${pagos[0].observaciones || ''}</span>
          </div>
        </div>
        
        <div class="spacer"></div>
        
        <table class="service-table">
          <thead>
            <tr>
              <th>SERVICIO</th>
              <th>IMPORTE</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Servicio 300</td>
              <td data-ticket-field="monto">$ ${pagos[0].monto.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
        
        <div class="divider2"></div>
        
        <div class="totals-wrap">
          <div class="totals">
            <div class="totals-row">
              <span>Descuento</span>
              <span data-ticket-field="descuento">$ ${pagos[0].descuento.toFixed(2)}</span>
            </div>
            <div class="totals-row">
              <span>Total</span>
              <span data-ticket-field="total">$ ${pagos[0].total.toFixed(2)}</span>
            </div>
          </div>
        </div>
        
        <div class="footer-bar">
          <span data-ticket-field="fecha">Fecha: ${fechaStr} | IVA Incluido</span>
        </div>
        
        <div class="copy-text">Copia Cliente</div>
      </div>
      
      <!-- Ticket Orca -->
      <div class="ticket">
        <div class="logo-wrap">
          <img src="/assets/logo-orca.png" alt="Logo" class="logo">
        </div>
        
        <div class="company">Orca Comunicaciones</div>
        <div class="address">Av. 20 de Noviembre, Local 80, San Blas, El Fuerte, Sinaloa.</div>
        
        <div class="divider"></div>
        
        <div class="info">
          <div class="info-row">
            <span class="label">No. de folio:</span>
            <span class="value" data-ticket-field="folio">${folio}</span>
          </div>
          <div class="info-row">
            <span class="label">Cliente:</span>
            <span class="value" data-ticket-field="cliente">${pagos[0].clienteNombre}</span>
          </div>
          <div class="info-row">
            <span class="label">Domicilio:</span>
            <span class="value">-</span>
          </div>
          <div class="info-row">
            <span class="label">No. de antena:</span>
            <span class="value" data-ticket-field="antena">${pagos[0].numeroAntena}</span>
          </div>
          <div class="info-row">
            <span class="label">Mes de pago:</span>
            <span class="value" data-ticket-field="periodo">${pagos[0].mes} ${pagos[0].anio}</span>
          </div>
          <div class="info-row">
            <span class="label">Observaciones:</span>
            <span class="value" data-ticket-field="observaciones">${pagos[0].observaciones || ''}</span>
          </div>
        </div>
        
        <div class="spacer"></div>
        
        <table class="service-table">
          <thead>
            <tr>
              <th>SERVICIO</th>
              <th>IMPORTE</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Servicio 300</td>
              <td data-ticket-field="monto">$ ${pagos[0].monto.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
        
        <div class="divider2"></div>
        
        <div class="totals-wrap">
          <div class="totals">
            <div class="totals-row">
              <span>Descuento</span>
              <span data-ticket-field="descuento">$ ${pagos[0].descuento.toFixed(2)}</span>
            </div>
            <div class="totals-row">
              <span>Total</span>
              <span data-ticket-field="total">$ ${pagos[0].total.toFixed(2)}</span>
            </div>
          </div>
        </div>
        
        <div class="footer-bar">
          <span data-ticket-field="fecha">Fecha: ${fechaStr} | IVA Incluido</span>
        </div>
        
        <div class="copy-text">Copia Orca</div>
      </div>
    </div>
    
    <div class="bottom-half"></div>
  </div>
  <script>
    window.onload = function() {
      window.print();
      window.onafterprint = function() { window.close(); };
    };
  </script>
</body>
</html>
    `;

    const printDocument = new DOMParser().parseFromString(ticketHTML, 'text/html');
    const pageTemplate = printDocument.querySelector<HTMLElement>('.page');
    const printScript = printDocument.body.querySelector('script');
    if (!pageTemplate) return null;
    const pages = pagos.map(pago => {
      const page = pageTemplate.cloneNode(true) as HTMLElement;
      const values: Record<string, string> = {
        folio: this.formatearFolio(pago.id, fecha),
        cliente: pago.clienteNombre,
        antena: pago.numeroAntena,
        periodo: `${pago.mes} ${pago.anio}`,
        observaciones: pago.observaciones || '',
        monto: `$ ${pago.monto.toFixed(2)}`,
        descuento: `$ ${pago.descuento.toFixed(2)}`,
        total: `$ ${pago.total.toFixed(2)}`,
        fecha: `Fecha: ${fechaStr} | IVA Incluido`,
      };
      page.querySelectorAll<HTMLElement>('[data-ticket-field]').forEach(element => {
        element.textContent = values[element.dataset['ticketField'] ?? ''] ?? '';
      });
      return page;
    });
    printDocument.body.replaceChildren(...pages, ...(printScript ? [printScript] : []));
    return printDocument;
  }

  private formatearFolio(pagoId: number, fecha: Date): string {
    return `S${fecha.getFullYear()}${String(fecha.getMonth() + 1).padStart(2, '0')}${String(fecha.getDate()).padStart(2, '0')}-${pagoId}`;
  }

  save(): void {
    if (this.guardandoLote()) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const id = this.editingId();

    if (id) {
      const { iva, total } = this.calculado;
      const fechaPago = `${v.fechaPago}T${this.horaPagoEdicion}`;
      this.guardandoLote.set(true);
      this.pagosService.update(id, { ...v, fechaPago, iva, total, formaPago: v.formaPago as FormaPago }).subscribe({
        next: () => {
          this.guardandoLote.set(false);
          this.notifications.success('Pago actualizado.');
          this.showModal.set(false);
          this.load();
        },
        error: () => this.avisarErrorGuardado('No se pudo actualizar el pago.'),
      });
    } else {
      const ahora = new Date();
      const hora = [ahora.getHours(), ahora.getMinutes(), ahora.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
      const periodos = this.periodosPendientes().filter(periodo => this.periodosPendientesSeleccionados().includes(this.clavePeriodo(periodo)));
      if (periodos.length > 1) {
        const printWindow = window.open('', '_blank', 'width=850,height=1100');
        if (!printWindow) {
          this.notifications.warning('Permite ventanas emergentes para registrar e imprimir los recibos del lote.');
          return;
        }
        printWindow.document.write('<!DOCTYPE html><html lang="es"><body>Preparando recibos...</body></html>');
        const requests: CrearPagoRequest[] = periodos.map(periodo => ({
          ...v,
          mes: periodo.mes,
          anio: periodo.anio,
          fechaPago: `${v.fechaPago}T${hora}`,
          formaPago: v.formaPago as FormaPago,
        }));
        this.guardandoLote.set(true);
        this.pagosService.createMany(requests).subscribe({
          next: pagos => {
            this.guardandoLote.set(false);
            this.notifications.success(`${pagos.length} pagos registrados, uno por cada mes.`);
            this.showModal.set(false);
            this.limpiarPeriodosPendientes();
            this.load();
            this.escribirTickets(printWindow, pagos);
          },
          error: () => {
            this.guardandoLote.set(false);
            printWindow.close();
            this.notifications.error('No se registró el lote de pagos. Inténtalo de nuevo.');
          },
        });
        return;
      }
      this.guardandoLote.set(true);
      this.pagosService.create({ ...v, fechaPago: `${v.fechaPago}T${hora}` }).subscribe({
        next: () => {
          this.guardandoLote.set(false);
          this.notifications.success('Pago registrado correctamente.');
          this.showModal.set(false);
          this.load();
        },
        error: () => this.avisarErrorGuardado('No se pudo registrar el pago.'),
      });
    }
  }

  // El pago pudo guardarse aunque falle la recarga posterior, por eso se refresca la lista.
  private avisarErrorGuardado(mensaje: string): void {
    this.guardandoLote.set(false);
    this.notifications.error(`${mensaje} Revisa la lista antes de volver a intentarlo.`);
    this.load();
  }

  confirmDelete(): void {
    const id = this.deletingId();
    if (!id) return;
    this.pagosService.delete(id).subscribe({
      next: () => {
        this.notifications.success('Pago eliminado.');
        this.showConfirm.set(false);
        this.load();
      },
      error: () => {
        this.showConfirm.set(false);
        this.notifications.error('No se pudo eliminar el pago.');
      },
    });
  }

  hasError(field: string, error: string): boolean {
    const ctrl = this.form.get(field);
    return !!(ctrl?.touched && ctrl?.hasError(error));
  }
}
