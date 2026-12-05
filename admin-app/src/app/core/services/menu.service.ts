import { Injectable, signal } from '@angular/core';
import { readFirebaseCollection } from './firebase-rtdb.util';
import { MenuItem } from '../models/menu.model';

type RemoteModuleItem = {
  id: number;
  title?: string;
  module?: string;
  url?: string;
  icon?: string;
  order?: number;
  has_submenu?: number | boolean;
  status?: number | boolean;
};

type RemoteModuleSubitem = {
  id: number;
  item_id?: number;
  title?: string;
  module?: string;
  url?: string;
  icon?: string;
  order?: number;
  status?: number | boolean;
};

const FALLBACK_MENU: MenuItem[] = [
  { label: 'Dashboard', icon: 'bi-speedometer2', route: '/dashboard' },
  { label: 'Pagos', icon: 'bi-credit-card', route: '/pagos' },
  { label: 'Contratos', icon: 'bi-file-earmark-text', route: '/contratos' },
  { label: 'Clientes', icon: 'bi-people', route: '/clientes' },
  {
    label: 'Reportes',
    icon: 'bi-bar-chart-line',
    children: [
      { label: 'Pagos de clientes', icon: 'bi-receipt', route: '/reportes/pagos-clientes' },
      { label: 'Ingresos del mes', icon: 'bi-graph-up-arrow', route: '/reportes/ingresos-mes' },
      { label: 'Corte de clientes', icon: 'bi-scissors', route: '/reportes/corte-clientes' },
    ],
  },
  { label: 'Antenas y sectoriales', icon: 'bi-broadcast-pin', route: '/antenas' },
  { label: 'Servicios', icon: 'bi-lightning-charge', route: '/servicios' },
  {
    label: 'Usuarios',
    icon: 'bi-person-gear',
    children: [
      { label: 'Accesos', icon: 'bi-shield-lock', route: '/usuarios/accesos' },
      { label: 'Roles', icon: 'bi-people', route: '/usuarios/roles' },
      { label: 'Grupos', icon: 'bi-collection', route: '/usuarios/grupos' },
    ],
  },
];

@Injectable({ providedIn: 'root' })
export class MenuService {
  readonly menuItems = signal<MenuItem[]>(FALLBACK_MENU);

  constructor() {
    void this.loadMenuFromDatabase();
  }

  private iconForItem(title?: string, icon?: string): string {
    const normalized = String(title || icon || '').toLowerCase();

    if (normalized.includes('dashboard')) return 'bi-speedometer2';
    if (normalized.includes('cliente')) return 'bi-people';
    if (normalized.includes('servicio')) return 'bi-lightning-charge';
    if (normalized.includes('contrato')) return 'bi-file-earmark-text';
    if (normalized.includes('pago')) return 'bi-credit-card';
    if (normalized.includes('corte')) return 'bi-scissors';
    if (normalized.includes('reporte') || normalized.includes('ingreso')) return 'bi-bar-chart-line';
    if (normalized.includes('antena')) return 'bi-broadcast-pin';
    if (normalized.includes('sectorial')) return 'bi-wifi';
    if (normalized.includes('rol')) return 'bi-people';
    if (normalized.includes('grupo')) return 'bi-collection';
    if (normalized.includes('acceso')) return 'bi-shield-lock';
    return 'bi-grid-3x3-gap';
  }

