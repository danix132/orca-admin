import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Cliente } from '../../core/models/cliente.model';
import { ClientesService } from '../../core/services/clientes.service';
import { NotificationService } from '../../core/services/notification.service';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ActionDropdownComponent } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { ToggleSwitchComponent } from '../../shared/components/toggle-switch/toggle-switch.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { DropdownAction } from '../../shared/components/action-dropdown/action-dropdown.component';
import { DashboardService } from '../../core/services/dashboard.service';
import { matchesSearchTerms } from '../../shared/utils/search.util';

@Component({
  selector: 'app-clientes',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    StatusBadgeComponent, PaginationComponent, ActionDropdownComponent,
    ConfirmDialogComponent, ModalComponent, ToggleSwitchComponent, EmptyStateComponent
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
  editingId = signal<number | null>(null);
  deletingId = signal<number | null>(null);
  guardando = signal(false);

  currentPage = signal(1);
  readonly pageSize = 10;
  private readonly clientesAtrasoIds = signal<Set<number> | null>(null);
  readonly filtroAtrasoTitulo = signal<string | null>(null);
  readonly filtroContrato = signal<'todos' | 'con' | 'sin'>('todos');
  readonly filtroEstado = signal<'todos' | 'activos' | 'inactivos'>('todos');

  searchTerm = '';

  readonly accionesCliente: DropdownAction[] = [
    { label: 'Editar', icon: 'bi-pencil', action: 'edit' },
    { label: 'Eliminar', icon: 'bi-trash', action: 'delete', danger: true },
  ];

  readonly form = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    apellidos: ['', Validators.required],
    direccion: ['', Validators.required],
    comunidad: ['', Validators.required],
    telefono: [''],
    activo: [true],
  });

  constructor(
    private readonly clientesService: ClientesService,
    private readonly dashboardService: DashboardService,
    private readonly route: ActivatedRoute,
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
    const ids = this.clientesAtrasoIds();
    const contrato = this.filtroContrato();
    const estado = this.filtroEstado();

    this.filtrados.set(this.clientes().filter(cliente => {
      const coincideBusqueda = matchesSearchTerms(
        [cliente.nombre, cliente.apellidos, cliente.telefono, cliente.direccion],
        this.searchTerm,
      );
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
    this.showModal.set(true);
  }

  openEdit(c: Cliente): void {
    this.editingId.set(c.id);
    this.form.patchValue(c);
    this.showModal.set(true);
  }

  onAction(action: string, c: Cliente): void {
    if (action === 'edit') this.openEdit(c);
    if (action === 'delete') { this.deletingId.set(c.id); this.showConfirm.set(true); }
  }

  save(): void {
    if (this.guardando()) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const val = this.form.getRawValue();
    const id = this.editingId();
    const guardado = () => {
      this.guardando.set(false);
      this.notifications.success(id ? 'Cliente actualizado correctamente.' : 'Cliente creado correctamente.');
      this.showModal.set(false);
      this.load();
    };
    const fallo = () => {
      this.guardando.set(false);
      this.notifications.error('No se pudo guardar el cliente. Inténtalo de nuevo.');
    };

    this.guardando.set(true);
    if (id) this.clientesService.update(id, val).subscribe({ next: guardado, error: fallo });
    else this.clientesService.create({ ...val, esCliente: false }).subscribe({ next: guardado, error: fallo });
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

  hasError(field: string, error: string): boolean {
    const ctrl = this.form.get(field);
    return !!(ctrl?.touched && ctrl?.hasError(error));
  }
}
