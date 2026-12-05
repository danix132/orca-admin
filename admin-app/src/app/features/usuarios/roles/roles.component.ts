import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { NotificationService } from '../../../core/services/notification.service';

interface RoleRecord {
  id: number;
  name?: string;
  description?: string;
  status?: number | boolean;
}

@Component({
  selector: 'app-roles',
  standalone: true,
  imports: [CommonModule, FormsModule, ModalComponent],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.scss',
})
export class RolesComponent implements OnInit {
  roles = signal<Array<RoleRecord & { usersCount: number }>>([]);
  loading = signal(true);
  showModal = signal(false);
  saving = signal(false);
  nuevoNombre = '';
  nuevaDescripcion = '';
  nuevoActivo = true;

  constructor(
    private readonly http: HttpClient,
    private readonly notifications: NotificationService,
  ) {}

  isActiveStatus(value: unknown): boolean {
    return Number(value ?? 1) === 1;
  }

  ngOnInit(): void {
    this.load();
  }

  openNew(): void {
    this.nuevoNombre = '';
    this.nuevaDescripcion = '';
    this.nuevoActivo = true;
    this.showModal.set(true);
  }

  guardar(): void {
    const nombre = this.nuevoNombre.trim();
    if (!nombre) {
      this.notifications.warning('Escribe el nombre del rol.');
      return;
    }
    this.saving.set(true);
    this.http.post<{ data: RoleRecord }>('/api/data/roles', {
      name: nombre,
      description: this.nuevaDescripcion.trim(),
      status: this.nuevoActivo ? 1 : 0,
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.showModal.set(false);
        this.notifications.success('Rol creado correctamente.');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.notifications.error(err?.error?.message || 'No se pudo crear el rol.');
      },
    });
  }

  private load(): void {
    this.loading.set(true);
    this.http.get<Array<RoleRecord & { users_count: number }>>('/api/data/roles').subscribe({
      next: (roles) => this.roles.set((roles || []).map(role => ({ ...role, usersCount: Number(role.users_count) || 0 }))),
      error: () => { this.roles.set([]); this.loading.set(false); },
      complete: () => this.loading.set(false),
    });
  }
}
