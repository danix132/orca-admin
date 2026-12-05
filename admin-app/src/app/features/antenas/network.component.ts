import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin, switchMap } from 'rxjs';
import { Antena, Sectorial } from '../../core/models/antena.model';
import { Contrato } from '../../core/models/contrato.model';
import { AntenasService } from '../../core/services/antenas.service';
import { SectorialesService } from '../../core/services/sectoriales.service';
import { ContratosService } from '../../core/services/contratos.service';
import { NotificationService } from '../../core/services/notification.service';
import { ActionDropdownComponent, DropdownAction } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

type NetworkView = 'antenas' | 'sectoriales';
type NetworkDelete = { type: 'antena' | 'sectorial'; id: number };

@Component({
  selector: 'app-network',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, ActionDropdownComponent, ConfirmDialogComponent, EmptyStateComponent, ModalComponent, PaginationComponent, StatusBadgeComponent],
  templateUrl: './network.component.html',
  styleUrl: './network.component.scss',
})
export class NetworkComponent implements OnInit {
  readonly vista = signal<NetworkView>('antenas');
  readonly antenas = signal<Antena[]>([]);
  readonly sectoriales = signal<Sectorial[]>([]);
  readonly antenasFiltradas = signal<Antena[]>([]);
  readonly sectorialesFiltradas = signal<Sectorial[]>([]);
  readonly loading = signal(true);
  readonly showModal = signal(false);
  readonly showConfirm = signal(false);
  readonly showReassignment = signal(false);
  readonly loadingReassignment = signal(false);
  readonly editingType = signal<'antena' | 'sectorial'>('antena');
  readonly editingId = signal<number | null>(null);
  readonly deletingItem = signal<NetworkDelete | null>(null);
  readonly affectedContracts = signal<Contrato[]>([]);
  readonly currentPage = signal(1);
  readonly pageSize = 10;

  search = '';
  filtroAntena = signal<number | null>(null);

  readonly antenaActions: DropdownAction[] = [
    { label: 'Editar antena', icon: 'bi-pencil', action: 'edit' },
    { label: 'Eliminar antena', icon: 'bi-trash', action: 'delete', danger: true },
  ];
  readonly sectorialActions: DropdownAction[] = [
    { label: 'Editar sectorial', icon: 'bi-pencil', action: 'edit' },
    { label: 'Eliminar sectorial', icon: 'bi-trash', action: 'delete', danger: true },
  ];

