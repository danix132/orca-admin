import { DashboardMapaCliente } from '../../core/models/dashboard.model';
import { DashboardMapComponent } from './dashboard-map.component';

describe('DashboardMapComponent', () => {
  it('groups clients by tower and gives each tower a distinct color', () => {
    const component = new DashboardMapComponent();
    component.clientes = [
      { clienteId: 1, clienteNombre: 'Cliente Uno', latitud: 26, longitud: -108, torreId: 2, torreNombre: 'Torre B' },
      { clienteId: 2, clienteNombre: 'Cliente Dos', latitud: 26.1, longitud: -108.1, torreId: 2, torreNombre: 'Torre B' },
      { clienteId: 3, clienteNombre: 'Cliente Tres', latitud: 26.2, longitud: -108.2, torreId: 5, torreNombre: 'Torre A' },
      { clienteId: 4, clienteNombre: 'Sin torre', latitud: 26.3, longitud: -108.3, torreId: 0, torreNombre: '' },
    ] satisfies DashboardMapaCliente[];

    const legend = component.torres;

    expect(legend.length).toBe(3);
    expect(legend.filter(tower => tower.nombre === 'Torre B').length).toBe(1);
    expect(legend.find(tower => tower.nombre === 'Torre B')?.color).not.toBe(legend.find(tower => tower.nombre === 'Torre A')?.color);
    expect(legend.find(tower => tower.nombre === 'Sin torre')?.color).not.toBe(legend.find(tower => tower.nombre === 'Torre A')?.color);
  });

  it('switches the selected base layer', () => {
    const component = new DashboardMapComponent();

    component.setBaseLayer('satellite');
    expect(component.selectedLayer).toBe('satellite');

    component.setBaseLayer('street');
    expect(component.selectedLayer).toBe('street');
  });
});