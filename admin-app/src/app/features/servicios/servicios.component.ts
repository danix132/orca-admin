import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormsModule } from '@angular/forms';
import { Servicio } from '../../core/models/servicio.model';
import { ServiciosService } from '../../core/services/servicios.service';
import { NotificationService } from '../../core/services/notification.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ActionDropdownComponent } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ToggleSwitchComponent } from '../../shared/components/toggle-switch/toggle-switch.component';

@Component({
  selector: 'app-servicios',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, FormsModule,
    PaginationComponent, ActionDropdownComponent,
    ConfirmDialogComponent, ModalComponent, StatusBadgeComponent,
    EmptyStateComponent, ToggleSwitchComponent,
  ],
  templateUrl: './servicios.component.html',
  styleUrl: './servicios.component.scss',
})
export class ServiciosComponent implements OnInit {
  servicios = signal<Servicio[]>([]);
  filtrados = signal<Servicio[]>([]);
  loading = signal(true);

  showModal = signal(false);
  showConfirm = signal(false);
  editingId = signal<number | null>(null);
  deletingId = signal<number | null>(null);
  currentPage = signal(1);
  readonly pageSize = 10;
  search = '';

  readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(3)]],
    velocidadBajada: ['', Validators.required],
    velocidadSubida: ['', Validators.required],
    precio: [0, [Validators.required, Validators.min(0.01)]],
    descripcion: [''],
    activo: [true],
  });

  constructor(
    private readonly serviciosService: ServiciosService,
    private readonly notifications: NotificationService,
    private readonly fb: FormBuilder,
  ) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.serviciosService.getAll().subscribe({
      next: (data) => { this.servicios.set(data); this.filter(); this.loading.set(false); },
    });
  }

  filter(): void {
    const q = this.search.toLowerCase();
    this.filtrados.set(q ? this.servicios().filter(s => s.nombre.toLowerCase().includes(q)) : this.servicios());
    this.currentPage.set(1);
  }

  get paginados(): Servicio[] {
    const s = (this.currentPage() - 1) * this.pageSize;
    return this.filtrados().slice(s, s + this.pageSize);
  }

  openNew(): void {
    this.editingId.set(null);
    this.form.reset({ activo: true, precio: 0 });
    this.showModal.set(true);
  }

  openEdit(s: Servicio): void {
    this.editingId.set(s.id);
    this.form.patchValue({ ...s });
    this.showModal.set(true);
  }

  onAction(action: string, s: Servicio): void {
    if (action === 'edit') this.openEdit(s);
    if (action === 'delete') { this.deletingId.set(s.id); this.showConfirm.set(true); }
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const id = this.editingId();
    if (id) {
      this.serviciosService.update(id, v).subscribe(() => { this.notifications.success('Servicio actualizado.'); this.showModal.set(false); this.load(); });
    } else {
      this.serviciosService.create(v).subscribe(() => { this.notifications.success('Servicio creado.'); this.showModal.set(false); this.load(); });
    }
  }

  confirmDelete(): void {
    const id = this.deletingId();
    if (!id) return;
    this.serviciosService.delete(id).subscribe(() => { this.notifications.success('Servicio eliminado.'); this.showConfirm.set(false); this.load(); });
  }

  hasError(f: string, e: string): boolean {
    const ctrl = this.form.get(f);
    return !!(ctrl?.touched && ctrl?.hasError(e));
  }
}
