import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Cliente } from '../../core/models/cliente.model';
import { Contrato } from '../../core/models/contrato.model';
import { Antena, Sectorial } from '../../core/models/antena.model';
import { ClientesService } from '../../core/services/clientes.service';
import { ContratosService } from '../../core/services/contratos.service';
import { AntenasService } from '../../core/services/antenas.service';
import { SectorialesService } from '../../core/services/sectoriales.service';
import { NotificationService } from '../../core/services/notification.service';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ActionDropdownComponent } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { ToggleSwitchComponent } from '../../shared/components/toggle-switch/toggle-switch.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { MapPickerComponent } from '../../shared/components/map-picker/map-picker.component';
import { uploadFileToFirebaseStorage } from '../../core/services/firebase-storage.util';
import { DropdownAction } from '../../shared/components/action-dropdown/action-dropdown.component';
import { DashboardService } from '../../core/services/dashboard.service';

@Component({
  selector: 'app-clientes',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    StatusBadgeComponent, PaginationComponent, ActionDropdownComponent,
    ConfirmDialogComponent, ModalComponent, ToggleSwitchComponent, EmptyStateComponent,
    MapPickerComponent
  ],
  templateUrl: './clientes.component.html',
  styleUrl: './clientes.component.scss',
})
export class ClientesComponent implements OnInit {
  clientes = signal<Cliente[]>([]);
  filtrados = signal<Cliente[]>([]);
  loading = signal(true);

  showModal = signal(false);
  showConfirm = signal(false);
  showFotoModal = signal(false);
  showDocsModal = signal(false);
  showUbicacionModal = signal(false);
  showRedModal = signal(false);
  contratosRed = signal<Contrato[]>([]);
  antenas = signal<Antena[]>([]);
  sectoriales = signal<Sectorial[]>([]);
  sectorialesFiltradas = signal<Sectorial[]>([]);
  clienteRed = signal<Cliente | null>(null);
  editingId = signal<number | null>(null);
  deletingId = signal<number | null>(null);

  currentPage = signal(1);
  readonly pageSize = 10;
  private readonly clientesAtrasoIds = signal<Set<number> | null>(null);
  readonly filtroAtrasoTitulo = signal<string | null>(null);
  readonly filtroContrato = signal<'todos' | 'con' | 'sin'>('todos');
  readonly filtroEstado = signal<'todos' | 'activos' | 'inactivos'>('todos');

  searchTerm = '';

  readonly accionesCliente: DropdownAction[] = [
    { label: 'Asignar antena / sectorial', icon: 'bi-wifi', action: 'red' },
    { label: 'Editar', icon: 'bi-pencil', action: 'edit' },
    { label: 'Eliminar', icon: 'bi-trash', action: 'delete', danger: true },
  ];

