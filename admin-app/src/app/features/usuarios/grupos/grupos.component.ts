import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { readFirebaseCollection } from '../../../core/services/firebase-rtdb.util';

interface GroupRecord {
  id: number;
  name?: string;
}

interface GroupUserRecord {
  id?: number;
  group_id?: number;
  user_id?: number;
}

@Component({
  selector: 'app-grupos',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './grupos.component.html',
  styleUrl: './grupos.component.scss',
})
export class GruposComponent implements OnInit {
  grupos = signal<Array<GroupRecord & { usersCount: number }>>([]);
  loading = signal(true);

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [groupsRaw, usersGroupsRaw] = await Promise.all([
        readFirebaseCollection<GroupRecord>('auth_group'),
        readFirebaseCollection<GroupUserRecord>('users_groups'),
      ]);

      const usersByGroup = new Map<number, number>();
      for (const relation of usersGroupsRaw ?? []) {
        const groupId = Number(relation.group_id ?? 0);
        if (!groupId) continue;
        usersByGroup.set(groupId, (usersByGroup.get(groupId) ?? 0) + 1);
      }

      const mapped = (groupsRaw ?? [])
        .filter((item) => item != null)
        .sort((a, b) => Number(a.id ?? 0) - Number(b.id ?? 0))
        .map((group) => ({
          ...group,
          usersCount: usersByGroup.get(Number(group.id)) ?? 0,
        }));

      this.grupos.set(mapped);
    } catch {
      this.grupos.set([]);
    } finally {
      this.loading.set(false);
    }
  }
}
