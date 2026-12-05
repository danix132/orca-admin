import { FormBuilder } from '@angular/forms';
import { Subject, of } from 'rxjs';
import { Contrato } from '../../core/models/contrato.model';
import { CrearPagoRequest, Pago, PeriodoPago } from '../../core/models/pago.model';
import { ContratosService } from '../../core/services/contratos.service';
import { NotificationService } from '../../core/services/notification.service';
import { PagosService } from '../../core/services/pagos.service';
import { PagosComponent } from './pagos.component';
import { matchesSearchTerms } from '../../shared/utils/search.util';

describe('PagosComponent batch payments', () => {
  const periods: PeriodoPago[] = [
    { mes: 'Septiembre', anio: 2026 },
    { mes: 'Octubre', anio: 2026 },
  ];

  function createComponent(pagosService: Partial<PagosService> = {}, pendingPeriods = periods) {
    const notifications = {
      success: jasmine.createSpy('success'),
      error: jasmine.createSpy('error'),
      warning: jasmine.createSpy('warning'),
    };
    return new PagosComponent(
      {
        getPeriodosPendientes: () => of(pendingPeriods),
        getAll: () => of([]),
        ...pagosService,
      } as unknown as PagosService,
      {} as ContratosService,
      notifications as unknown as NotificationService,
      new FormBuilder(),
    );
  }

  it('keeps the remaining selected period in the single-payment form', () => {
    const component = createComponent();
    component.seleccionarContrato({ id: 12 } as Contrato);

    expect(component.periodosPendientesSeleccionados()).toEqual(['2026-09', '2026-10']);
    component.cambiarSeleccionPeriodo(periods[1], { target: { checked: false } } as unknown as Event);

    expect(component.periodosPendientesSeleccionados()).toEqual(['2026-09']);
    expect(component.form.getRawValue()).toEqual(jasmine.objectContaining({ mes: 'Septiembre', anio: 2026 }));
    expect(component.form.controls.observaciones.value).toBe(
      'Agradecemos su pago correspondiente a Septiembre 2026. Le informamos que mantiene un saldo pendiente por el mes de Octubre 2026. Para cualquier aclaración o plan de pago, favor de comunicarse con nosotros.',
    );
  });

  it('refreshes available contracts when opening a new payment', () => {
    const activeContract = { id: 12, clienteNombre: 'Cliente nuevo', status: 'Activo' } as Contrato;
    const refreshAll = jasmine.createSpy('refreshAll').and.returnValue(of([activeContract]));
    const component = new PagosComponent(
      {} as PagosService,
      { refreshAll } as unknown as ContratosService,
      { warning: jasmine.createSpy('warning') } as unknown as NotificationService,
      new FormBuilder(),
    );

    component.openNew();

    expect(refreshAll).toHaveBeenCalledOnceWith();
    expect(component.contratos()).toEqual([activeContract]);
  });

  it('finds an active contract by full name despite inconsistent spacing', () => {
    const component = createComponent();
    const contract = {
      id: 921,
      clienteNombre: 'Rosario\u00a0Torres  Zayas',
      status: 'Activo',
    } as Contrato;
    component.contratos.set([contract]);
    component.contratoBusqueda.set('Rosario Torres Zayas');

    expect(component.contratosFiltrados()).toEqual([contract]);
  });

  it('preserves manual notes when adding the automatic overdue balance text', () => {
    const component = createComponent();
    component.seleccionarContrato({ id: 12 } as Contrato);
    component.form.controls.observaciones.setValue('Recibo entregado en ventanilla.');
    component.cambiarSeleccionPeriodo(periods[1], { target: { checked: false } } as unknown as Event);

    expect(component.form.controls.observaciones.value).toContain('Agradecemos su pago correspondiente a Septiembre 2026.');
    expect(component.form.controls.observaciones.value).toContain('Recibo entregado en ventanilla.');
  });

  it('lists multiple remaining months in the automatic overdue balance text', () => {
    const threePeriods = [...periods, { mes: 'Noviembre', anio: 2026 }];
    const component = createComponent({}, threePeriods);
    component.seleccionarContrato({ id: 12 } as Contrato);
    component.cambiarSeleccionPeriodo(threePeriods[0], { target: { checked: false } } as unknown as Event);
    component.cambiarSeleccionPeriodo(threePeriods[2], { target: { checked: false } } as unknown as Event);

    expect(component.form.controls.observaciones.value).toContain(
      'mantiene un saldo pendiente por los meses de Septiembre 2026 y Noviembre 2026.',
    );
  });

  it('registers every selected period and opens one batch ticket print', () => {
    let sentPayments: CrearPagoRequest[] = [];
    const registeredPayments: Pago[] = periods.map((period, index) => ({
      id: 40 + index,
      contratoId: 12,
      clienteNombre: 'Cliente de prueba',
      antenaSectorial: 'Torre - Sectorial',
      numeroAntena: 'A-12',
      monto: 300,
      descuento: 0,
      iva: 0,
      total: 300,
      mes: period.mes,
      anio: period.anio,
      formaPago: 'Efectivo',
      fechaPago: '2026-10-06T12:30:00',
    }));
    const component = createComponent({
      createMany: (requests: CrearPagoRequest[]) => {
        sentPayments = requests;
        return of(registeredPayments);
      },
    });
    const printWindow = { document: { write: jasmine.createSpy('write') }, close: jasmine.createSpy('close') } as unknown as Window;
    spyOn(window, 'open').and.returnValue(printWindow);
    const printTickets = spyOn(component as any, 'escribirTickets');
    component.form.patchValue({
      contratoId: 12,
      mes: 'Septiembre',
      anio: 2026,
      fechaPago: '2026-10-06',
      formaPago: 'Efectivo',
      incluirIva: false,
      monto: 300,
      descuento: 0,
      observaciones: 'Cobro de varios meses',
    });
    component.periodosPendientes.set(periods);
    component.periodosPendientesSeleccionados.set(periods.map(period => component.clavePeriodo(period)));
    component.showModal.set(true);

    component.save();

    expect(sentPayments.map(payment => [payment.mes, payment.anio])).toEqual([
      ['Septiembre', 2026],
      ['Octubre', 2026],
    ]);
    expect(sentPayments.every(payment => payment.monto === 300 && payment.observaciones === 'Cobro de varios meses')).toBeTrue();
    expect(window.open).toHaveBeenCalledOnceWith('', '_blank', 'width=850,height=1100');
    expect(printTickets).toHaveBeenCalledOnceWith(printWindow, registeredPayments);
    expect(component.showModal()).toBeFalse();
    expect(component.guardandoLote()).toBeFalse();
  });

  it('prints one two-copy ticket page for each registered month', () => {
    const component = createComponent();
    const payments: Pago[] = periods.map((period, index) => ({
      id: 50 + index,
      contratoId: 12,
      clienteNombre: 'Cliente de prueba',
      antenaSectorial: 'Torre - Sectorial',
      numeroAntena: 'A-12',
      monto: 300,
      descuento: 0,
      iva: 0,
      total: 300,
      mes: period.mes,
      anio: period.anio,
      formaPago: 'Efectivo',
      fechaPago: '2026-10-06T12:30:00',
    }));

    const printed = (component as any).crearDocumentoTickets(payments) as Document;

    expect(printed.querySelectorAll('.page').length).toBe(2);
    expect(printed.querySelector('.print-actions button')).toBeNull();
    expect(printed.querySelector('script')?.textContent).toContain('window.onafterprint');
    expect(printed.querySelector('script')?.textContent).toContain('window.close()');
    expect(Array.from(printed.querySelectorAll('[data-ticket-field="periodo"]')).map(element => element.textContent)).toEqual([
      'Septiembre 2026', 'Septiembre 2026', 'Octubre 2026', 'Octubre 2026',
    ]);
    expect(Array.from(printed.querySelectorAll('.copy-text')).map(element => element.textContent)).toEqual([
      'Copia Cliente', 'Copia Orca', 'Copia Cliente', 'Copia Orca',
    ]);
  });
});

