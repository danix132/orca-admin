import { Component, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Pago, FormaPago } from '../../core/models/pago.model';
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
export class PagosComponent implements OnInit {
  pagos = signal<Pago[]>([]);
  filtrados = signal<Pago[]>([]);
  contratos = signal<Contrato[]>([]);
  loading = signal(true);

  readonly contratoBusqueda = signal('');
  readonly contratoSeleccionado = signal<Contrato | null>(null);
  readonly contratosFiltrados = computed(() => {
    const term = this.contratoBusqueda().trim().toLocaleLowerCase();
    return this.contratos()
      .filter(c => c.status === 'Activo' && (!term || [c.clienteNombre, c.servicioNombre, c.numeroContrato, c.numeroAntena]
        .some(valor => valor?.toLocaleLowerCase().includes(term))))
      .sort((a, b) => a.clienteNombre.localeCompare(b.clienteNombre, 'es'))
      .slice(0, 30);
  });

  // Hora original del pago en edición; el backend no la actualiza al editar
  private horaPagoEdicion = '00:00:00';

  // Nombres únicos de clientes para autocompletado
  clientesNombres = computed(() => {
    const nombres = new Set(this.pagos().map(p => p.clienteNombre));
    return Array.from(nombres).sort();
  });

  filtroNombreVal = signal('');
  showDropdown = signal(false);

  sugerencias = computed(() => {
    const term = this.filtroNombreVal().toLowerCase();
    const todas = this.clientesNombres();
    if (!term) return todas.slice(0, 15); // Si no hay texto, solo mostrar las primeras 15
    return todas.filter(n => n.toLowerCase().includes(term)).slice(0, 15);
  });

  seleccionarCliente(nombre: string): void {
    this.filtroForm.patchValue({ nombre });
    this.showDropdown.set(false);
  }

  hideDropdownDelay(): void {
    setTimeout(() => this.showDropdown.set(false), 200); // 200ms de retraso para permitir el click
  }

  showModal = signal(false);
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

  load(): void {
    this.loading.set(true);
    this.pagosService.getAll().subscribe({
      next: (data) => {
        this.pagos.set(data);
        this.filtrados.set(data);
        this.loading.set(false);
      },
    });
  }