  readonly antenaForm = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(3)]],
    numeroAntena: [''],
    ubicacion: [''],
    coordenadas: [''],
    descripcion: [''],
    activo: [true],
  });

  readonly sectorialForm = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    antenaId: [0, [Validators.required, Validators.min(1)]],
    frecuencia: [''],
    descripcion: [''],
    activo: [true],
  });

  readonly reassignmentForm = this.fb.nonNullable.group({
    antenaId: [0, Validators.min(1)],
    sectorialId: [0, Validators.min(1)],
  });

  constructor(
    private readonly antenasService: AntenasService,
    private readonly sectorialesService: SectorialesService,
    private readonly contratosService: ContratosService,
    private readonly notifications: NotificationService,
    private readonly fb: FormBuilder,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    const legacySectorialPath = this.route.snapshot.routeConfig?.path === 'sectoriales';
    this.route.queryParamMap.subscribe(params => {
      this.vista.set(legacySectorialPath || params.get('vista') === 'sectoriales' ? 'sectoriales' : 'antenas');
      this.filter();
    });
    if (legacySectorialPath) {
      void this.router.navigate(['/antenas'], { queryParams: { vista: 'sectoriales' }, replaceUrl: true });
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    forkJoin({ antenas: this.antenasService.getAll(), sectoriales: this.sectorialesService.getAll() }).subscribe({
      next: ({ antenas, sectoriales }) => {
        const nombresAntena = new Map(antenas.map(antena => [antena.id, antena.nombre]));
        this.antenas.set(antenas);
        this.sectoriales.set(sectoriales.map(sectorial => ({
          ...sectorial,
          antenaNombre: nombresAntena.get(sectorial.antenaId) || 'Antena no encontrada',
        })));
        this.filter();
        this.loading.set(false);
      },
      error: error => {
        this.loading.set(false);
        this.notifications.error(this.errorMessage(error, 'No se pudo cargar la infraestructura de red.'));
      },
    });
  }

  selectView(vista: NetworkView): void {
    this.vista.set(vista);
    this.currentPage.set(1);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { vista: vista === 'sectoriales' ? 'sectoriales' : null },
      replaceUrl: true,
    });
  }

  filter(): void {
    const term = this.search.trim().toLocaleLowerCase('es');
    this.antenasFiltradas.set(this.antenas().filter(antena => !term || [
      antena.nombre, antena.numeroAntena, antena.ubicacion, antena.coordenadas, antena.descripcion,
    ].some(value => String(value || '').toLocaleLowerCase('es').includes(term))));
    this.sectorialesFiltradas.set(this.sectoriales().filter(sectorial => {
      const matchesTerm = !term || [sectorial.nombre, sectorial.antenaNombre, sectorial.frecuencia, sectorial.descripcion]
        .some(value => String(value || '').toLocaleLowerCase('es').includes(term));
      return matchesTerm && (this.filtroAntena() === null || sectorial.antenaId === this.filtroAntena());
    }));
    this.currentPage.set(1);
  }

  get antenasPaginadas(): Antena[] {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.antenasFiltradas().slice(start, start + this.pageSize);
  }

  get sectorialesPaginadas(): Sectorial[] {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.sectorialesFiltradas().slice(start, start + this.pageSize);
  }

  countSectoriales(antenaId: number): number {
    return this.sectoriales().filter(sectorial => sectorial.antenaId === antenaId).length;
  }

  get antenasDestino(): Antena[] {
    const deleting = this.deletingItem();
    return this.antenas().filter(antena => antena.activo
      && !(deleting?.type === 'antena' && antena.id === deleting.id));
  }

  get sectorialesDestino(): Sectorial[] {
    const deleting = this.deletingItem();
    return this.sectoriales().filter(sectorial => sectorial.activo
      && sectorial.antenaId === this.reassignmentForm.controls.antenaId.value
      && !(deleting?.type === 'sectorial' && sectorial.id === deleting.id));
  }

  setAntenaFilter(value: string): void {
    this.filtroAntena.set(value ? Number(value) : null);
    this.filter();
  }

  openNew(): void {
    this.editingId.set(null);
    this.editingType.set(this.vista() === 'antenas' ? 'antena' : 'sectorial');
    if (this.editingType() === 'antena') {
      this.antenaForm.reset({ nombre: '', numeroAntena: '', ubicacion: '', coordenadas: '', descripcion: '', activo: true });
    } else {
      this.sectorialForm.reset({ nombre: '', antenaId: this.filtroAntena() ?? 0, frecuencia: '', descripcion: '', activo: true });
    }
    this.showModal.set(true);
  }

  openNewSectorial(antenaId: number): void {
    this.filtroAntena.set(antenaId);
    this.filter();
    this.selectView('sectoriales');
    this.editingId.set(null);
    this.editingType.set('sectorial');
    this.sectorialForm.reset({ nombre: '', antenaId, frecuencia: '', descripcion: '', activo: true });
    this.showModal.set(true);
  }

  editAntena(antena: Antena): void {
    this.editingType.set('antena');
    this.editingId.set(antena.id);
    this.antenaForm.patchValue({
      nombre: antena.nombre,
      numeroAntena: antena.numeroAntena || '',
      ubicacion: antena.ubicacion || '',
      coordenadas: antena.coordenadas || '',
      descripcion: antena.descripcion || '',
      activo: antena.activo,
    });
    this.showModal.set(true);
  }

  editSectorial(sectorial: Sectorial): void {
    this.editingType.set('sectorial');
    this.editingId.set(sectorial.id);
    this.sectorialForm.patchValue({
      nombre: sectorial.nombre,
      antenaId: sectorial.antenaId,
      frecuencia: sectorial.frecuencia || '',
      descripcion: sectorial.descripcion || '',
      activo: sectorial.activo,
    });
    this.showModal.set(true);
  }

  onAntennaAction(action: string, antena: Antena): void {
    if (action === 'edit') this.editAntena(antena);
    if (action === 'delete') this.requestDelete({ type: 'antena', id: antena.id });
  }

  onSectorialAction(action: string, sectorial: Sectorial): void {
    if (action === 'edit') this.editSectorial(sectorial);
    if (action === 'delete') this.requestDelete({ type: 'sectorial', id: sectorial.id });
  }

  onReassignmentAntennaChange(): void {
    const antenaId = this.reassignmentForm.controls.antenaId.value;
    const sectorialId = this.sectoriales().find(sectorial => sectorial.activo && sectorial.antenaId === antenaId
      && !(this.deletingItem()?.type === 'sectorial' && sectorial.id === this.deletingItem()?.id))?.id ?? 0;
    this.reassignmentForm.setValue({ antenaId, sectorialId });
  }

  get contratosAfectadosVisibles(): Contrato[] {
    return this.affectedContracts().slice(0, 8);
  }

  cancelReassignment(): void {
    if (this.loadingReassignment()) return;
    this.showReassignment.set(false);
    this.affectedContracts.set([]);
    this.deletingItem.set(null);
  }

  reassignAndDelete(): void {
    if (this.reassignmentForm.invalid || this.loadingReassignment()) {
      this.reassignmentForm.markAllAsTouched();
      return;
    }
    const item = this.deletingItem();
    if (!item) return;

    const { antenaId, sectorialId } = this.reassignmentForm.getRawValue();
    const contractIds = this.affectedContracts().map(contract => contract.id);
    this.loadingReassignment.set(true);
    this.contratosService.reassignNetwork(contractIds, antenaId, sectorialId).pipe(
      switchMap(() => this.contratosService.refreshAll()),
    ).subscribe({
      next: () => this.deleteItem(item, true),
      error: error => {
        this.loadingReassignment.set(false);
        this.notifications.error(this.errorMessage(error, 'No se pudieron reasignar los contratos. No se eliminó el registro.'));
      },
    });
  }

  private requestDelete(item: NetworkDelete): void {
    this.deletingItem.set(item);
    this.contratosService.refreshAll().subscribe({
      next: contracts => {
        const sectorialIds = new Set(item.type === 'antena'
          ? this.sectoriales().filter(sectorial => sectorial.antenaId === item.id).map(sectorial => sectorial.id)
          : [item.id]);
        const affected = contracts.filter(contract => sectorialIds.has(contract.sectorialId));
        this.affectedContracts.set(affected);

        if (affected.length === 0) {
          this.showConfirm.set(true);
          return;
        }

        const firstAntenna = this.antenasDestino.find(antenna => this.sectoriales().some(sectorial =>
          sectorial.activo && sectorial.antenaId === antenna.id
          && !(item.type === 'sectorial' && sectorial.id === item.id)));
        const firstSectorial = firstAntenna && this.sectoriales().find(sectorial =>
          sectorial.activo && sectorial.antenaId === firstAntenna.id
          && !(item.type === 'sectorial' && sectorial.id === item.id));
        this.reassignmentForm.reset({ antenaId: firstAntenna?.id ?? 0, sectorialId: firstSectorial?.id ?? 0 });
        this.showReassignment.set(true);
      },
      error: error => {
        this.deletingItem.set(null);
        this.notifications.error(this.errorMessage(error, 'No se pudieron consultar los contratos afectados.'));
      },
    });
  }

  save(): void {
    const type = this.editingType();
    const form = type === 'antena' ? this.antenaForm : this.sectorialForm;
    if (form.invalid) { form.markAllAsTouched(); return; }
    const id = this.editingId();
    const successMessage = type === 'antena'
      ? id ? 'Antena actualizada.' : 'Antena creada.'
      : id ? 'Sectorial actualizada.' : 'Sectorial creada.';
    const errorMessage = type === 'antena' ? 'No se pudo guardar la antena.' : 'No se pudo guardar la sectorial.';
    const onSuccess = () => {
      this.notifications.success(successMessage);
      this.showModal.set(false);
      this.load();
    };
    const onError = (error: unknown) => this.notifications.error(this.errorMessage(error, errorMessage));

    if (type === 'antena') {
      const value = this.antenaForm.getRawValue();
      (id ? this.antenasService.update(id, value) : this.antenasService.create(value)).subscribe({ next: onSuccess, error: onError });
    } else {
      const value = this.sectorialForm.getRawValue();
      (id ? this.sectorialesService.update(id, value) : this.sectorialesService.create(value)).subscribe({ next: onSuccess, error: onError });
    }
  }

  confirmDelete(): void {
    const item = this.deletingItem();
    if (!item) return;
    this.deleteItem(item, false);
  }

  private deleteItem(item: NetworkDelete, afterReassignment: boolean): void {
    const request = item.type === 'antena' ? this.antenasService.delete(item.id) : this.sectorialesService.delete(item.id);
    request.subscribe({
      next: () => {
        this.notifications.success(item.type === 'antena' ? 'Antena eliminada.' : 'Sectorial eliminada.');
        this.showConfirm.set(false);
        this.showReassignment.set(false);
        this.loadingReassignment.set(false);
        this.affectedContracts.set([]);
        this.deletingItem.set(null);
        this.load();
      },
      error: error => {
        this.loadingReassignment.set(false);
        const fallback = afterReassignment
          ? 'Los contratos ya se reasignaron, pero no se pudo eliminar. Intenta eliminarlo de nuevo.'
          : 'No se pudo eliminar el registro.';
        this.notifications.error(this.errorMessage(error, fallback));
      },
    });
  }

  hasError(field: string, error: string): boolean {
    const form = this.editingType() === 'antena' ? this.antenaForm : this.sectorialForm;
    const control = (form as FormGroup).get(field);
    return !!(control?.touched && control.hasError(error));
  }

  private errorMessage(error: unknown, fallback: string): string {
    const message = (error as { error?: { error?: unknown } })?.error?.error;
    return typeof message === 'string' ? message : fallback;
  }
}