describe('PagosComponent payment search', () => {
  const filteredPayment: Pago = {
    id: 12,
    contratoId: 42,
    clienteNombre: 'Ana López',
    antenaSectorial: 'Antena - Sectorial',
    numeroAntena: 'A-42',
    monto: 300,
    descuento: 0,
    iva: 0,
    total: 300,
    mes: 'Octubre',
    anio: 2026,
    formaPago: 'Efectivo',
    fechaPago: '2026-10-05T10:00:00',
  };

  it('matches a full customer name across separate fields and irregular spaces', () => {
    expect(matchesSearchTerms(['Rosario\u00a0Torres', '  Zayas '], 'Rosario Torres Zayas')).toBeTrue();
  });

  it('sends start date, customer name, month and year to the server', () => {
    const filter = jasmine.createSpy('filter').and.returnValue(of([filteredPayment]));
    const component = new PagosComponent(
      { filter } as unknown as PagosService,
      {} as ContratosService,
      { warning: jasmine.createSpy('warning') } as unknown as NotificationService,
      new FormBuilder(),
    );
    component.filtroForm.patchValue({
      fechaInicio: '2026-10-01',
      nombre: ' Ana López ',
      mes: 'Octubre',
      anio: '2026',
    });

    component.buscar();

    expect(filter).toHaveBeenCalledOnceWith({
      fechaInicio: '2026-10-01',
      nombre: 'Ana López',
      mes: 'Octubre',
      anio: 2026,
    });
    expect(component.filtrados()).toEqual([filteredPayment]);
  });

  it('suggests customers returned by the server filter outside the recent payments', () => {
    const component = new PagosComponent(
      {} as PagosService,
      {} as ContratosService,
      { warning: jasmine.createSpy('warning') } as unknown as NotificationService,
      new FormBuilder(),
    );
    component.filtrados.set([{ ...filteredPayment, clienteNombre: 'Brisma Aracely Valdez Lopez' }]);
    component.filtroNombreVal.set('Brisma');

    expect(component.sugerencias()).toEqual(['Brisma Aracely Valdez Lopez']);
  });

  it('does not let a slower previous search overwrite newer results', () => {
    const olderSearch = new Subject<Pago[]>();
    const newerSearch = new Subject<Pago[]>();
    const filter = jasmine.createSpy('filter').and.returnValues(olderSearch, newerSearch);
    const component = new PagosComponent(
      { filter } as unknown as PagosService,
      {} as ContratosService,
      { warning: jasmine.createSpy('warning') } as unknown as NotificationService,
      new FormBuilder(),
    );

    component.filtroForm.controls.nombre.setValue('Ana');
    component.buscar();
    component.filtroForm.controls.nombre.setValue('Ana López');
    component.buscar();
    newerSearch.next([filteredPayment]);
    olderSearch.next([]);

    expect(component.filtrados()).toEqual([filteredPayment]);
  });
});

