import { FormBuilder } from '@angular/forms';
import { Subject, of, throwError } from 'rxjs';
import { Contrato } from '../../core/models/contrato.model';
import { Cliente } from '../../core/models/cliente.model';
import { normalizeSQLDate } from '../../core/services/contratos.service';
import { ContratosComponent } from './contratos.component';

function createComponent(contratosService: any = {}, notifications: any = {}): ContratosComponent {
  return new ContratosComponent(
    contratosService,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    { success: jasmine.createSpy('success'), error: jasmine.createSpy('error'), info: jasmine.createSpy('info'), ...notifications } as any,
    new FormBuilder(),
  );
}

describe('ContratosComponent', () => {
  it('normalizes SQL timestamps for the edit date input and table', () => {
    const component = createComponent();
    const contract = {
      id: 8,
      fechaInicio: normalizeSQLDate('2026-10-29T00:00:00.000Z'),
      finContrato: null,
      status: 'Activo',
    } as Contrato;

    component.openEdit(contract);

    expect(component.form.controls.fechaInicio.value).toBe('2026-10-29');
    expect(component.formatearFechaContrato('2026-10-29')).toBe('29/10/2026');
    expect(normalizeSQLDate('2026-10-29T00:00:00.000Z')).toBe('2026-10-29');
  });

  it('sets the local end date when the status changes to suspended or cancelled', () => {
    const component = createComponent();
    component.form.controls.status.setValue('Suspendido');

    component.onStatusChange();

    const date = component.form.controls.fechaFin.value;
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    component.form.controls.fechaFin.setValue('2026-10-10');
    component.form.controls.status.setValue('Cancelado');
    component.onStatusChange();
    expect(component.form.controls.fechaFin.value).toBe('2026-10-10');
  });

  it('groups duplicate client names without case, accent or spacing differences', () => {
    const component = createComponent();
    component.clientes.set([
      { id: 1, nombre: 'José', apellidos: 'García López', comunidad: '', direccion: '', esCliente: true, activo: true, tieneContrato: true, tipo: 'Cliente' },
      { id: 2, nombre: 'JOSE', apellidos: 'Garcia   Lopez', comunidad: '', direccion: '', esCliente: true, activo: true, tieneContrato: false, tipo: 'Cliente' },
      { id: 3, nombre: 'Ana', apellidos: 'López', comunidad: '', direccion: '', esCliente: true, activo: true, tieneContrato: true, tipo: 'Cliente' },
    ] as Cliente[]);
    component.contratos.set([{ id: 20, clienteId: 1, numeroContrato: 'C-20' } as Contrato]);

    const duplicate = component.clientesDuplicados();

    expect(duplicate.length).toBe(1);
    expect(duplicate[0].clientes.map(item => item.cliente.id)).toEqual([1, 2]);
    expect(duplicate[0].clientes[0].contratos.map(contract => contract.numeroContrato)).toEqual(['C-20']);
  });

  it('filters contracts by service and counts them per service', () => {
    const component = createComponent();
    component.contratos.set([
      { id: 1, clienteId: 1, servicioId: 2, status: 'Activo' },
      { id: 2, clienteId: 2, servicioId: 3, status: 'Activo' },
      { id: 3, clienteId: 3, servicioId: 3, status: 'Suspendido' },
      { id: 4, clienteId: 4, servicioId: 5, status: 'Activo' },
    ] as Contrato[]);

    component.filtroServicio = 3;
    component.aplicarFiltro();

    expect(component.filtrados().map(contract => contract.id)).toEqual([2, 3]);
    expect(component.contratosPorServicio().get(3)).toBe(2);
    expect(component.contratosPorServicio().get(5)).toBe(1);

    component.filtroStatus = 'Activo';
    component.aplicarFiltro();
    expect(component.filtrados().map(contract => contract.id)).toEqual([2]);
  });

  it('keeps the current page when data reloads and resets it when a filter changes', () => {
    const component = createComponent();
    component.contratos.set(Array.from({ length: 35 }, (_, index) => ({ id: index + 1, clienteId: index + 1, servicioId: 2, status: 'Activo' })) as Contrato[]);
    component.aplicarFiltro();
    component.currentPage.set(3);

    component.aplicarFiltro(false);
    expect(component.currentPage()).toBe(3);

    component.contratos.set((component.contratos()).slice(0, 15));
    component.aplicarFiltro(false);
    expect(component.currentPage()).toBe(2);

    component.aplicarFiltro();
    expect(component.currentPage()).toBe(1);
  });
});