  private resolveRoute(title?: string, module?: string, url?: string): string | undefined {
    const key = `${String(title || '')} ${String(module || '')} ${String(url || '')}`.toLowerCase();

    if (key.includes('dashboard')) return '/dashboard';
    if (key.includes('corte') && key.includes('cliente')) return '/reportes/corte-clientes';
    if (key.includes('cliente') && !key.includes('pago')) return '/clientes';
    if (key.includes('servicio')) return '/servicios';
    if (key.includes('contrato') && !key.includes('pago')) return '/contratos';
    if (key.includes('pago') && !key.includes('cliente')) return '/pagos';
    if (key.includes('reporte') && key.includes('pago')) return '/reportes/pagos-clientes';
    if (key.includes('reporte') && (key.includes('ingreso') || key.includes('mes'))) return '/reportes/ingresos-mes';
    if (key.includes('antena') && !key.includes('sectorial')) return '/antenas';
    if (key.includes('sectorial')) return '/antenas?vista=sectoriales';
    if (key.includes('acceso')) return '/usuarios/accesos';
    if (key.includes('rol')) return '/usuarios/roles';
    if (key.includes('grupo')) return '/usuarios/grupos';
    return undefined;
  }

  private async loadMenuFromDatabase(): Promise<void> {
    try {
      const [itemsRaw, subitemsRaw] = await Promise.all([
        readFirebaseCollection<RemoteModuleItem>('modules_items'),
        readFirebaseCollection<RemoteModuleSubitem>('modules_subitems'),
      ]);

      const items = (itemsRaw ?? [])
        .filter((item) => item != null && Number(item.status ?? 1) === 1)
        .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
      const subitems = (subitemsRaw ?? [])
        .filter((item) => item != null && Number(item.status ?? 1) === 1)
        .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));

      if (items.length === 0) {
        this.menuItems.set(FALLBACK_MENU);
        return;
      }

      const childrenByItem = new Map<number, MenuItem[]>();
      for (const sub of subitems) {
        const parentId = Number(sub.item_id ?? 0);
        if (!parentId) continue;
        const route = this.resolveRoute(sub.title, sub.module, sub.url);
        if (!route) continue;

        const child: MenuItem = {
          label: sub.title || 'Submódulo',
          icon: this.iconForItem(sub.title, sub.icon),
          route,
        };
        const current = childrenByItem.get(parentId) ?? [];
        current.push(child);
        childrenByItem.set(parentId, current);
      }

      const menu: MenuItem[] = [{ label: 'Dashboard', icon: 'bi-speedometer2', route: '/dashboard' }];

      for (const item of items) {
        const children = childrenByItem.get(Number(item.id)) ?? [];
        const route = this.resolveRoute(item.title, item.module, item.url);
        const isNetworkItem = route?.startsWith('/antenas') || route === '/sectoriales'
          || children.some(child => child.route?.startsWith('/antenas') || child.route === '/sectoriales');
        if (isNetworkItem) {
          if (!menu.some(existing => existing.route?.startsWith('/antenas'))) {
            menu.push({ label: 'Antenas y sectoriales', icon: 'bi-broadcast-pin', route: '/antenas' });
          }
          continue;
        }
        if (!route && children.length === 0) continue;
        const entry: MenuItem = {
          label: item.title || 'Módulo',
          icon: this.iconForItem(item.title, item.icon),
        };

        if (children.length > 0) {
          entry.children = children;
          if (route) {
            entry.route = route;
          }
        } else {
          entry.route = route;
        }

        if (entry.label !== 'Dashboard') {
          menu.push(entry);
        }
      }

      const reportsItem = menu.find(item => item.label.toLowerCase().includes('report'));
      const cutoffItem = FALLBACK_MENU.find(item => item.label === 'Reportes')?.children?.find(child => child.route === '/reportes/corte-clientes');
      if (reportsItem && cutoffItem) {
        reportsItem.children ??= [];
        if (!reportsItem.children.some(child => child.route === cutoffItem.route)) {
          reportsItem.children.push(cutoffItem);
        }
      } else if (!reportsItem) {
        const fallbackReports = FALLBACK_MENU.find(item => item.label === 'Reportes');
        if (fallbackReports) menu.push(fallbackReports);
      }

      this.menuItems.set(menu.length > 1 ? menu : FALLBACK_MENU);
    } catch {
      this.menuItems.set(FALLBACK_MENU);
    }
  }
}
