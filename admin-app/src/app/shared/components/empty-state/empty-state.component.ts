import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="empty-state">
      <i [class]="'bi ' + icon"></i>
      <h6>{{ title }}</h6>
      <p>{{ message }}</p>
    </div>
  `,
  styles: [`
    .empty-state {
      text-align: center; padding: 48px 24px; color: #adb5bd;
      i { font-size: 3rem; display: block; margin-bottom: 12px; }
      h6 { color: #6c757d; font-weight: 600; margin-bottom: 4px; }
      p { font-size: 0.9rem; margin: 0; }
    }
  `]
})
export class EmptyStateComponent {
  @Input() icon = 'bi-inbox';
  @Input() title = 'Sin resultados';
  @Input() message = 'No hay datos para mostrar.';
}