describe('ContratosComponent documents, location and client IP', () => {
  const datosContrato = { clienteId: 5, servicioId: 2, antenaId: 3, sectorialId: 8, fechaInicio: '2026-10-01', precio: 300 };
  const contratoGuardado = {
    id: 9, clienteId: 5, servicioId: 2, antenaId: 3, sectorialId: 8, precio: 300, status: 'Activo', fechaInicio: '2026-10-01',
    fotoCasaUrl: '/customers/casa.jpg', reciboUrl: '/customers/recibo.jpg', ip: '10.0.0.5', latitud: 26.1, longitud: -108.7,
    referencia: 'Casa azul junto a la tienda',
  } as Contrato;
  const archivo = (nombre: string) => new File(['imagen'], nombre, { type: 'image/jpeg' });

  it('accepts an empty or valid IPv4 address and rejects anything else', () => {
    const control = createComponent().form.controls.ip;

    for (const valida of ['', '192.168.1.25', ' 10.0.0.5 ', '0.0.0.0', '255.255.255.255']) {
      control.setValue(valida);
      expect(control.valid).withContext(valida).toBeTrue();
    }
    for (const invalida of ['999.1.1.1', '192.168.1', '192.168.1.256', 'abc', '1.2.3.4.5', '192.168.01.1']) {
      control.setValue(invalida);
      expect(control.valid).withContext(invalida).toBeFalse();
    }
  });

  it('uploads the new documents and creates the contract with the IP and location', async () => {
    const uploadFile = jasmine.createSpy('uploadFile').and.callFake((_file: File, tipo: string) => of(`/customers/contratos/${tipo}/x.jpg`));
    const create = jasmine.createSpy('create').and.returnValue(of({ id: 9 }));
    const notifications = { success: jasmine.createSpy('success') };
    const component = createComponent({ uploadFile, create, getAll: () => of([]) }, notifications);
    component.form.patchValue({ ...datosContrato, ip: ' 192.168.1.25 ', referencia: '  Casa azul junto a la tienda  ' });
    component.documentos.update(estado => ({
      ...estado,
      fotoCasa: { archivo: archivo('casa.jpg'), vista: null },
      ineFrente: { archivo: archivo('ine.jpg'), vista: null },
    }));
    component.onLocationChange({ lat: 26.0715, lng: -108.7742 });

    await component.save();

    expect(uploadFile).toHaveBeenCalledTimes(2);
    const datos = create.calls.mostRecent().args[0];
    expect(datos.ip).toBe('192.168.1.25');
    expect(datos.referencia).toBe('Casa azul junto a la tienda');
    expect(datos.fotoCasaUrl).toBe('/customers/contratos/foto-casa/x.jpg');
    expect(datos.ineFrenteUrl).toBe('/customers/contratos/ine-frente/x.jpg');
    expect('reciboUrl' in datos).toBeFalse();
    expect(datos.latitud).toBe(26.0715);
    expect(datos.longitud).toBe(-108.7742);
    expect(notifications.success).toHaveBeenCalledWith('Contrato creado.');
    expect(component.guardando()).toBeFalse();
  });

  it('on edit sends removed documents as empty and leaves unchanged ones out of the request', async () => {
    const update = jasmine.createSpy('update').and.returnValue(of({ id: 9 }));
    const component = createComponent({ update, uploadFile: jasmine.createSpy('uploadFile'), getAll: () => of([]) });
    component.openEdit(contratoGuardado);
    component.removeFile('reciboLuz');
    component.onCoordinatesChange({ target: { value: '' } } as unknown as Event);

    await component.save();

    const [id, datos] = update.calls.mostRecent().args;
    expect(id).toBe(9);
    expect(datos.reciboUrl).toBe('');
    expect('fotoCasaUrl' in datos).toBeFalse();
    expect(datos.ip).toBe('10.0.0.5');
    expect(datos.latitud).toBe('');
    expect(datos.longitud).toBe('');
  });

  it('on edit leaves the location out of the request when it did not change', async () => {
    const update = jasmine.createSpy('update').and.returnValue(of({ id: 9 }));
    const component = createComponent({ update, getAll: () => of([]) });
    component.openEdit(contratoGuardado);

    await component.save();

    const datos = update.calls.mostRecent().args[1];
    expect('latitud' in datos).toBeFalse();
    expect('longitud' in datos).toBeFalse();
    expect(datos.ip).toBe('10.0.0.5');
  });

  it('shows the server message and allows saving again when the contract cannot be saved', async () => {
    spyOn(console, 'error');
    const create = jasmine.createSpy('create').and.returnValue(throwError(() => ({ error: { error: 'La IP del cliente no es válida.' } })));
    const notifications = { error: jasmine.createSpy('error') };
    const component = createComponent({ create, getAll: () => of([]) }, notifications);
    component.form.patchValue(datosContrato);
    component.showModal.set(true);

    await component.save();

    expect(notifications.error).toHaveBeenCalledWith('La IP del cliente no es válida.');
    expect(component.guardando()).toBeFalse();
    expect(component.showModal()).toBeTrue();
  });

  it('does not save while the IP or the typed coordinates are not valid', async () => {
    const create = jasmine.createSpy('create');
    const notifications = { error: jasmine.createSpy('error') };
    const component = createComponent({ create }, notifications);
    component.form.patchValue({ ...datosContrato, ip: '999.1.1.1' });

    await component.save();
    expect(create).not.toHaveBeenCalled();

    component.form.patchValue({ ip: '' });
    component.onCoordinatesChange({ target: { value: 'no son coordenadas' } } as unknown as Event);
    await component.save();

    expect(create).not.toHaveBeenCalled();
    expect(notifications.error).toHaveBeenCalledWith('Corrige las coordenadas antes de guardar.');
  });

  it('does not save twice while the first save is pending', async () => {
    const pendiente = new Subject<unknown>();
    const create = jasmine.createSpy('create').and.returnValue(pendiente);
    const component = createComponent({ create, getAll: () => of([]) });
    component.form.patchValue(datosContrato);

    const primero = component.save();
    const segundo = component.save();
    await new Promise(resolve => setTimeout(resolve));
    expect(create).toHaveBeenCalledTimes(1);
    pendiente.next({ id: 1 });
    await Promise.all([primero, segundo]);
  });

  it('loads the IP, documents and location of the contract when editing and clears them for a new one', () => {
    const component = createComponent();

    component.openEdit(contratoGuardado);

    expect(component.form.controls.ip.value).toBe('10.0.0.5');
    expect(component.form.controls.referencia.value).toBe('Casa azul junto a la tienda');
    expect(component.documentos().fotoCasa.vista).toBe('/customers/casa.jpg');
    expect(component.documentos().ineFrente.vista).toBeNull();
    expect(component.selectedLat()).toBe(26.1);
    expect(component.coordenadasTexto()).toBe('26.1, -108.7');

    component.openNew();

    expect(component.form.controls.ip.value).toBe('');
    expect(component.form.controls.referencia.value).toBe('');
    expect(component.documentos().fotoCasa.vista).toBeNull();
    expect(component.selectedLat()).toBeNull();
    expect(component.coordenadasTexto()).toBe('');
  });

  it('filters contracts by missing document and location, and finds them by IP', () => {
    const component = createComponent();
    const base = { clienteId: 1, servicioId: 2, status: 'Activo' };
    const todosLosDocumentos = { fotoCasaUrl: '/a', reciboUrl: '/b', ineFrenteUrl: '/c', ineReversoUrl: '/d' };
    component.contratos.set([
      { id: 1, ...base, ...todosLosDocumentos, latitud: 26, longitud: -108, ip: '10.0.0.1' },
      { id: 2, ...base, fotoCasaUrl: '/a', ip: '10.0.0.2' },
      { id: 3, ...base, latitud: 26.2, longitud: -108.2 },
      { id: 4, ...base, ...todosLosDocumentos },
    ] as Contrato[]);
    const ids = () => component.filtrados().map(contrato => contrato.id);

    component.filtroDocumento = 'reciboLuz';
    component.aplicarFiltro();
    expect(ids()).toEqual([2, 3]);

    component.filtroDocumento = 'ubicacion';
    component.aplicarFiltro();
    expect(ids()).toEqual([2, 4]);

    component.filtroDocumento = 'cualquiera';
    component.aplicarFiltro();
    expect(ids()).toEqual([2, 3, 4]);

    component.filtroDocumento = 'todos';
    component.filtroUbicacion = 'sin';
    component.aplicarFiltro();
    expect(ids()).toEqual([2, 4]);

    component.filtroUbicacion = 'con';
    component.aplicarFiltro();
    expect(ids()).toEqual([1, 3]);

    component.filtroUbicacion = 'todos';
    component.filtroSearch = '10.0.0.2';
    component.aplicarFiltro();
    expect(ids()).toEqual([2]);
  });

  it('finds a contract by the house reference typed in its note', () => {
    const component = createComponent();
    const base = { clienteId: 1, servicioId: 2, status: 'Activo' };
    component.contratos.set([
      { id: 1, ...base, referencia: 'Casa azul junto a la tienda' },
      { id: 2, ...base, referencia: 'Frente al parque, portón negro' },
      { id: 3, ...base },
    ] as Contrato[]);

    component.filtroSearch = 'portón negro';
    component.aplicarFiltro();

    expect(component.filtrados().map(contrato => contrato.id)).toEqual([2]);
  });

  it('on edit sends the house reference so the note can be changed or cleared', async () => {
    const update = jasmine.createSpy('update').and.returnValue(of({ id: 9 }));
    const component = createComponent({ update, getAll: () => of([]) });
    component.openEdit(contratoGuardado);

    component.form.patchValue({ referencia: '  Portón verde  ' });
    await component.save();
    expect(update.calls.mostRecent().args[1].referencia).toBe('Portón verde');

    component.openEdit(contratoGuardado);
    component.form.patchValue({ referencia: '' });
    await component.save();
    expect(update.calls.mostRecent().args[1].referencia).toBe('');
  });

  it('describes the pin of each contract according to its location and reference', () => {
    const component = createComponent();
    const sinUbicacion = { ...contratoGuardado, latitud: undefined, longitud: undefined };

    expect(component.tituloUbicacion(contratoGuardado)).toBe('Ver ubicación en el mapa. Referencia: Casa azul junto a la tienda');
    expect(component.tituloUbicacion({ ...contratoGuardado, referencia: '' })).toBe('Ver ubicación en el mapa');
    expect(component.tituloUbicacion(sinUbicacion)).toBe('Sin ubicación en el mapa. Referencia: Casa azul junto a la tienda');
    expect(component.tituloUbicacion({ ...sinUbicacion, referencia: undefined })).toBe('Sin ubicación en el mapa');
  });

  describe('text to copy from the location modal', () => {
    const cliente = { id: 5, nombre: 'Ana', apellidos: 'López', comunidad: 'Buenavista', direccion: 'Calle 1' } as Cliente;
    const contrato = { ...contratoGuardado, numeroContrato: 'C-9', antenaNombre: 'gasolinera', sectorialNombre: 'macoyahui 2.4' } as Contrato;

    it('lists contract, community, tower / sectorial, reference and the map link', () => {
      const component = createComponent();
      component.clientes.set([cliente]);

      component.verUbicacion(contrato);

      expect(component.textoUbicacion()).toBe([
        'Contrato: C-9 - Ana López',
        'Comunidad: Buenavista',
        'Torre / Sectorial: gasolinera - macoyahui 2.4',
        'Referencia: Casa azul junto a la tienda',
        'Ubicación: https://www.google.com/maps?q=26.1,-108.7',
      ].join('\n'));
    });

    it('leaves out the reference and map lines when the contract has neither', () => {
      const component = createComponent();
      component.clientes.set([cliente]);

      component.verUbicacion({ ...contrato, referencia: '  ', latitud: undefined, longitud: undefined });

      expect(component.textoUbicacion()).toBe([
        'Contrato: C-9 - Ana López',
        'Comunidad: Buenavista',
        'Torre / Sectorial: gasolinera - macoyahui 2.4',
      ].join('\n'));
    });

    it('copies everything at once and warns when the browser refuses', async () => {
      const notifications = { success: jasmine.createSpy('success'), error: jasmine.createSpy('error') };
      const component = createComponent({}, notifications);
      component.verUbicacion(contrato);
      const writeText = spyOn(navigator.clipboard, 'writeText').and.resolveTo();

      await component.copiarDatosUbicacion();
      expect(writeText).toHaveBeenCalledWith(component.textoUbicacion());
      expect(notifications.success).toHaveBeenCalledWith('Datos copiados al portapapeles.');

      writeText.and.rejectWith(new Error('denegado'));
      await component.copiarDatosUbicacion();
      expect(notifications.error).toHaveBeenCalledTimes(1);
    });
  });
});