describe('PagosComponent pagination', () => {
  const payments = (total: number): Pago[] => Array.from({ length: total }, (_, index) => ({
    id: index + 1,
    contratoId: 42,
    clienteNombre: `Cliente ${index + 1}`,
    antenaSectorial: 'Antena - Sectorial',
    numeroAntena: 'A-42',
    monto: 300,
    descuento: 0,
    iva: 0,
    total: 300,
    mes: 'Octubre',
    anio: 2026,
    formaPago: 'Efectivo' as const,
    fechaPago: '2026-10-05T10:00:00',
  }));

  function createComponent(getAll: jasmine.Spy, filter = jasmine.createSpy('filter')) {
    return new PagosComponent(
      { getAll, filter } as unknown as PagosService,
      {} as ContratosService,
      { warning: jasmine.createSpy('warning') } as unknown as NotificationService,
      new FormBuilder(),
    );
  }

  it('keeps the current page when the list refreshes and clamps it when the list shrinks', () => {
    const getAll = jasmine.createSpy('getAll').and.returnValues(of(payments(35)), of(payments(35)), of(payments(15)));
    const component = createComponent(getAll);

    component.load();
    component.currentPage.set(3);
    component.load();
    expect(component.currentPage()).toBe(3);

    component.load();
    expect(component.currentPage()).toBe(2);
  });

  it('keeps the page when refreshing with active filters and resets it on a new search', () => {
    const getAll = jasmine.createSpy('getAll').and.returnValue(of(payments(35)));
    const filter = jasmine.createSpy('filter').and.returnValue(of(payments(35)));
    const component = createComponent(getAll, filter);
    component.filtroForm.patchValue({ mes: 'Octubre' });

    component.load();
    component.currentPage.set(3);
    component.load();
    expect(component.currentPage()).toBe(3);

    component.buscar();
    expect(component.currentPage()).toBe(1);
  });

  it('still resets the page when a refresh supersedes a pending search', () => {
    const olderSearch = new Subject<Pago[]>();
    const newerSearch = new Subject<Pago[]>();
    const filter = jasmine.createSpy('filter').and.returnValues(olderSearch, newerSearch);
    const component = createComponent(jasmine.createSpy('getAll'), filter);
    component.filtrados.set(payments(35));
    component.currentPage.set(3);
    component.filtroForm.patchValue({ mes: 'Octubre' });

    component.buscar();
    component.buscar(false);
    olderSearch.next(payments(35));
    newerSearch.next(payments(35));

    expect(component.currentPage()).toBe(1);
  });

  it('searches with the value just typed in the name filter', () => {
    const filter = jasmine.createSpy('filter').and.returnValue(of([]));
    const component = new PagosComponent(
      { getAll: () => of([]), filter } as unknown as PagosService,
      { getAll: () => of([]) } as unknown as ContratosService,
      { warning: jasmine.createSpy('warning') } as unknown as NotificationService,
      new FormBuilder(),
    );
    component.ngOnInit();

    component.filtroForm.controls.nombre.setValue('Ana');
    component.filtroForm.controls.nombre.setValue('Ana López');

    expect(filter.calls.allArgs().map(([params]) => params.nombre)).toEqual(['Ana', 'Ana López']);
    component.ngOnDestroy();
  });

  it('shows the full list again when the filters are cleared, ignoring late search results', () => {
    const pendingSearch = new Subject<Pago[]>();
    const filter = jasmine.createSpy('filter').and.returnValue(pendingSearch);
    const component = createComponent(jasmine.createSpy('getAll').and.returnValue(of(payments(35))), filter);
    component.load();
    component.filtroForm.patchValue({ mes: 'Octubre', nombre: 'Ana' });
    component.buscar();

    component.limpiar();
    pendingSearch.next(payments(3));

    expect(component.filtrados().length).toBe(35);
    expect(component.filtroForm.getRawValue()).toEqual({ fechaInicio: '', nombre: '', mes: '', anio: '' });
  });

  it('does not submit a payment twice while the first request is pending', () => {
    const create = jasmine.createSpy('create').and.returnValue(new Subject<Pago>());
    const component = new PagosComponent(
      { create, getAll: () => of([]), getPeriodosPendientes: () => of([]) } as unknown as PagosService,
      {} as ContratosService,
      { success: jasmine.createSpy('success'), error: jasmine.createSpy('error'), warning: jasmine.createSpy('warning') } as unknown as NotificationService,
      new FormBuilder(),
    );
    component.form.patchValue({ contratoId: 7, mes: 'Octubre', monto: 300 });

    component.save();
    component.save();

    expect(create).toHaveBeenCalledTimes(1);
    expect(component.guardandoLote()).toBeTrue();
  });
});
