import { Component, computed, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Contrato, CrearContratoRequest, DIA_COBRO, StatusContrato, TipoArchivoContrato } from '../../core/models/contrato.model';
import { Servicio } from '../../core/models/servicio.model';
import { ContratosService, normalizeSQLDate } from '../../core/services/contratos.service';
import { Cliente } from '../../core/models/cliente.model';
import { ClientesService } from '../../core/services/clientes.service';
import { ServiciosService } from '../../core/services/servicios.service';
import { AntenasService } from '../../core/services/antenas.service';
import { SectorialesService } from '../../core/services/sectoriales.service';
import { NotificationService } from '../../core/services/notification.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ActionDropdownComponent } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { MapPickerComponent } from '../../shared/components/map-picker/map-picker.component';
// StatusBadgeComponent removed from imports; not used in template
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { matchesSearchTerms } from '../../shared/utils/search.util';
import { parseCoordinates } from '../../shared/utils/coordinates.util';
import { ipv4Validator } from '../../shared/utils/network.util';

type DocumentoContrato = 'ineFrente' | 'ineReverso' | 'fotoCasa' | 'reciboLuz';
type CampoDocumento = 'ineFrenteUrl' | 'ineReversoUrl' | 'fotoCasaUrl' | 'reciboUrl';

interface ConfigDocumento {
  clave: DocumentoContrato;
  etiqueta: string;
  tipoArchivo: TipoArchivoContrato;
  campo: CampoDocumento;
  icono: string;
  color: string;
}

interface EstadoDocumento {
  archivo: File | null;
  vista: string | null;
}

const DOCUMENTOS: readonly ConfigDocumento[] = [
  { clave: 'ineFrente', etiqueta: 'INE (Frente)', tipoArchivo: 'ine-frente', campo: 'ineFrenteUrl', icono: 'bi-person-vcard', color: 'text-info' },
  { clave: 'ineReverso', etiqueta: 'INE (Reverso)', tipoArchivo: 'ine-reverso', campo: 'ineReversoUrl', icono: 'bi-person-vcard-fill', color: 'text-info' },
  { clave: 'fotoCasa', etiqueta: 'Foto de la casa', tipoArchivo: 'foto-casa', campo: 'fotoCasaUrl', icono: 'bi-house-fill', color: 'text-primary' },
  { clave: 'reciboLuz', etiqueta: 'Comprobante de domicilio', tipoArchivo: 'recibo-luz', campo: 'reciboUrl', icono: 'bi-receipt', color: 'text-warning' },
];

function documentosVacios(): Record<DocumentoContrato, EstadoDocumento> {
  return { ineFrente: { archivo: null, vista: null }, ineReverso: { archivo: null, vista: null }, fotoCasa: { archivo: null, vista: null }, reciboLuz: { archivo: null, vista: null } };
}

interface ClienteDuplicado {
  cliente: Cliente;
  contratos: Contrato[];
}

interface GrupoNombreDuplicado {
  clave: string;
  nombre: string;
  clientes: ClienteDuplicado[];
}

function normalizarNombre(nombre: string): string {
  return nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
}

@Component({
  selector: 'app-contratos',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, FormsModule,
    PaginationComponent, ActionDropdownComponent,
    ConfirmDialogComponent, ModalComponent, EmptyStateComponent, MapPickerComponent
  ],
  templateUrl: './contratos.component.html',
  styleUrl: './contratos.component.scss',
})
export class ContratosComponent implements OnInit {
  contratos = signal<Contrato[]>([]);
  filtrados = signal<Contrato[]>([]);
  clientes = signal<Cliente[]>([]);
  servicios = signal<Servicio[]>([]);
  sectorials = signal<any[]>([]);
  sectorialsFiltered = signal<any[]>([]);
  antenas = signal<any[]>([]);
  loading = signal(true);

  showModal = signal(false);
  showConfirm = signal(false);
  showDuplicados = signal(false);
  editingId = signal<number | null>(null);
  deletingId = signal<number | null>(null);
  guardando = signal(false);
  // Contratos antiguos sin antena ni sectorial: esos campos no son obligatorios al editarlos.
  sinRedAsignada = signal(false);

  readonly documentosConfig = DOCUMENTOS;
  documentos = signal<Record<DocumentoContrato, EstadoDocumento>>(documentosVacios());
  // URLs guardadas al abrir la edición; sirven para detectar qué documentos se quitaron.
  private documentosOriginales: Partial<Record<CampoDocumento, string>> = {};
  private ubicacionOriginal: { lat: number | null; lng: number | null } = { lat: null, lng: null };

