import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormsModule } from '@angular/forms';
import { Sectorial } from '../../core/models/antena.model';
import { Antena } from '../../core/models/antena.model';
import { SectorialesService } from '../../core/services/sectoriales.service';
import { AntenasService } from '../../core/services/antenas.service';
import { NotificationService } from '../../core/services/notification.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ActionDropdownComponent } from '../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-sectoriales',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, FormsModule,
    PaginationComponent, ActionDropdownComponent,
    ConfirmDialogComponent, ModalComponent, StatusBadgeComponent, EmptyStateComponent,
  ],
  templateUrl: './sectoriales.component.html',
  styleUrl: './sectoriales.component.scss',
})
export class SectorialesComponent implements OnInit {
  sectoriales = signal<Sectorial[]>([]);
  filtrados = signal<Sectorial[]>([]);
  antenas = signal<Antena[]>([]);
  loading = signal(true);

  showModal = signal(false);
  showConfirm = signal(false);
  editingId = signal<number | null>(null);
  deletingId = signal<number | null>(null);
  currentPage = signal(1);
  readonly pageSize = 10;
  search = '';
  filtroAntena = '';

  readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    antenaId: [0, [Validators.required, Validators.min(1)]],
    frecuencia: [''],
    descripcion: [''],
    activo: [true],
  });

  constructor(
    private readonly sectorialesService: SectorialesService,
    private readonly antenasService: AntenasService,
    private readonly notifications: NotificationService,
    private readonly fb: FormBuilder,
  ) {}

  ngOnInit(): void {
    this.load();
    this.antenasService.getAll().subscribe(d => this.antenas.set(d));
  }

  load(): void {
    this.loading.set(true);
    this.sectorialesService.getAll().subscribe({
      next: (data) => { this.sectoriales.set(data); this.filter(); this.loading.set(false); },
    });
  }

  filter(): void {
    let lista = this.sectoriales();
    if (this.search) {
      const q = this.search.toLowerCase();
      lista = lista.filter(s => s.nombre.toLowerCase().includes(q));
    }
    if (this.filtroAntena) {
      lista = lista.filter(s => String(s.antenaId) === this.filtroAntena);
    }
    this.filtrados.set(lista);
    this.currentPage.set(1);
  }

  get paginados(): Sectorial[] {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filtrados().slice(start, start + this.pageSize);
  }

  openNew(): void {
    this.editingId.set(null);
    this.form.reset({ activo: true, antenaId: 0 });
    this.showModal.set(true);
  }

  openEdit(s: Sectorial): void {
    this.editingId.set(s.id);
    this.form.patchValue({ ...s });
    this.showModal.set(true);
  }

  onAction(action: string, s: Sectorial): void {
    if (action === 'edit') this.openEdit(s);
    if (action === 'delete') { this.deletingId.set(s.id); this.showConfirm.set(true); }
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const id = this.editingId();
    if (id) {
      this.sectorialesService.update(id, v).subscribe(() => { this.notifications.success('Sectorial actualizada.'); this.showModal.set(false); this.load(); });
    } else {
      this.sectorialesService.create(v).subscribe(() => { this.notifications.success('Sectorial creada.'); this.showModal.set(false); this.load(); });
    }
  }

  confirmDelete(): void {
    const id = this.deletingId();
    if (!id) return;
    this.sectorialesService.delete(id).subscribe(() => { this.notifications.success('Sectorial eliminada.'); this.showConfirm.set(false); this.load(); });
  }

  hasError(f: string, e: string): boolean {
    const ctrl = this.form.get(f);
    return !!(ctrl?.touched && ctrl?.hasError(e));
  }

  getAntenaNombre(id: number): string {
    return this.antenas().find(a => a.id === id)?.nombre ?? '—';
  }
}
