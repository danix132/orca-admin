import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="toast-container position-fixed bottom-0 end-0 p-3" style="z-index:1100">
      @for (t of notifications.notifications(); track t.id) {
        <div class="toast show align-items-center border-0"
             [ngClass]="'text-bg-' + (t.type === 'error' ? 'danger' : t.type)">
          <div class="d-flex">
            <div class="toast-body">
              <i [class]="'bi me-2 ' + iconClass(t.type)"></i>{{ t.message }}
            </div>
            <button type="button" class="btn-close btn-close-white me-2 m-auto"
                    (click)="notifications.dismiss(t.id)"></button>
          </div>
        </div>
      }
    </div>
  `
})
export class ToastContainerComponent {
  readonly notifications = inject(NotificationService);

  iconClass(type: string): string {
    const map: Record<string, string> = {
      success: 'bi-check-circle-fill',
      error: 'bi-x-circle-fill',
      warning: 'bi-exclamation-triangle-fill',
      info: 'bi-info-circle-fill',
    };
    return map[type] ?? 'bi-info-circle-fill';
  }
}