  buscar(): void {
    const f = this.filtroForm.value;
    this.pagosService.filter({
      mes: f.mes || undefined,
      anio: f.anio ? Number(f.anio) : undefined,
    }).subscribe(data => {
      const nombre = (f.nombre || '').trim().toLowerCase();
      const filtradoPorNombre = nombre
        ? data.filter((p) => p.clienteNombre.toLowerCase().includes(nombre))
        : data;

      this.filtrados.set(filtradoPorNombre);
      this.currentPage.set(1);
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
    this.filtroForm.reset();
    this.filtrados.set(this.pagos());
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
  }

  openEdit(p: Pago): void {
    this.editingId.set(p.id);
    this.horaPagoEdicion = p.fechaPago.slice(11, 19) || '00:00:00';
    this.form.patchValue({ ...p, fechaPago: p.fechaPago.slice(0, 10), incluirIva: p.iva > 0 });
    this.contratoBusqueda.set('');
    this.contratoSeleccionado.set(this.contratos().find(c => c.id === p.contratoId) ?? null);
    this.showModal.set(true);
  }

  seleccionarContrato(contrato: Contrato): void {
    this.contratoSeleccionado.set(contrato);
    this.form.controls.contratoId.setValue(contrato.id);
  }

  cambiarContrato(): void {
    this.contratoSeleccionado.set(null);
    this.contratoBusqueda.set('');
    this.ultimoPagoInfo.set('');
    this.form.controls.contratoId.setValue(0);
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

    const fecha = new Date();
    const fechaStr = fecha.toLocaleString('es-MX', { 
      day: 'numeric', 
      month: 'long', 
      year: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit' 
    });

    const folio = `S${fecha.getFullYear()}${String(fecha.getMonth() + 1).padStart(2, '0')}${String(fecha.getDate()).padStart(2, '0')}-${pago.id}`;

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
            <span class="value">${folio}</span>
          </div>
          <div class="info-row">
            <span class="label">Cliente:</span>
            <span class="value">${pago.clienteNombre}</span>
          </div>
          <div class="info-row">
            <span class="label">Domicilio:</span>
            <span class="value">-</span>
          </div>
          <div class="info-row">
            <span class="label">No. de antena:</span>
            <span class="value">${pago.numeroAntena}</span>
          </div>
          <div class="info-row">
            <span class="label">Mes de pago:</span>
            <span class="value">${pago.mes}</span>
          </div>
          <div class="info-row">
            <span class="label">Observaciones:</span>
            <span class="value">${pago.observaciones || ''}</span>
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
              <td>$ ${pago.monto.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
        
        <div class="divider2"></div>
        
        <div class="totals-wrap">
          <div class="totals">
            <div class="totals-row">
              <span>Descuento</span>
              <span>$ ${pago.descuento.toFixed(2)}</span>
            </div>
            <div class="totals-row">
              <span>Total</span>
              <span>$ ${pago.total.toFixed(2)}</span>
            </div>
          </div>
        </div>
        
        <div class="footer-bar">
          Fecha: ${fechaStr} | IVA Incluido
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
            <span class="value">${folio}</span>
          </div>
          <div class="info-row">
            <span class="label">Cliente:</span>
            <span class="value">${pago.clienteNombre}</span>
          </div>
          <div class="info-row">
            <span class="label">Domicilio:</span>
            <span class="value">-</span>
          </div>
          <div class="info-row">
            <span class="label">No. de antena:</span>
            <span class="value">${pago.numeroAntena}</span>
          </div>
          <div class="info-row">
            <span class="label">Mes de pago:</span>
            <span class="value">${pago.mes}</span>
          </div>
          <div class="info-row">
            <span class="label">Observaciones:</span>
            <span class="value">${pago.observaciones || ''}</span>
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
              <td>$ ${pago.monto.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
        
        <div class="divider2"></div>
        
        <div class="totals-wrap">
          <div class="totals">
            <div class="totals-row">
              <span>Descuento</span>
              <span>$ ${pago.descuento.toFixed(2)}</span>
            </div>
            <div class="totals-row">
              <span>Total</span>
              <span>$ ${pago.total.toFixed(2)}</span>
            </div>
          </div>
        </div>
        
        <div class="footer-bar">
          Fecha: ${fechaStr} | IVA Incluido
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

    printWindow.document.open();
    printWindow.document.write(ticketHTML);
    printWindow.document.close();
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const id = this.editingId();

    if (id) {
      const { iva, total } = this.calculado;
      const fechaPago = `${v.fechaPago}T${this.horaPagoEdicion}`;
      this.pagosService.update(id, { ...v, fechaPago, iva, total, formaPago: v.formaPago as FormaPago }).subscribe(() => {
        this.notifications.success('Pago actualizado.');
        this.showModal.set(false);
        this.load();
      });
    } else {
      const ahora = new Date();
      const hora = [ahora.getHours(), ahora.getMinutes(), ahora.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
      this.pagosService.create({ ...v, fechaPago: `${v.fechaPago}T${hora}` }).subscribe(() => {
        this.notifications.success('Pago registrado correctamente.');
        this.showModal.set(false);
        this.load();
      });
    }
  }

  confirmDelete(): void {
    const id = this.deletingId();
    if (!id) return;
    this.pagosService.delete(id).subscribe(() => {
      this.notifications.success('Pago eliminado.');
      this.showConfirm.set(false);
      this.load();
    });
  }

  hasError(field: string, error: string): boolean {
    const ctrl = this.form.get(field);
    return !!(ctrl?.touched && ctrl?.hasError(error));
  }
}
