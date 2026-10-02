import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';

interface GroupRecord {
  id: number;
  name?: string;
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

  constructor(private readonly http: HttpClient) {}

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.http.get<Array<GroupRecord & { users_count: number }>>('/api/data/groups').subscribe({
      next: (groups) => this.grupos.set((groups || []).map(group => ({ ...group, usersCount: Number(group.users_count) || 0 }))),
      error: () => { this.grupos.set([]); this.loading.set(false); },
      complete: () => this.loading.set(false),
    });
  }
}