  // Cliente actual para vista de foto/ubicación
  clienteActual = signal<Cliente | null>(null);  docActualUrl = signal<string | undefined>(undefined);
  docActualTitulo = signal<string>('');
  readonly form = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    apellidos: ['', Validators.required],
    direccion: ['', Validators.required],
    comunidad: ['', Validators.required],
    telefono: [''],
    activo: [true],
  });

  readonly redForm = this.fb.nonNullable.group({
    contratoId: [0, Validators.min(1)],
    antenaId: [0, Validators.min(1)],
    sectorialId: [0, Validators.min(1)],
  });

  // Archivos de imágenes
  ineFrenteFile = signal<File | null>(null);
  ineReversoFile = signal<File | null>(null);
  fotoCasaFile = signal<File | null>(null);
  reciboLuzFile = signal<File | null>(null);

  // URLs para vista previa
  ineFrentePreview = signal<string | null>(null);
  ineReversoPreview = signal<string | null>(null);
  fotoCasaPreview = signal<string | null>(null);
  reciboLuzPreview = signal<string | null>(null);

  // Coordenadas del mapa
  selectedLat = signal<number | null>(null);
  selectedLng = signal<number | null>(null);

  constructor(
    private readonly clientesService: ClientesService,
    private readonly dashboardService: DashboardService,
    private readonly route: ActivatedRoute,
    private readonly contratosService: ContratosService,
    private readonly antenasService: AntenasService,
    private readonly sectorialesService: SectorialesService,
    private readonly notifications: NotificationService,
    private readonly fb: FormBuilder,
  ) {}

  ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      const nivel = params.get('atraso');
      const titulos: Record<string, string> = {
        'al-corriente': 'Al corriente',
        '1-mes': '1 mes de atraso',
        '2-meses': '2 meses de atraso',
        '3-mas': '3+ meses de atraso',
      };
      if (!nivel) {
        this.clientesAtrasoIds.set(null);
        this.filtroAtrasoTitulo.set(null);
        this.load();
      } else if (titulos[nivel]) {
        this.loading.set(true);
        this.filtroAtrasoTitulo.set(titulos[nivel]);
        this.dashboardService.getClientesAtraso(nivel).subscribe({
          next: ids => {
            this.clientesAtrasoIds.set(new Set(ids));
            this.load();
          },
          error: () => {
            this.loading.set(false);
            this.notifications.error('No se pudieron cargar los clientes con atraso.');
          },
        });
      } else {
        this.clientesAtrasoIds.set(new Set());
        this.filtroAtrasoTitulo.set('Filtro de atraso no válido');
        this.load();
      }
    });
    this.contratosService.getAll().subscribe(data => this.contratosRed.set(data));
    this.antenasService.getAll().subscribe(data => this.antenas.set(data.filter(a => a.activo)));
    this.sectorialesService.getAll().subscribe(data => {
      this.sectoriales.set(data.filter(s => s.activo));
      this.actualizarSectoriales(Number(this.redForm.controls.antenaId.value));
    });
  }

  load(): void {
    this.loading.set(true);
    this.clientesService.getAll().subscribe({
      next: (data) => {
        this.clientes.set(data);
        this.aplicarFiltros();
        this.loading.set(false);
      },
    });
  }

  onSearch(event: Event): void {
    const term = (event.target as HTMLInputElement).value;
    this.searchTerm = term;
    this.aplicarFiltros();
  }

  private aplicarFiltros(): void {
    const term = this.searchTerm.trim().toLocaleLowerCase();
    const ids = this.clientesAtrasoIds();
    const contrato = this.filtroContrato();
    const estado = this.filtroEstado();

    this.filtrados.set(this.clientes().filter(cliente => {
      const coincideBusqueda = !term || [cliente.nombre, cliente.apellidos, cliente.telefono, cliente.direccion]
        .some(valor => valor?.toLocaleLowerCase().includes(term));
      const coincideAtraso = !ids || ids.has(cliente.id);
      const coincideContrato = contrato === 'todos'
        || cliente.tieneContrato === (contrato === 'con');
      const coincideEstado = estado === 'todos'
        || cliente.activo === (estado === 'activos');

      return coincideBusqueda && coincideAtraso && coincideContrato && coincideEstado;
    }));
    this.currentPage.set(1);
  }

  get paginados(): Cliente[] {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filtrados().slice(start, start + this.pageSize);
  }

  openNew(): void {
    this.editingId.set(null);
    this.form.reset({ activo: true });
    this.clearFileInputs();
    this.showModal.set(true);
  }

  openEdit(c: Cliente): void {
    this.editingId.set(c.id);
    this.form.patchValue(c);
    this.clearFileInputs();
    // Cargar previews existentes
    if (c.ineFrenteUrl) this.ineFrentePreview.set(c.ineFrenteUrl);
    if (c.ineReversoUrl) this.ineReversoPreview.set(c.ineReversoUrl);
    if (c.fotoCasaUrl) this.fotoCasaPreview.set(c.fotoCasaUrl);
    if (c.reciboUrl) this.reciboLuzPreview.set(c.reciboUrl);
    // Cargar coordenadas
    if (c.latitud) this.selectedLat.set(c.latitud);
    if (c.longitud) this.selectedLng.set(c.longitud);
    this.showModal.set(true);
  }

  onAction(action: string, c: Cliente): void {
    if (action === 'edit') this.openEdit(c);
    if (action === 'delete') { this.deletingId.set(c.id); this.showConfirm.set(true); }
    if (action === 'red') this.openRedAssignment(c);
  }

  openRedAssignment(cliente: Cliente): void {
    const contratosActivos = this.contratosRed().filter(c => c.clienteId === cliente.id && c.status === 'Activo');
    if (contratosActivos.length === 0) {
      this.notifications.error('El cliente no tiene un contrato activo para asignar antena y sectorial.');
      return;
    }
    this.clienteRed.set(cliente);
    this.contratosRed.set(contratosActivos);
    const contrato = contratosActivos[0];
    const antennaId = Number(contrato.antenaId) || 0;
    this.redForm.setValue({ contratoId: contrato.id, antenaId: antennaId, sectorialId: Number(contrato.sectorialId) || 0 });
    this.actualizarSectoriales(antennaId);
    this.showRedModal.set(true);
  }

  cambiarContratoRed(event: Event): void {
    const contrato = this.contratosRed().find(c => c.id === Number((event.target as HTMLSelectElement).value));
    if (!contrato) return;
    const antennaId = Number(contrato.antenaId) || 0;
    this.redForm.patchValue({ antenaId: antennaId, sectorialId: Number(contrato.sectorialId) || 0 });
    this.actualizarSectoriales(antennaId);
  }

  cambiarAntenaRed(event: Event): void {
    const antennaId = Number((event.target as HTMLSelectElement).value) || 0;
    this.redForm.patchValue({ antenaId: antennaId, sectorialId: 0 });
    this.actualizarSectoriales(antennaId);
  }

  actualizarSectoriales(antennaId: number): void {
    this.sectorialesFiltradas.set(this.sectoriales().filter(s => s.antenaId === antennaId));
  }

  guardarAsignacionRed(): void {
    if (this.redForm.invalid) { this.redForm.markAllAsTouched(); return; }
    const { contratoId, antenaId, sectorialId } = this.redForm.getRawValue();
    this.contratosService.assignNetwork(contratoId, antenaId, sectorialId).subscribe({
      next: () => {
        this.notifications.success('Antena y sectorial asignadas al contrato.');
        this.showRedModal.set(false);
        this.contratosService.getAll().subscribe(data => this.contratosRed.set(data));
      },
      error: () => this.notifications.error('No se pudo guardar la asignación de red.'),
    });
  }

  async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const val = this.form.getRawValue();
    const id = this.editingId();

    // Preparar datos con archivos y coordenadas
    const clienteData: any = { ...val };

    const storageFolder = `clientes/${id ?? `nuevo-${Date.now()}`}`;

    try {
      const uploads = await Promise.all([
        this.ineFrenteFile()
          ? uploadFileToFirebaseStorage(`${storageFolder}/ine-frente`, this.ineFrenteFile()!)
          : Promise.resolve(this.ineFrentePreview()),
        this.ineReversoFile()
          ? uploadFileToFirebaseStorage(`${storageFolder}/ine-reverso`, this.ineReversoFile()!)
          : Promise.resolve(this.ineReversoPreview()),
        this.fotoCasaFile()
          ? uploadFileToFirebaseStorage(`${storageFolder}/foto-casa`, this.fotoCasaFile()!)
          : Promise.resolve(this.fotoCasaPreview()),
        this.reciboLuzFile()
          ? uploadFileToFirebaseStorage(`${storageFolder}/recibo-luz`, this.reciboLuzFile()!)
          : Promise.resolve(this.reciboLuzPreview()),
      ]);

      const [ineFrenteUrl, ineReversoUrl, fotoCasaUrl, reciboUrl] = uploads;
      if (ineFrenteUrl) clienteData.ineFrenteUrl = ineFrenteUrl;
      if (ineReversoUrl) clienteData.ineReversoUrl = ineReversoUrl;
      if (fotoCasaUrl) clienteData.fotoCasaUrl = fotoCasaUrl;
      if (reciboUrl) clienteData.reciboUrl = reciboUrl;
    } catch (err) {
      this.notifications.error('No se pudieron subir uno o más archivos a Firebase Storage.');
      return;
    }
    
    // Agregar coordenadas
    if (this.selectedLat() && this.selectedLng()) {
      clienteData.latitud = this.selectedLat();
      clienteData.longitud = this.selectedLng();
    }

    if (id) {
      this.clientesService.update(id, clienteData).subscribe(() => {
        this.notifications.success('Cliente actualizado correctamente.');
        this.showModal.set(false);
        this.load();
      });
    } else {
      this.clientesService.create(clienteData).subscribe(() => {
        this.notifications.success('Cliente creado correctamente.');
        this.showModal.set(false);
        this.load();
      });
    }
  }

  confirmDelete(): void {
    const id = this.deletingId();
    if (!id) return;
    this.clientesService.delete(id).subscribe(() => {
      this.notifications.success('Cliente eliminado.');
      this.showConfirm.set(false);
      this.load();
    });
  }

  onFileSelect(event: Event, type: string): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    // Validar que sea imagen
    if (!file.type.startsWith('image/')) {
      this.notifications.error('Solo se permiten archivos de imagen.');
      return;
    }

    // Crear vista previa
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      switch(type) {
        case 'ineFrente':
          this.ineFrenteFile.set(file);
          this.ineFrentePreview.set(result);
          break;
        case 'ineReverso':
          this.ineReversoFile.set(file);
          this.ineReversoPreview.set(result);
          break;
        case 'fotoCasa':
          this.fotoCasaFile.set(file);
          this.fotoCasaPreview.set(result);
          break;
        case 'reciboLuz':
          this.reciboLuzFile.set(file);
          this.reciboLuzPreview.set(result);
          break;
      }
    };
    reader.readAsDataURL(file);
  }

  onLocationChange(location: { lat: number; lng: number }): void {
    this.selectedLat.set(location.lat);
    this.selectedLng.set(location.lng);
  }

  getCoordinatesString(): string {
    const lat = this.selectedLat();
    const lng = this.selectedLng();
    if (lat !== null && lng !== null) {
      return `${lat}, ${lng}`;
    }
    return '';
  }

  private parseDMSToDecimal(dms: string): number | null {
    // Parsear formato: 26°04'31.1"N o 108°46'08.8"W
    const dmsPattern = /(\d+)°(\d+)'([\d.]+)"([NSEW])/;
    const match = dms.match(dmsPattern);
    
    if (!match) return null;
    
    const degrees = parseFloat(match[1]);
    const minutes = parseFloat(match[2]);
    const seconds = parseFloat(match[3]);
    const direction = match[4];
    
    let decimal = degrees + (minutes / 60) + (seconds / 3600);
    
    // Si es Sur o Oeste, el valor es negativo
    if (direction === 'S' || direction === 'W') {
      decimal = -decimal;
    }
    
    return decimal;
  }

  onCoordinatesChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value.trim();
    if (!value) {
      this.selectedLat.set(null);
      this.selectedLng.set(null);
      return;
    }

    // Intentar parsear formato DMS: 26°04'31.1"N 108°46'08.8"W
    if (value.includes('°')) {
      const parts = value.split(/\s+/);
      if (parts.length >= 2) {
        const lat = this.parseDMSToDecimal(parts[0]);
        const lng = this.parseDMSToDecimal(parts[1]);
        
        if (lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          this.selectedLat.set(lat);
          this.selectedLng.set(lng);
        }
      }
      return;
    }

    // Parsear formato decimal: "lat, lng"
    const parts = value.split(',').map(p => p.trim());
    if (parts.length === 2) {
      const lat = parseFloat(parts[0]);
      const lng = parseFloat(parts[1]);
      
      if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        this.selectedLat.set(lat);
        this.selectedLng.set(lng);
      }
    }
  }

  removeFile(type: string): void {
    switch(type) {
      case 'ineFrente':
        this.ineFrenteFile.set(null);
        this.ineFrentePreview.set(null);
        break;
      case 'ineReverso':
        this.ineReversoFile.set(null);
        this.ineReversoPreview.set(null);
        break;
      case 'fotoCasa':
        this.fotoCasaFile.set(null);
        this.fotoCasaPreview.set(null);
        break;
      case 'reciboLuz':
        this.reciboLuzFile.set(null);
        this.reciboLuzPreview.set(null);
        break;
    }
  }

  clearFileInputs(): void {
    this.ineFrenteFile.set(null);
    this.ineReversoFile.set(null);
    this.fotoCasaFile.set(null);
    this.reciboLuzFile.set(null);
    this.ineFrentePreview.set(null);
    this.ineReversoPreview.set(null);
    this.fotoCasaPreview.set(null);
    this.reciboLuzPreview.set(null);
    this.selectedLat.set(null);
    this.selectedLng.set(null);
  }

  verFotoCasa(cliente: Cliente): void {
    this.clienteActual.set(cliente);
    this.showFotoModal.set(true);
  }

  verDocumento(cliente: Cliente, tipo: 'casa' | 'ine1' | 'ine2' | 'recibo'): void {
    this.clienteActual.set(cliente);
    switch(tipo) {
      case 'casa':
        this.docActualUrl.set(cliente.fotoCasaUrl);
        this.docActualTitulo.set('Foto de la Casa');
        break;
      case 'ine1':
        this.docActualUrl.set(cliente.ineFrenteUrl);
        this.docActualTitulo.set('INE (Frente)');
        break;
      case 'ine2':
        this.docActualUrl.set(cliente.ineReversoUrl);
        this.docActualTitulo.set('INE (Reverso)');
        break;
      case 'recibo':
        this.docActualUrl.set(cliente.reciboUrl);
        this.docActualTitulo.set('Comprobante de Domicilio');
        break;
    }
    this.showDocsModal.set(true);
  }

  verUbicacion(cliente: Cliente): void {
    this.clienteActual.set(cliente);
    this.showUbicacionModal.set(true);
  }

  async compartirUbicacion(): Promise<void> {
    const c = this.clienteActual();
    if (!c || c.latitud == null || c.longitud == null) {
      this.notifications.error('No hay ubicación disponible para compartir.');
      return;
    }
    const lat = c.latitud;
    const lng = c.longitud;
    const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;
    const title = `Ubicación - ${c.nombre} ${c.apellidos}`.trim();
    const text = `${title}\nDirección: ${c.direccion || '-'}\nComunidad: ${c.comunidad || '-'}\n${mapsUrl}`;

    try {
      if ((navigator as any).share) {
        await (navigator as any).share({
          title,
          text,
          url: mapsUrl,
        });
        this.notifications.success('Compartido correctamente.');
        return;
      }
    } catch (err) {
      // fallthrough to clipboard
    }

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        this.notifications.success('Enlace copiado al portapapeles.');
        return;
      }
    } catch (err) {
      // ignore
    }

    // Fallback: open Google Maps in new tab and notify
    window.open(mapsUrl, '_blank');
    this.notifications.info('Se abrió Google Maps. También puedes copiar manualmente el enlace.');
  }

  async copiarEnlaceUbicacion(): Promise<void> {
    const c = this.clienteActual();
    if (!c || c.latitud == null || c.longitud == null) {
      this.notifications.error('No hay ubicación disponible para copiar.');
      return;
    }
    const mapsUrl = `https://www.google.com/maps?q=${c.latitud},${c.longitud}`;
    try {
      await navigator.clipboard.writeText(mapsUrl);
      this.notifications.success('Enlace copiado al portapapeles.');
    } catch (err) {
      window.open(mapsUrl, '_blank');
      this.notifications.info('No se pudo copiar; se abrió Google Maps.');
    }
  }

  async copiarCoordenadas(): Promise<void> {
    const c = this.clienteActual();
    if (!c || c.latitud == null || c.longitud == null) {
      this.notifications.error('No hay coordenadas disponibles para copiar.');
      return;
    }
    const coords = `${c.latitud}, ${c.longitud}`;
    try {
      await navigator.clipboard.writeText(coords);
      this.notifications.success('Coordenadas copiadas al portapapeles.');
    } catch (err) {
      this.notifications.error('No se pudo copiar las coordenadas.');
    }
  }

  async copiarFotoUrl(): Promise<void> {
    // Reemplazado por `copiarFoto()` abajo.
  }

  async copiarFoto(): Promise<void> {
    const c = this.clienteActual();
    const url = c?.fotoCasaUrl;
    if (!url) {
      this.notifications.error('No hay foto disponible para copiar.');
      return;
    }

    let blob: Blob | null = null;

    try {
      if (url.startsWith('data:')) {
        // data:<mime>;base64,AAAA
        const match = url.match(/^data:([^;]+);base64,(.*)$/);
        if (match) {
          const mime = match[1];
          const b64 = match[2];
          const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
          blob = new Blob([bytes.buffer], { type: mime });
        }
      } else {
        try {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error('Fetch failed');
          blob = await resp.blob();
        } catch (err) {
          // si falla la descarga directa, intentar vía proxy del backend
          try {
            const proxy = `/api/proxy-image?url=${encodeURIComponent(url)}`;
            const presp = await fetch(proxy);
            if (presp.ok) {
              blob = await presp.blob();
            }
          } catch (err2) {
            blob = null;
          }
        }
      }
    } catch (err) {
      blob = null;
    }

    // Intentar copiar la imagen como imagen (ClipboardItem) - un solo elemento
    if (blob && navigator.clipboard && (navigator.clipboard as any).write && (window as any).ClipboardItem) {
      try {
        const mime = blob.type || 'image/png';
        const item = new (window as any).ClipboardItem({ [mime]: blob });
        await (navigator.clipboard as any).write([item]);
        this.notifications.success('Imagen copiada al portapapeles. Pégala en tu destino.');
        return;
      } catch (err) {
        // continúa al fallback
      }
    }

    // Fallback: copiar URL de la imagen al portapapeles
    try {
      await navigator.clipboard.writeText(url);
      if (!blob) {
        this.notifications.info('Solo se pudo copiar el enlace; la imagen no permite copia directa (CORS).');
      } else {
        this.notifications.success('Enlace de la imagen copiado al portapapeles.');
      }
    } catch (err) {
      window.open(url, '_blank');
      this.notifications.info('No se pudo copiar; se abrió la imagen en nueva pestaña.');
    }
  }

  hasError(field: string, error: string): boolean {
    const ctrl = this.form.get(field);
    return !!(ctrl?.touched && ctrl?.hasError(error));
  }
}
