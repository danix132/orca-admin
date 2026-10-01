import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormsModule } from '@angular/forms';
import { Contrato, StatusContrato } from '../../core/models/contrato.model';
import { Servicio } from '../../core/models/servicio.model';
import { ContratosService } from '../../core/services/contratos.service';
import { ClientesService } from '../../core/services/clientes.service';
import { ServiciosService } from '../../core/services/servicios.service';
import { AntenasService } from '../../core/services/antenas.service';
import { SectorialesService } from '../../core/services/sectoriales.service';
import { NotificationService } from '../../core/services/notification.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ActionDropdownComponent } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
// StatusBadgeComponent removed from imports; not used in template
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';


@Component({
  selector: 'app-contratos',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, FormsModule,
    PaginationComponent, ActionDropdownComponent,
    ConfirmDialogComponent, ModalComponent, EmptyStateComponent
  ],
  templateUrl: './contratos.component.html',
  styleUrl: './contratos.component.scss',
})
export class ContratosComponent implements OnInit {
  contratos = signal<Contrato[]>([]);
  filtrados = signal<Contrato[]>([]);
  clientes = signal<any[]>([]);
  servicios = signal<Servicio[]>([]);
  sectorials = signal<any[]>([]);
  sectorialsFiltered = signal<any[]>([]);
  antenas = signal<any[]>([]);
  loading = signal(true);

  showModal = signal(false);
  showConfirm = signal(false);
  editingId = signal<number | null>(null);
  deletingId = signal<number | null>(null);

  currentPage = signal(1);
  readonly pageSize = 10;

  filtroStatus: string = '';
  filtroSearch: string = '';

  readonly statuses: StatusContrato[] = ['Activo', 'Suspendido', 'Cancelado'];

  readonly form = this.fb.nonNullable.group({
    clienteId: [0, [Validators.required, Validators.min(1)]],
    servicioId: [0, [Validators.required, Validators.min(1)]],
    antenaId: [0, [Validators.required, Validators.min(1)]],
    sectorialId: [0, [Validators.required, Validators.min(1)]],
    diaCobro: [1, [Validators.required, Validators.min(1), Validators.max(31)]],
    fechaInicio: ['', Validators.required],
    fechaFin: [''],
    precio: [0, [Validators.required, Validators.min(0.01)]],
    status: ['Activo' as StatusContrato, Validators.required],
    observaciones: [''],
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
    const nombre = [cliente?.nombre ?? cliente?.first_name, cliente?.apellidos ?? cliente?.last_name]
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
    if (sectorialId == null) {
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
    this.aplicarFiltro();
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
        this.aplicarFiltro();
        this.loading.set(false);
      },
    });
  }

  aplicarFiltro(): void {
    let lista = this.contratos();
    if (this.filtroStatus) lista = lista.filter(c => c.status === this.filtroStatus);
    if (this.filtroSearch) {
      const q = this.filtroSearch.toLowerCase();
      lista = lista.filter(c =>
        this.getClienteNombre(c.clienteId).toLowerCase().includes(q) ||
        this.getServicioNombre(c.servicioId).toLowerCase().includes(q) ||
        (c.numeroContrato ?? '').toLowerCase().includes(q)
      );
    }
    this.filtrados.set(lista);
    this.currentPage.set(1);
  }

  get paginados(): Contrato[] {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filtrados().slice(start, start + this.pageSize);
  }

  statusClass(s: StatusContrato): string {
    const map: Record<StatusContrato, string> = { Activo: 'bg-success', Suspendido: 'bg-warning text-dark', Cancelado: 'bg-danger' };
    return map[s];
  }

  openNew(): void {
    this.editingId.set(null);
    this.form.reset({ diaCobro: 1, precio: 0, status: 'Activo', clienteId: 0, servicioId: 0, antenaId: 0, sectorialId: 0 });
    // asegurar precio inicial según servicio seleccionado (0 -> no-op)
    this.updatePrecioFromServicio(this.form.get('servicioId')?.value);
    this.showModal.set(true);
  }

  openEdit(c: Contrato): void {
    this.editingId.set(c.id);
    this.form.patchValue({ ...c });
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

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const id = this.editingId();
    if (id) {
      this.contratosService.update(id, v).subscribe(() => {
        this.notifications.success('Contrato actualizado.');
        this.showModal.set(false); this.load();
      });
    } else {
      this.contratosService.create(v).subscribe(() => {
        this.notifications.success('Contrato creado.');
        this.showModal.set(false); this.load();
      });
    }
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
