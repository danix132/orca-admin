import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent {
  @Input() sidebarHidden = false;
  @Output() menuToggle = new EventEmitter<void>();

  constructor(readonly auth: AuthService) {}

  onLogout(): void {
    this.auth.logout();
  }
}
