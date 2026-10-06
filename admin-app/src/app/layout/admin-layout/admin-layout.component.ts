import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { HeaderComponent } from '../header/header.component';
import { ToastContainerComponent } from '../../shared/components/toast-container/toast-container.component';
import { CommonModule } from '@angular/common';
import { readStoredJson, writeStoredJson } from '../../core/services/storage.util';

const SIDEBAR_HIDDEN_KEY = 'sidebar_hidden';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, SidebarComponent, HeaderComponent, ToastContainerComponent],
  templateUrl: './admin-layout.component.html',
  styleUrl: './admin-layout.component.scss',
})
export class AdminLayoutComponent {
  readonly mobileMenuOpen = signal(false);
  readonly sidebarHidden = signal(readStoredJson<boolean>(SIDEBAR_HIDDEN_KEY, false));

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(open => !open);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  toggleSidebar(): void {
    this.sidebarHidden.update(hidden => !hidden);
    writeStoredJson(SIDEBAR_HIDDEN_KEY, this.sidebarHidden());
  }
}
