import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (visible) {
      <div class="modal-backdrop-custom" (click)="!preventClose && close()"></div>
      <div class="app-modal" [class.app-modal--fixed-layout]="fixedLayout" [style.width]="width">
        <div class="app-modal__header">
          <h5 class="app-modal__title">{{ title }}</h5>
          <button class="btn-close" (click)="close()"></button>
        </div>
        <div class="app-modal__body" [class.app-modal__body--fixed-layout]="fixedLayout">
          <ng-content></ng-content>
        </div>
      </div>
    }
  `,
  styles: [`
    .modal-backdrop-custom {
      position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 1050;
    }
    .app-modal {
      position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%);
      background: #fff; border-radius: 12px; z-index: 1055; max-height: 90vh;
      overflow-y: auto; box-shadow: 0 8px 40px rgba(0,0,0,.2); width: 560px;
      max-width: 95vw;
    }
    .app-modal--fixed-layout {
      display: flex; flex-direction: column; height: min(90vh, calc(100dvh - 24px));
      max-height: calc(100dvh - 24px); overflow: hidden;
    }
    .app-modal__header {
      display: flex; align-items: center; justify-content: space-between;
      padding: 20px 24px 16px; border-bottom: 1px solid #e2e8f0;
    }
    .app-modal__title { margin: 0; font-weight: 700; font-size: 1.05rem; }
    .app-modal__body { padding: 24px; }
    .app-modal__body--fixed-layout { display: flex; flex: 1; min-height: 0; overflow: hidden; }
    @media (max-width: 575.98px) {
      .app-modal--fixed-layout .app-modal__header { padding: 12px 16px; }
      .app-modal__body--fixed-layout { padding: 12px 16px; }
    }
  `]
})
export class ModalComponent {
  @Input() visible = false;
  @Input() title = '';
  @Input() width = '560px';
  @Input() fixedLayout = false;
  @Input() preventClose = false;
  @Output() closed = new EventEmitter<void>();

  close(): void { this.closed.emit(); }
}
