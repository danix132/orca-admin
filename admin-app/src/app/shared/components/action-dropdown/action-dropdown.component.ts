import { Component, Input, Output, EventEmitter, AfterViewInit, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';

declare const bootstrap: any;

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
      <button #toggle class="btn btn-sm btn-outline-secondary dropdown-toggle" type="button"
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
export class ActionDropdownComponent implements AfterViewInit {
  @Input() actions: DropdownAction[] = [
    { label: 'Editar', icon: 'bi-pencil', action: 'edit' },
    { label: 'Eliminar', icon: 'bi-trash', action: 'delete', danger: true },
  ];
  @Output() actionClick = new EventEmitter<string>();
  @ViewChild('toggle') private toggle!: ElementRef<HTMLButtonElement>;

  // Posición fija: el menú no queda recortado por el scroll de la tabla.
  ngAfterViewInit(): void {
    bootstrap.Dropdown.getOrCreateInstance(this.toggle.nativeElement, {
      popperConfig: { strategy: 'fixed' },
    });
  }
}
