import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormsModule } from '@angular/forms';
import { UsuarioAcceso, PermisoModulo } from '../../../core/models/usuario.model';
import { UsuariosService, MODULOS_DISPONIBLES } from '../../../core/services/usuarios.service';
import { NotificationService } from '../../../core/services/notification.service';
import { WizardStepsComponent, WizardStep } from '../../../shared/components/wizard-steps/wizard-steps.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { ActionDropdownComponent } from '../../../shared/components/action-dropdown/action-dropdown.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { ToggleSwitchComponent } from '../../../shared/components/toggle-switch/toggle-switch.component';

@Component({
  selector: 'app-accesos',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, FormsModule,
    WizardStepsComponent, StatusBadgeComponent, ActionDropdownComponent,
    ConfirmDialogComponent, EmptyStateComponent, PaginationComponent, ToggleSwitchComponent,
  ],
  templateUrl: './accesos.component.html',
  styleUrl: './accesos.component.scss',
})
export class AccesosComponent implements OnInit {
  usuarios = signal<UsuarioAcceso[]>([]);
  loading = signal(true);
  showWizard = signal(false);
  showConfirm = signal(false);
  editingId = signal<number | null>(null);
  deletingId = signal<number | null>(null);
  currentPage = signal(1);
  readonly pageSize = 10;
  wizardStep = signal(1);
  readonly totalSteps = 4;
  roles: string[] = ['Administrador'];
  readonly modulosDisponibles = MODULOS_DISPONIBLES;

  modulosSeleccionados = signal<string[]>([]);
  permisosConfig = signal<Record<string, PermisoModulo>>({});

  readonly wizardStepLabels: WizardStep[] = [
    { label: 'Datos personales', icon: 'bi-person' },
    { label: 'Módulos', icon: 'bi-grid' },
    { label: 'Permisos', icon: 'bi-shield' },
    { label: 'Info adicional', icon: 'bi-card-text' },
  ];

  readonly permisosCols: Array<keyof Omit<PermisoModulo, 'modulo'>> = ['ver', 'crear', 'editar', 'eliminar'];

  readonly step1 = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    apellidos: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    rol: ['Administrador', Validators.required],
    activo: [true],
  });

  readonly step4 = this.fb.nonNullable.group({
    telefono: [''],
    foto: [''],
    notas: [''],
  });

  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly notifications: NotificationService,
    private readonly fb: FormBuilder,
  ) {}

  ngOnInit(): void {
    this.load();
    this.usuariosService.getRoles().subscribe({
      next: (roles) => { if (roles.length) this.roles = roles; },
    });
  }

  load(): void {
    this.loading.set(true);
    this.usuariosService.getAll().subscribe({
      next: (data) => { this.usuarios.set(data); this.loading.set(false); },
    });
  }

  get paginados(): UsuarioAcceso[] {
    const s = (this.currentPage() - 1) * this.pageSize;
    return this.usuarios().slice(s, s + this.pageSize);
  }

  openNew(): void {
    this.editingId.set(null);
    this.step1.reset({ rol: this.roles[0] || 'Administrador', activo: true });
    this.step4.reset();
    this.modulosSeleccionados.set([]);
    this.permisosConfig.set({});
    this.wizardStep.set(1);
    this.showWizard.set(true);
  }

  openEdit(u: UsuarioAcceso): void {
    this.editingId.set(u.id);
    this.step1.patchValue({ nombre: u.nombre, apellidos: u.apellidos, email: u.email, rol: u.rol, activo: u.activo, password: '********' });
    this.step4.patchValue({ telefono: u.telefono, foto: u.foto, notas: u.notas });
    const mods = u.permisos.map(p => p.modulo);
    this.modulosSeleccionados.set(mods);
    const config: Record<string, PermisoModulo> = {};
    u.permisos.forEach(p => config[p.modulo] = { ...p });
    this.permisosConfig.set(config);
    this.wizardStep.set(1);
    this.showWizard.set(true);
  }

  onAction(action: string, u: UsuarioAcceso): void {
    if (action === 'edit') this.openEdit(u);
    if (action === 'delete') { this.deletingId.set(u.id); this.showConfirm.set(true); }
  }

  nextStep(): void {
    if (this.wizardStep() === 1 && this.step1.invalid) { this.step1.markAllAsTouched(); return; }
    if (this.wizardStep() < this.totalSteps) this.wizardStep.update(s => s + 1);
  }

  prevStep(): void {
    if (this.wizardStep() > 1) this.wizardStep.update(s => s - 1);
  }

  toggleModulo(m: string): void {
    const current = this.modulosSeleccionados();
    if (current.includes(m)) {
      this.modulosSeleccionados.set(current.filter(x => x !== m));
      const cfg = { ...this.permisosConfig() };
      delete cfg[m];
      this.permisosConfig.set(cfg);
    } else {
      this.modulosSeleccionados.set([...current, m]);
      const cfg = { ...this.permisosConfig() };
      cfg[m] = { modulo: m, ver: true, crear: false, editar: false, eliminar: false };
      this.permisosConfig.set(cfg);
    }
  }

  getPermisoValue(modulo: string, col: keyof Omit<PermisoModulo, 'modulo'>): boolean {
    return this.permisosConfig()[modulo]?.[col] ?? false;
  }

  togglePermiso(modulo: string, col: keyof Omit<PermisoModulo, 'modulo'>): void {
    const cfg = { ...this.permisosConfig() };
    if (cfg[modulo]) {
      cfg[modulo] = { ...cfg[modulo], [col]: !cfg[modulo][col] };
      this.permisosConfig.set(cfg);
    }
  }

  save(): void {
    if (this.step1.invalid) { this.step1.markAllAsTouched(); this.wizardStep.set(1); return; }
    const s1 = this.step1.getRawValue();
    const s4 = this.step4.getRawValue();
    const permisos = Object.values(this.permisosConfig());
    const id = this.editingId();
    const payload = { ...s1, ...s4, modulos: this.modulosSeleccionados(), permisos };

    if (id) {
      this.usuariosService.update(id, payload).subscribe({
        next: () => {
          this.notifications.success('Usuario actualizado.');
          this.showWizard.set(false); this.load();
        },
        error: (err) => this.mostrarError(err, 'No se pudo actualizar el usuario.'),
      });
    } else {
      this.usuariosService.create(payload).subscribe({
        next: () => {
          this.notifications.success('Usuario creado correctamente.');
          this.showWizard.set(false); this.load();
        },
        error: (err) => this.mostrarError(err, 'No se pudo crear el usuario.'),
      });
    }
  }

  private mostrarError(err: unknown, mensajePorDefecto: string): void {
    const mensaje = (err as { error?: { message?: string } })?.error?.message;
    this.notifications.error(mensaje || mensajePorDefecto);
  }

  confirmDelete(): void {
    const id = this.deletingId();
    if (!id) return;
    this.usuariosService.delete(id).subscribe(() => {
      this.notifications.success('Usuario eliminado.');
      this.showConfirm.set(false); this.load();
    });
  }

  hasError(form: any, f: string, e: string): boolean {
    const ctrl = form.get(f);
    return !!(ctrl?.touched && ctrl?.hasError(e));
  }
}


