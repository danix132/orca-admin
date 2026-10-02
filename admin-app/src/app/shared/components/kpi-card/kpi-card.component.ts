import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-kpi-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="kpi-card" [ngClass]="'kpi-card--' + color">
      <div class="kpi-card__icon">
        <i [class]="'bi ' + icono"></i>
      </div>
      <div class="kpi-card__content">
        <div class="kpi-card__value">{{ prefijo }}{{ valor | number }}</div>
        <div class="kpi-card__titulo">{{ titulo }}</div>
        @if (subtitulo) {
          <div class="kpi-card__subtitulo">{{ subtitulo }}</div>
        }
        @if (link) {
          <a class="kpi-card__link" (click)="linkClick.emit()" role="button">{{ link }}</a>
        }
      </div>
    </div>
  `,
  styleUrl: './kpi-card.component.scss'
})
export class KpiCardComponent {
  @Input() titulo = '';
  @Input() valor: number | string = 0;
  @Input() icono = 'bi-circle';
  @Input() color: 'primary' | 'success' | 'warning' | 'orange' | 'danger' | 'info' | 'purple' = 'primary';
  @Input() subtitulo?: string;
  @Input() link?: string;
  @Input() prefijo = '';
  @Output() linkClick = new EventEmitter<void>();
}
