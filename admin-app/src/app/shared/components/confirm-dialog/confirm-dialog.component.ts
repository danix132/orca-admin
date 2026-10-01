import { Component, Input, Output, EventEmitter, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (visible) {
      <div class="modal-backdrop-custom" (click)="cancel()"></div>
      <div class="confirm-dialog">
        <div class="confirm-dialog__icon">
          <i class="bi bi-exclamation-triangle-fill text-danger fs-1"></i>
        </div>
        <h5>{{ title }}</h5>
        <p class="text-muted">{{ message }}</p>
        <div class="d-flex gap-2 justify-content-center">
          <button class="btn btn-outline-secondary" (click)="cancel()">Cancelar</button>
          <button class="btn btn-danger" (click)="confirm()">{{ confirmLabel }}</button>
        </div>
      </div>
    }
  `,
  styles: [`
    .modal-backdrop-custom {
      position: fixed; inset: 0; background: rgba(0,0,0,.4); z-index: 1050;
    }
    .confirm-dialog {
      position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%);
      background: #fff; border-radius: 12px; padding: 32px 40px; z-index: 1055;
      text-align: center; min-width: 320px; box-shadow: 0 8px 32px rgba(0,0,0,.2);
    }
    .confirm-dialog__icon { margin-bottom: 12px; }
    h5 { font-weight: 700; margin-bottom: 8px; }
    p { margin-bottom: 20px; }
  `]
})
export class ConfirmDialogComponent {
  @Input() visible = false;
  @Input() title = '¿Confirmar eliminación?';
  @Input() message = 'Esta acción no se puede deshacer.';
  @Input() confirmLabel = 'Eliminar';
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  confirm(): void { this.confirmed.emit(); }
  cancel(): void { this.cancelled.emit(); }
}