  selectedLat = signal<number | null>(null);
  selectedLng = signal<number | null>(null);
  coordenadasTexto = signal('');
  coordenadasInvalidas = signal(false);

  showDocsModal = signal(false);
  showUbicacionModal = signal(false);
  contratoActual = signal<Contrato | null>(null);
  docActualUrl = signal<string | undefined>(undefined);
  docActualTitulo = signal('');
  readonly clienteActual = computed(() => {
    const clienteId = this.contratoActual()?.clienteId;
    return this.clientes().find(c => Number(c.id) === Number(clienteId)) ?? null;
  });
  // Texto listo para pegar: contrato, comunidad, torre / sectorial, referencia y enlace al mapa.
  readonly textoUbicacion = computed(() => {
    const c = this.contratoActual();
    if (!c) return '';
    const antena = c.antenaNombre || this.getAntenaNombre(c.antenaId);
    const sectorial = c.sectorialNombre || this.getSectorialNombre(c.sectorialId, c.antenaId);
    const datos: [string, string | undefined][] = [
      ['Contrato', `${c.numeroContrato || `C-${c.id}`} - ${this.getClienteNombre(c.clienteId)}`],
      ['Comunidad', this.clienteActual()?.comunidad],
      ['Torre / Sectorial', [antena, sectorial].filter(Boolean).join(' - ')],
      ['Referencia', c.referencia],
      ['Ubicación', this.tieneUbicacion(c) ? `https://www.google.com/maps?q=${c.latitud},${c.longitud}` : ''],
    ];
    return datos
      .map(([etiqueta, valor]) => [etiqueta, valor?.trim()] as const)
      .filter(([, valor]) => !!valor)
      .map(([etiqueta, valor]) => `${etiqueta}: ${valor}`)
      .join('\n');
  });

  currentPage = signal(1);
  readonly pageSize = 10;

  filtroStatus: string = '';
  filtroSearch: string = '';
  filtroServicio = 0;
  filtroDocumento: 'todos' | 'cualquiera' | 'ubicacion' | DocumentoContrato = 'todos';
  filtroUbicacion: 'todos' | 'con' | 'sin' = 'todos';

