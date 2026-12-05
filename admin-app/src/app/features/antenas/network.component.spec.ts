import { FormBuilder } from '@angular/forms';
import { of } from 'rxjs';
import { NetworkComponent } from './network.component';

describe('NetworkComponent deletion reassignment', () => {
  it('loads replacement sectors from the selected antenna form value', () => {
    const component = new NetworkComponent(
      {} as any,
      {} as any,
      {} as any,
      { error: jasmine.createSpy('error') } as any,
      new FormBuilder(),
      { snapshot: { routeConfig: { path: 'antenas' } }, queryParamMap: of({ get: () => null }) } as any,
      { navigate: jasmine.createSpy('navigate') } as any,
    );
    component.deletingItem.set({ type: 'antena', id: 1 });
    component.sectoriales.set([
      { id: 8, antenaId: 1, nombre: 'Sectorial origen', activo: true },
      { id: 12, antenaId: 2, nombre: 'Sectorial destino', activo: true },
    ]);
    component.reassignmentForm.controls.antenaId.setValue(2);

    component.onReassignmentAntennaChange();

    expect(component.reassignmentForm.getRawValue()).toEqual({ antenaId: 2, sectorialId: 12 });
    expect(component.sectorialesDestino.map(sectorial => sectorial.nombre)).toEqual(['Sectorial destino']);
  });

  it('lists affected contracts and chooses an active replacement sectorial', () => {
    const component = new NetworkComponent(
      {} as any,
      {} as any,
      { refreshAll: () => of([{ id: 71, clienteId: 6, clienteNombre: 'Cliente de prueba', sectorialId: 8 }]) } as any,
      { error: jasmine.createSpy('error') } as any,
      new FormBuilder(),
      { snapshot: { routeConfig: { path: 'antenas' } }, queryParamMap: of({ get: () => null }) } as any,
      { navigate: jasmine.createSpy('navigate') } as any,
    );
    component.antenas.set([
      { id: 1, nombre: 'Torre a eliminar', activo: true },
      { id: 2, nombre: 'Torre destino', activo: true },
    ]);
    component.sectoriales.set([
      { id: 8, antenaId: 1, nombre: 'Sectorial usada', activo: true },
      { id: 12, antenaId: 2, nombre: 'Sectorial destino', activo: true },
    ]);

    (component as any).requestDelete({ type: 'antena', id: 1 });

    expect(component.showReassignment()).toBeTrue();
    expect(component.affectedContracts().map(contract => contract.clienteNombre)).toEqual(['Cliente de prueba']);
    expect(component.reassignmentForm.getRawValue()).toEqual({ antenaId: 2, sectorialId: 12 });
  });
});