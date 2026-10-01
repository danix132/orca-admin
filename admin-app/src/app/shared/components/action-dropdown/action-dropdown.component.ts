import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface DropdownAction {
  label: string;
  icon: string;
  action: string;
  danger?: boolean;
}

@Component({
  selector: 'app-action-dropdown',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="dropdown">
      <button class="btn btn-sm btn-outline-secondary dropdown-toggle" type="button"
              data-bs-toggle="dropdown" aria-expanded="false">
        <i class="bi bi-three-dots"></i>
      </button>
      <ul class="dropdown-menu dropdown-menu-end shadow-sm">
        @for (a of actions; track a.action) {
          <li>
            <button class="dropdown-item" [class.text-danger]="a.danger" (click)="actionClick.emit(a.action)">
              <i [class]="'bi me-2 ' + a.icon"></i>{{ a.label }}
            </button>
          </li>
        }
      </ul>
    </div>
  `
})
export class ActionDropdownComponent {
  @Input() actions: DropdownAction[] = [
    { label: 'Editar', icon: 'bi-pencil', action: 'edit' },
    { label: 'Eliminar', icon: 'bi-trash', action: 'delete', danger: true },
  ];
  @Output() actionClick = new EventEmitter<string>();
}