  readonly statuses: StatusContrato[] = ['Activo', 'Suspendido', 'Cancelado'];
  readonly contratosPorServicio = computed(() => {
    const conteo = new Map<number, number>();
    for (const contrato of this.contratos()) {
      const servicioId = Number(contrato.servicioId);
      conteo.set(servicioId, (conteo.get(servicioId) ?? 0) + 1);
    }
    return conteo;
  });
  readonly clientesDuplicados = computed<GrupoNombreDuplicado[]>(() => {
    const grupos = new Map<string, Cliente[]>();
    for (const cliente of this.clientes()) {
      const nombre = [cliente.nombre, cliente.apellidos].filter(Boolean).join(' ').trim();
      const clave = normalizarNombre(nombre);
      if (!clave) continue;
      const grupo = grupos.get(clave) ?? [];
      grupo.push(cliente);
      grupos.set(clave, grupo);
    }

    return [...grupos.entries()]
      .filter(([, clientes]) => clientes.length > 1)
      .map(([clave, clientes]) => ({
        clave,
        nombre: [clientes[0].nombre, clientes[0].apellidos].filter(Boolean).join(' ').trim(),
        clientes: clientes.map(cliente => ({
          cliente,
          contratos: this.contratos().filter(contrato => contrato.clienteId === cliente.id),
        })),
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  });

  readonly form = this.fb.nonNullable.group({
    clienteId: [0, [Validators.required, Validators.min(1)]],
    servicioId: [0, [Validators.required, Validators.min(1)]],
    antenaId: [0, [Validators.required, Validators.min(1)]],
    sectorialId: [0, [Validators.required, Validators.min(1)]],
    diaCobro: [DIA_COBRO, [Validators.required, Validators.min(1), Validators.max(31)]],
    fechaInicio: ['', Validators.required],
    fechaFin: [''],
    precio: [0, [Validators.required, Validators.min(0.01)]],
    status: ['Activo' as StatusContrato, Validators.required],
    ip: ['', [ipv4Validator]],
    referencia: ['', [Validators.maxLength(500)]],
  });

  constructor(
    private readonly contratosService: ContratosService,
    private readonly clientesService: ClientesService,
    private readonly serviciosService: ServiciosService,
    private readonly antenasService: AntenasService,
    private readonly sectorialesService: SectorialesService,
    private readonly notifications: NotificationService,
    private readonly fb: FormBuilder,
  ) {}

  getClienteNombre(clienteId: number): string {
    const cliente = this.clientes().find(c => Number(c.id) === Number(clienteId));
    const nombre = [cliente?.nombre, cliente?.apellidos]
      .filter(Boolean)
      .join(' ')
      .trim();
    return nombre || `Cliente #${clienteId}`;
  }

  getServicioNombre(servicioId: number): string {
    const servicio = this.servicios().find(s => Number(s.id) === Number(servicioId));
    return (servicio as any)?.nombre || (servicio as any)?.name || `Servicio #${servicioId}`;
  }

  getAntenaNombre(antenaId?: number): string {
    if (antenaId == null) return '';
    const num = Number(antenaId);
    if (!Number.isFinite(num)) return 'N/A';
    if (num <= 0) return '';
    const idNorm = String(antenaId ?? '').replace(/\D/g, '');
    // buscar por id exacto
    let antena = this.antenas().find(a => Number(a.id) === Number(antenaId));
    if (!antena) {
      // buscar por numeroAntena normalizado
      antena = this.antenas().find(a => String(a.numeroAntena ?? '').replace(/\D/g, '') === idNorm);
    }
    if (!antena) {
      // intentar coincidencia por nombre parcial
      antena = this.antenas().find(a => String(a.nombre ?? '').includes(String(antenaId)) || String(a.name ?? '').includes(String(antenaId)));
    }
    return (antena as any)?.nombre || (antena as any)?.name || `Antena ${antenaId}`;
  }

  getSectorialNombre(sectorialId?: number, antenaId?: number): string {
    if (!(Number(sectorialId) > 0)) {
      return '';
    }
    // buscar por id primero
    let sectorial = this.sectorials().find(s => Number(s.id) === Number(sectorialId));
    if (!sectorial && antenaId != null) {
      // si no hay match, intentar buscar sectoriales pertenecientes a la antena
      const byAntena = this.sectorials().filter(s => Number(s.antenaId) === Number(antenaId));
      if (byAntena.length === 1) sectorial = byAntena[0];
    }
    if (!sectorial) {
      sectorial = this.sectorials().find(s => String(s.nombre ?? '').includes(String(sectorialId)) || String(s.name ?? '').includes(String(sectorialId)));
    }
    return (sectorial as any)?.nombre || (sectorial as any)?.name || `Sectorial ${sectorialId}`;
  }

  private rebuildContracts(): void {
    const enriched = this.contratos().map(contrato => {
      const clienteNombre = this.getClienteNombre(contrato.clienteId);
      const servicioNombre = this.getServicioNombre(contrato.servicioId);
      // preferir nombres ya resueltos en el contrato, si existen y no contienen NaN
      const rawAntenaNombre = contrato.antenaNombre;
      const antenaNombre = (rawAntenaNombre && !String(rawAntenaNombre).includes('NaN'))
        ? rawAntenaNombre
        : this.getAntenaNombre(contrato.antenaId);
      const rawSectorialNombre = contrato.sectorialNombre;
      const sectorialNombre = (rawSectorialNombre && !String(rawSectorialNombre).includes('NaN'))
        ? rawSectorialNombre
        : this.getSectorialNombre(contrato.sectorialId, contrato.antenaId);

      return {
        ...contrato,
        clienteNombre,
        servicioNombre,
        antenaNombre,
        sectorialNombre,
        antenaSectorial: antenaNombre && sectorialNombre ? `${antenaNombre} - ${sectorialNombre}` : contrato.antenaSectorial,
        numeroAntena: contrato.numeroAntena || (Number.isFinite(Number(contrato.antenaId)) ? `A-${Number(contrato.antenaId)}` : undefined),
      };
    });

    this.contratos.set(enriched);
    this.aplicarFiltro(false);
  }

  ngOnInit(): void {
    this.load();
    this.clientesService.getAll().subscribe(d => {
      this.clientes.set(d);
      this.rebuildContracts();
    });
    this.serviciosService.getAll().subscribe(d => {
      this.servicios.set(d);
      this.rebuildContracts();
    });
    this.antenasService.getAll().subscribe(d => {
      this.antenas.set(d);
      this.rebuildContracts();
    });
    this.sectorialesService.getAll().subscribe(d => {
      this.sectorials.set(d);
      // inicialmente mostrar todas las sectoriales
      this.sectorialsFiltered.set(d);
      this.rebuildContracts();
    });

    this.form.get('servicioId')?.valueChanges.subscribe(id => {
      const serv = this.servicios().find(s => s.id === Number(id));
      if (serv) this.form.patchValue({ precio: serv.precio });
    });

    // Cuando cambie la antena seleccionada, filtrar las sectoriales disponibles
    this.form.get('antenaId')?.valueChanges.subscribe(id => {
      const aId = Number(id) || 0;
      if (aId > 0) {
        this.sectorialsFiltered.set(this.sectorials().filter(s => Number(s.antenaId) === aId));
      } else {
        this.sectorialsFiltered.set(this.sectorials());
      }
      // si la sectorial seleccionada no pertenece a la antena actual, limpiar
      const currentSectorial = Number(this.form.get('sectorialId')?.value) || 0;
      if (currentSectorial && !this.sectorialsFiltered().some(s => Number(s.id) === currentSectorial)) {
        this.form.patchValue({ sectorialId: 0 });
      }
    });
  }

  load(): void {
    this.loading.set(true);
    this.contratosService.getAll().subscribe({
      next: (data) => {
        this.contratos.set(data);
        this.rebuildContracts();
        this.loading.set(false);
      },
    });
  }

  // La página solo se reinicia al cambiar filtros; al recargar datos se conserva.
  aplicarFiltro(reiniciarPagina = true): void {
    let lista = this.contratos();
    if (this.filtroStatus) lista = lista.filter(c => c.status === this.filtroStatus);
    if (this.filtroServicio) lista = lista.filter(c => Number(c.servicioId) === Number(this.filtroServicio));
    if (this.filtroDocumento !== 'todos') {
      const campo = DOCUMENTOS.find(doc => doc.clave === this.filtroDocumento)?.campo;
      // "Cualquiera" cuenta también la ubicación como algo que puede faltar.
      lista = lista.filter(c => {
        if (campo) return !c[campo];
        if (this.filtroDocumento === 'ubicacion') return !this.tieneUbicacion(c);
        return DOCUMENTOS.some(doc => !c[doc.campo]) || !this.tieneUbicacion(c);
      });
    }
    if (this.filtroUbicacion !== 'todos') {
      lista = lista.filter(c => this.tieneUbicacion(c) === (this.filtroUbicacion === 'con'));
    }
    if (this.filtroSearch) {
      lista = lista.filter(c =>
        matchesSearchTerms(
          [this.getClienteNombre(c.clienteId), this.getServicioNombre(c.servicioId), c.numeroContrato, c.ip, c.referencia],
          this.filtroSearch,
        )
      );
    }
    this.filtrados.set(lista);
    const totalPaginas = Math.max(1, Math.ceil(lista.length / this.pageSize));
    this.currentPage.set(reiniciarPagina ? 1 : Math.min(this.currentPage(), totalPaginas));
  }

  tieneUbicacion(c: Contrato): boolean {
    return typeof c.latitud === 'number' && typeof c.longitud === 'number';
  }

  tituloUbicacion(c: Contrato): string {
    const referencia = c.referencia?.trim();
    const base = this.tieneUbicacion(c) ? 'Ver ubicación en el mapa' : 'Sin ubicación en el mapa';
    return referencia ? `${base}. Referencia: ${referencia}` : base;
  }

  get paginados(): Contrato[] {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filtrados().slice(start, start + this.pageSize);
  }

  statusClass(s: StatusContrato): string {
    const map: Record<StatusContrato, string> = { Activo: 'bg-success', Suspendido: 'bg-warning text-dark', Cancelado: 'bg-danger' };
    return map[s];
  }

  // Un contrato antiguo sin antena ni sectorial debe poder guardarse (por ejemplo, para suspenderlo).
  private exigirRed(obligatoria: boolean): void {
    const validadores = obligatoria ? [Validators.required, Validators.min(1)] : [];
    for (const control of [this.form.controls.antenaId, this.form.controls.sectorialId]) {
      control.setValidators(validadores);
      control.updateValueAndValidity({ emitEvent: false });
    }
    this.sinRedAsignada.set(!obligatoria);
  }

  openNew(): void {
    this.editingId.set(null);
    this.exigirRed(true);
    this.form.reset({ diaCobro: DIA_COBRO, precio: 0, status: 'Activo', clienteId: 0, servicioId: 0, antenaId: 0, sectorialId: 0 });
    this.limpiarArchivos();
    // asegurar precio inicial según servicio seleccionado (0 -> no-op)
    this.updatePrecioFromServicio(this.form.get('servicioId')?.value);
    this.showModal.set(true);
  }

  openEdit(c: Contrato): void {
    this.editingId.set(c.id);
    this.exigirRed(Number(c.sectorialId) > 0);
    this.form.patchValue({
      ...c,
      fechaInicio: normalizeSQLDate(c.fechaInicio ?? c.inicioContrato) ?? '',
      fechaFin: normalizeSQLDate(c.finContrato) ?? '',
      ip: c.ip ?? '',
      referencia: c.referencia ?? '',
    });
    this.limpiarArchivos();
    for (const doc of DOCUMENTOS) {
      this.documentosOriginales[doc.campo] = c[doc.campo] ?? '';
      this.documentos.update(estado => ({ ...estado, [doc.clave]: { archivo: null, vista: c[doc.campo] ?? null } }));
    }
    if (this.tieneUbicacion(c)) {
      this.ubicacionOriginal = { lat: c.latitud!, lng: c.longitud! };
      this.selectedLat.set(c.latitud!);
      this.selectedLng.set(c.longitud!);
      this.coordenadasTexto.set(`${c.latitud}, ${c.longitud}`);
    }
    // actualizar precio en caso de que el servicio tenga precio distinto
    this.updatePrecioFromServicio(this.form.get('servicioId')?.value);
    this.showModal.set(true);
  }

  private updatePrecioFromServicio(servicioId?: number): void {
    const id = Number(servicioId) || 0;
    if (!id) return;
    const serv = this.servicios().find(s => Number(s.id) === id);
    if (serv) {
      // usar patchValue para no resetear validación de otros controles
      this.form.patchValue({ precio: serv.precio });
    }
  }

  onAction(action: string, c: Contrato): void {
    if (action === 'edit') this.openEdit(c);
    if (action === 'delete') { this.deletingId.set(c.id); this.showConfirm.set(true); }
  }

  async save(): Promise<void> {
    if (this.guardando()) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    if (this.coordenadasInvalidas()) {
      this.notifications.error('Corrige las coordenadas antes de guardar.');
      return;
    }
    const antena = Number(this.form.controls.antenaId.value) > 0;
    const sectorial = Number(this.form.controls.sectorialId.value) > 0;
    if (this.sinRedAsignada() && antena !== sectorial) {
      this.notifications.error('Elige la antena y la sectorial, o deja las dos sin asignar.');
      return;
    }

    const id = this.editingId();
    this.guardando.set(true);
    try {
      const documentos = await this.subirDocumentos();
      const v = this.form.getRawValue();
      // La ubicación solo viaja si cambió: así no se borran valores antiguos que la pantalla no puede mostrar.
      const ubicacionCambio = this.selectedLat() !== this.ubicacionOriginal.lat || this.selectedLng() !== this.ubicacionOriginal.lng;
      const datos: CrearContratoRequest = {
        ...v,
        ip: (v.ip ?? '').trim(),
        referencia: (v.referencia ?? '').trim(),
        ...documentos,
        ...(ubicacionCambio ? { latitud: this.selectedLat() ?? '', longitud: this.selectedLng() ?? '' } : {}),
      };
      if (id) await firstValueFrom(this.contratosService.update(id, datos));
      else await firstValueFrom(this.contratosService.create(datos));
      this.notifications.success(id ? 'Contrato actualizado.' : 'Contrato creado.');
      this.showModal.set(false);
      this.load();
    } catch (err) {
      console.error('Error guardando el contrato:', err);
      const mensaje = (err as { error?: { error?: unknown } })?.error?.error;
      this.notifications.error(typeof mensaje === 'string' ? mensaje : 'No se pudo guardar el contrato. Revisa los datos e inténtalo de nuevo.');
    } finally {
      this.guardando.set(false);
    }
  }

  // Solo viajan los documentos nuevos o quitados; los que no cambian conservan su valor en la base.
  private async subirDocumentos(): Promise<Partial<Record<CampoDocumento, string>>> {
    const estado = this.documentos();
    const resultado: Partial<Record<CampoDocumento, string>> = {};
    await Promise.all(DOCUMENTOS.map(async doc => {
      const { archivo, vista } = estado[doc.clave];
      if (archivo) resultado[doc.campo] = await firstValueFrom(this.contratosService.uploadFile(archivo, doc.tipoArchivo));
      else if (!vista && this.documentosOriginales[doc.campo]) resultado[doc.campo] = '';
    }));
    return resultado;
  }

  onFileSelect(event: Event, clave: DocumentoContrato): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.notifications.error('Solo se permiten archivos de imagen.');
      return;
    }

    this.documentos.update(estado => ({ ...estado, [clave]: { archivo: file, vista: estado[clave].vista } }));

    const reader = new FileReader();
    reader.onload = e => {
      const vista = e.target?.result as string;
      this.documentos.update(estado => ({ ...estado, [clave]: { archivo: estado[clave].archivo, vista } }));
    };
    reader.onerror = () => this.notifications.error('No se pudo preparar la vista previa; puedes intentar guardar la imagen de nuevo.');
    reader.readAsDataURL(file);
  }

  removeFile(clave: DocumentoContrato): void {
    this.documentos.update(estado => ({ ...estado, [clave]: { archivo: null, vista: null } }));
  }

  private limpiarArchivos(): void {
    this.documentos.set(documentosVacios());
    this.documentosOriginales = {};
    this.ubicacionOriginal = { lat: null, lng: null };
    this.selectedLat.set(null);
    this.selectedLng.set(null);
    this.coordenadasTexto.set('');
    this.coordenadasInvalidas.set(false);
  }

  onLocationChange(location: { lat: number; lng: number }): void {
    this.selectedLat.set(location.lat);
    this.selectedLng.set(location.lng);
    this.coordenadasTexto.set(`${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`);
    this.coordenadasInvalidas.set(false);
  }

  onCoordinatesChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.coordenadasTexto.set(value);

    if (!value.trim()) {
      this.coordenadasInvalidas.set(false);
      this.selectedLat.set(null);
      this.selectedLng.set(null);
      return;
    }

    const coordenadas = parseCoordinates(value);
    this.coordenadasInvalidas.set(!coordenadas);
    if (coordenadas) {
      this.selectedLat.set(coordenadas.lat);
      this.selectedLng.set(coordenadas.lng);
    }
  }

