import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { readFirebaseCollection } from '../../../core/services/firebase-rtdb.util';

interface RoleRecord {
  id: number;
  name?: string;
  description?: string;
  status?: number | boolean;
}

interface RoleUserRecord {
  id?: number;
  role_id?: number;
  user_id?: number;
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

  isActiveStatus(value: unknown): boolean {
    return Number(value ?? 1) === 1;
  }

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [rolesRaw, rolesUserRaw] = await Promise.all([
        readFirebaseCollection<RoleRecord>('roles'),
        readFirebaseCollection<RoleUserRecord>('roles_user'),
      ]);

      const usersByRole = new Map<number, number>();
      for (const relation of rolesUserRaw ?? []) {
        const roleId = Number(relation.role_id ?? 0);
        if (!roleId) continue;
        usersByRole.set(roleId, (usersByRole.get(roleId) ?? 0) + 1);
      }

      const mapped = (rolesRaw ?? [])
        .filter((item) => item != null)
        .sort((a, b) => Number(a.id ?? 0) - Number(b.id ?? 0))
        .map((role) => ({
          ...role,
          usersCount: usersByRole.get(Number(role.id)) ?? 0,
        }));

      this.roles.set(mapped);
    } catch {
      this.roles.set([]);
    } finally {
      this.loading.set(false);
    }
  }
}
