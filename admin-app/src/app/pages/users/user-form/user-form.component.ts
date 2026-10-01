import { Component, OnInit, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { UserRole } from '../../../core/models/user.model';
import { UserService } from '../../../core/services/user.service';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-user-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './user-form.component.html',
  styleUrl: './user-form.component.scss',
})
export class UserFormComponent implements OnInit {
  readonly roles: UserRole[] = ['admin', 'editor', 'viewer'];
  readonly isEdit = signal(false);
  private userId: number | null = null;

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
    role: ['viewer' as UserRole, [Validators.required]],
    active: [true],
  });

  constructor(
    private readonly fb: FormBuilder,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly userService: UserService,
    private readonly notifications: NotificationService,
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.isEdit.set(true);
      this.userId = +id;
      this.form.controls.password.clearValidators();
      this.form.controls.password.updateValueAndValidity();
      this.userService.getById(this.userId).subscribe({
        next: (user) => {
          this.form.patchValue({
            name: user.name,
            email: user.email,
            role: user.role,
            active: user.active,
          });
        },
        error: () => this.notifications.show('Error al cargar usuario.', 'error'),
      });
    }
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();

    if (this.isEdit() && this.userId) {
      const { password, ...data } = values;
      const payload = password ? { ...data, password } : data;
      this.userService.update(this.userId, payload).subscribe({
        next: () => {
          this.notifications.show('Usuario actualizado.', 'success');
          void this.router.navigate(['/users']);
        },
        error: (err) => this.notifications.show(err.error?.message ?? 'Error al actualizar.', 'error'),
      });
    } else {
      this.userService.create(values).subscribe({
        next: () => {
          this.notifications.show('Usuario creado.', 'success');
          void this.router.navigate(['/users']);
        },
        error: (err) => this.notifications.show(err.error?.message ?? 'Error al crear.', 'error'),
      });
    }
  }

  onCancel(): void {
    void this.router.navigate(['/users']);
  }
}