describe('ContratosComponent contracts without antenna or sectorial', () => {
  const sinRed = { id: 21, clienteId: 5, servicioId: 2, antenaId: 0, sectorialId: 0, precio: 300, status: 'Activo', fechaInicio: '2020-10-01' } as Contrato;
  const conRed = { ...sinRed, id: 22, antenaId: 3, sectorialId: 8 } as Contrato;

  it('lets an old contract without network be saved so it can be suspended', async () => {
    const update = jasmine.createSpy('update').and.returnValue(of({ id: 21 }));
    const component = createComponent({ update, getAll: () => of([]) });
    component.openEdit(sinRed);

    expect(component.sinRedAsignada()).toBeTrue();
    component.form.patchValue({ status: 'Suspendido' });
    expect(component.form.valid).toBeTrue();
    await component.save();

    expect(update).toHaveBeenCalledTimes(1);
    expect(update.calls.mostRecent().args[0]).toBe(21);
    expect(update.calls.mostRecent().args[1].status).toBe('Suspendido');
  });

  it('still requires antenna and sectorial for new contracts and for contracts that already have them', () => {
    const component = createComponent();

    component.openEdit(conRed);
    expect(component.sinRedAsignada()).toBeFalse();
    component.form.patchValue({ antenaId: 0, sectorialId: 0 });
    expect(component.form.invalid).toBeTrue();

    component.openEdit(sinRed);
    expect(component.form.valid).toBeTrue();

    component.openNew();
    expect(component.sinRedAsignada()).toBeFalse();
    component.form.patchValue({ clienteId: 5, servicioId: 2, fechaInicio: '2026-10-01', precio: 300 });
    expect(component.form.invalid).toBeTrue();
  });

  it('asks for both antenna and sectorial when only one of them is chosen', async () => {
    const update = jasmine.createSpy('update').and.returnValue(of({ id: 21 }));
    const notifications = { error: jasmine.createSpy('error') };
    const component = createComponent({ update, getAll: () => of([]) }, notifications);
    component.openEdit(sinRed);

    component.form.patchValue({ antenaId: 3 });
    await component.save();

    expect(update).not.toHaveBeenCalled();
    expect(notifications.error).toHaveBeenCalledWith('Elige la antena y la sectorial, o deja las dos sin asignar.');
  });

  it('shows no antenna or sectorial name for contracts without network', () => {
    const component = createComponent();

    expect(component.getAntenaNombre(0)).toBe('');
    expect(component.getSectorialNombre(0, 0)).toBe('');
    expect(component.getSectorialNombre(undefined, undefined)).toBe('');
  });
});