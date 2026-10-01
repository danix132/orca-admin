import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { User } from '../../../core/models/user.model';
import { UserService } from '../../../core/services/user.service';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-user-list',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './user-list.component.html',
  styleUrl: './user-list.component.scss',
})
export class UserListComponent implements OnInit {
  readonly users = signal<User[]>([]);

  constructor(
    private readonly userService: UserService,
    private readonly notifications: NotificationService,
  ) {}

  ngOnInit(): void {
    this.loadUsers();
  }

  deleteUser(id: number): void {
    this.userService.delete(id).subscribe({
      next: () => {
        this.notifications.show('Usuario eliminado.', 'success');
        this.loadUsers();
      },
      error: () => this.notifications.show('Error al eliminar usuario.', 'error'),
    });
  }

  private loadUsers(): void {
    this.userService.getAll().subscribe({
      next: (res) => this.users.set(res.data),
      error: () => this.notifications.show('Error al cargar usuarios.', 'error'),
    });
  }
}
