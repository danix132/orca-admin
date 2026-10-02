import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';

interface RoleRecord {
  id: number;
  name?: string;
  description?: string;
  status?: number | boolean;
}

@Component({
  selector: 'app-roles',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.scss',
})
export class RolesComponent implements OnInit {
  roles = signal<Array<RoleRecord & { usersCount: number }>>([]);
  loading = signal(true);

  constructor(private readonly http: HttpClient) {}

  isActiveStatus(value: unknown): boolean {
    return Number(value ?? 1) === 1;
  }

  ngOnInit(): void {
    this.load();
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
