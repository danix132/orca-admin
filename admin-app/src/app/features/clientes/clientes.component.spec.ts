import { FormBuilder } from '@angular/forms';
import { Subject, of, throwError } from 'rxjs';
import { ClientesComponent } from './clientes.component';

function createComponent(clientesService: any = {}, notifications: any = { success: jasmine.createSpy('success'), error: jasmine.createSpy('error') }) {
  return new ClientesComponent(
    clientesService,
    {} as any,
    {} as any,
    notifications,
    new FormBuilder(),
  );
}

const datosBasicos = { nombre: 'Cliente', apellidos: 'Prueba', direccion: 'Casa', comunidad: 'Pueblo' };

describe('ClientesComponent', () => {
  it('creates a client with only its basic data; documents and location belong to the contract', () => {
    const create = jasmine.createSpy('create').and.returnValue(of({ id: 950 }));
    const component = createComponent({ create, getAll: () => of([]) });
    component.form.patchValue(datosBasicos);

    component.save();

    expect(create).toHaveBeenCalledTimes(1);
    const sent = create.calls.mostRecent().args[0];
    expect(sent.nombre).toBe('Cliente');
    for (const field of ['ineFrenteUrl', 'ineReversoUrl', 'fotoCasaUrl', 'reciboUrl', 'latitud', 'longitud', 'referencia']) {
      expect(field in sent).toBeFalse();
    }
  });

  it('updates a client without touching documents or location and reports a failed save', () => {
    const update = jasmine.createSpy('update').and.returnValues(of({ id: 950 }), throwError(() => new Error('fail')));
    const notifications = { success: jasmine.createSpy('success'), error: jasmine.createSpy('error') };
    const component = createComponent({ update, getAll: () => of([]) }, notifications);
    component.editingId.set(950);
    component.form.patchValue(datosBasicos);

    component.save();
    component.save();

    const sent = update.calls.argsFor(0)[1];
    expect('fotoCasaUrl' in sent).toBeFalse();
    expect('latitud' in sent).toBeFalse();
    expect(notifications.success).toHaveBeenCalledTimes(1);
    expect(notifications.error).toHaveBeenCalledTimes(1);
    expect(component.guardando()).toBeFalse();
  });

  it('does not submit twice while the first save is pending', () => {
    const create = jasmine.createSpy('create').and.returnValue(new Subject());
    const component = createComponent({ create });
    component.form.patchValue(datosBasicos);

    component.save();
    component.save();

    expect(create).toHaveBeenCalledTimes(1);
  });

  it('keeps network assignment out of the customer actions', () => {
    const component = new ClientesComponent(
      {} as any,
      {} as any,
      {} as any,
      { error: jasmine.createSpy('error') } as any,
      new FormBuilder(),
    );

    expect(component.accionesCliente.map(action => action.action)).toEqual(['edit', 'delete']);
  });

  it('filters by whether the customer has a contract and by status', () => {
    const component = new ClientesComponent(
      {} as any,
      {} as any,
      {} as any,
      { error: jasmine.createSpy('error') } as any,
      new FormBuilder(),
    );
    const makeClient = (id: number, tieneContrato: boolean, activo: boolean) => ({
      id,
      nombre: 'Cliente',
      apellidos: String(id),
      direccion: 'Calle',
      comunidad: 'Ciudad',
      esCliente: true,
      activo,
      tieneContrato,
      tipo: 'Cliente' as const,
    });
    component.clientes.set([makeClient(1, true, true), makeClient(2, false, true), makeClient(3, true, false)]);

    component.filtroContrato.set('con');
    (component as any).aplicarFiltros();
    expect(component.filtrados().map(cliente => cliente.id)).toEqual([1, 3]);

    component.filtroEstado.set('activos');
    (component as any).aplicarFiltros();
    expect(component.filtrados().map(cliente => cliente.id)).toEqual([1]);
  });
});