import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="badge" [ngClass]="badgeClass">{{ label }}</span>
  `,
  styles: [`
    .badge { font-size: 0.78rem; padding: 4px 10px; border-radius: 20px; font-weight: 500; }
  `]
})
export class StatusBadgeComponent {
  @Input() activo = true;
  @Input() customLabel?: string;
  @Input() customClass?: string;

  get label(): string {
    if (this.customLabel) return this.customLabel;
    return this.activo ? 'Activo' : 'Inactivo';
  }

  get badgeClass(): string {
    if (this.customClass) return this.customClass;
    return this.activo ? 'bg-success' : 'bg-warning text-dark';
  }
}
