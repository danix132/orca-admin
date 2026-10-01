import { Component, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { MenuService } from '../../core/services/menu.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent {
  openMenus = signal<Set<string>>(new Set());

  readonly navItems = this.menuService.menuItems;

  constructor(private readonly menuService: MenuService) {}

  toggleMenu(label: string): void {
    const current = this.openMenus();
    const next = new Set(current);
    if (next.has(label)) next.delete(label);
    else next.add(label);
    this.openMenus.set(next);
  }

  isOpen(label: string): boolean {
    return this.openMenus().has(label);
  }
}
