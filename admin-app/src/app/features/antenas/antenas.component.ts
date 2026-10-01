import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormsModule } from '@angular/forms';
import { Antena } from '../../core/models/antena.model';
import { AntenasService } from '../../core/services/antenas.service';
import { NotificationService } from '../../core/services/notification.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ActionDropdownComponent } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-antenas',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, FormsModule,
    PaginationComponent, ActionDropdownComponent,
    ConfirmDialogComponent, ModalComponent, StatusBadgeComponent, EmptyStateComponent,
  ],
  templateUrl: './antenas.component.html',
  styleUrl: './antenas.component.scss',
})
export class AntenasComponent implements OnInit {
  antenas = signal<Antena[]>([]);
  filtrados = signal<Antena[]>([]);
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
    ubicacion: ['', Validators.required],
    coordenadas: [''],
    descripcion: [''],
    activo: [true],
  });

  constructor(
    private readonly antenasService: AntenasService,
    private readonly notifications: NotificationService,
    private readonly fb: FormBuilder,
  ) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.antenasService.getAll().subscribe({
      next: (data) => { this.antenas.set(data); this.filter(); this.loading.set(false); },
    });
  }

  filter(): void {
    const q = this.search.toLowerCase();
    this.filtrados.set(q ? this.antenas().filter(a => a.nombre.toLowerCase().includes(q) || a.ubicacion?.toLowerCase().includes(q)) : this.antenas());
    this.currentPage.set(1);
  }

  get paginados(): Antena[] {
    const s = (this.currentPage() - 1) * this.pageSize;
    return this.filtrados().slice(s, s + this.pageSize);
  }

  openNew(): void {
    this.editingId.set(null);
    this.form.reset({ activo: true });
    this.showModal.set(true);
  }

  openEdit(a: Antena): void {
    this.editingId.set(a.id);
    this.form.patchValue({ ...a });
    this.showModal.set(true);
  }

  onAction(action: string, a: Antena): void {
    if (action === 'edit') this.openEdit(a);
    if (action === 'delete') { this.deletingId.set(a.id); this.showConfirm.set(true); }
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const id = this.editingId();
    if (id) {
      this.antenasService.update(id, v).subscribe(() => { this.notifications.success('Antena actualizada.'); this.showModal.set(false); this.load(); });
    } else {
      this.antenasService.create(v).subscribe(() => { this.notifications.success('Antena creada.'); this.showModal.set(false); this.load(); });
    }
  }

  confirmDelete(): void {
    const id = this.deletingId();
    if (!id) return;
    this.antenasService.delete(id).subscribe(() => { this.notifications.success('Antena eliminada.'); this.showConfirm.set(false); this.load(); });
  }

  hasError(field: string, error: string): boolean {
    const ctrl = this.form.get(field);
    return !!(ctrl?.touched && ctrl?.hasError(error));
  }
}