  verDocumento(c: Contrato, clave: DocumentoContrato): void {
    const doc = DOCUMENTOS.find(item => item.clave === clave)!;
    this.contratoActual.set(c);
    this.docActualUrl.set(c[doc.campo]);
    this.docActualTitulo.set(doc.etiqueta);
    this.showDocsModal.set(true);
  }

  verUbicacion(c: Contrato): void {
    this.contratoActual.set(c);
    this.showUbicacionModal.set(true);
  }

  async copiarUrlDocumento(): Promise<void> {
    const url = this.docActualUrl();
    if (!url) return;
    await this.copiarEnlace(new URL(url, window.location.origin).href, 'No se pudo copiar; se abrió la imagen en otra pestaña.');
  }

  async copiarDatosUbicacion(): Promise<void> {
    const texto = this.textoUbicacion();
    if (!texto) return;
    try {
      await navigator.clipboard.writeText(texto);
      this.notifications.success('Datos copiados al portapapeles.');
    } catch {
      this.notifications.error('No se pudo copiar; selecciona el texto y cópialo manualmente.');
    }
  }

  private async copiarEnlace(enlace: string, avisoSinCopia: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(enlace);
      this.notifications.success('Enlace copiado al portapapeles.');
    } catch {
      window.open(enlace, '_blank');
      this.notifications.info(avisoSinCopia);
    }
  }

  onStatusChange(): void {
    const status = this.form.controls.status.value;
    const fechaFin = this.form.controls.fechaFin.value;
    if ((status === 'Suspendido' || status === 'Cancelado') && !fechaFin) {
      const today = new Date();
      const fechaLocal = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      this.form.controls.fechaFin.setValue(fechaLocal);
    }
  }

  formatearFechaContrato(value: string | null | undefined): string {
    const dateOnly = normalizeSQLDate(value);
    if (!dateOnly) return '—';
    const [year, month, day] = dateOnly.split('-');
    return `${day}/${month}/${year}`;
  }

  confirmDelete(): void {
    const id = this.deletingId();
    if (!id) return;
    this.contratosService.delete(id).subscribe(() => {
      this.notifications.success('Contrato eliminado.');
      this.showConfirm.set(false); this.load();
    });
  }

  hasError(field: string, error: string): boolean {
    const ctrl = this.form.get(field);
    return !!(ctrl?.touched && ctrl?.hasError(error));
  }
}
