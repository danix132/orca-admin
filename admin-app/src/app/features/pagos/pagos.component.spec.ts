import { FormBuilder } from '@angular/forms';
import { of } from 'rxjs';
import { Contrato } from '../../core/models/contrato.model';
import { CrearPagoRequest, Pago, PeriodoPago } from '../../core/models/pago.model';
import { ContratosService } from '../../core/services/contratos.service';
import { NotificationService } from '../../core/services/notification.service';
import { PagosService } from '../../core/services/pagos.service';
import { PagosComponent } from './pagos.component';

describe('PagosComponent batch payments', () => {
  const periods: PeriodoPago[] = [
    { mes: 'Septiembre', anio: 2026 },
    { mes: 'Octubre', anio: 2026 },
  ];

  function createComponent(pagosService: Partial<PagosService> = {}) {
    const notifications = {
      success: jasmine.createSpy('success'),
      error: jasmine.createSpy('error'),
      warning: jasmine.createSpy('warning'),
    };
    return new PagosComponent(
      {
        getPeriodosPendientes: () => of(periods),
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
    component.cambiarSeleccionPeriodo(periods[0], { target: { checked: false } } as unknown as Event);

    expect(component.periodosPendientesSeleccionados()).toEqual(['2026-10']);
    expect(component.form.getRawValue()).toEqual(jasmine.objectContaining({ mes: 'Octubre', anio: 2026 }));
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
    expect(printTickets).toHaveBeenCalledOnceWith(printWindow, registeredPayments);
    expect(component.showModal()).toBeFalse();
    expect(component.guardandoLote()).toBeFalse();
  });

  it('prints one two-copy ticket page for each registered month', () => {
    const component = createComponent();
    const printDocument = {
      open: jasmine.createSpy('open'),
      write: jasmine.createSpy('write'),
      close: jasmine.createSpy('close'),
    };
    const printWindow = { document: printDocument } as unknown as Window;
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

    (component as any).escribirTickets(printWindow, payments);

    const printed = new DOMParser().parseFromString(printDocument.write.calls.mostRecent().args[0], 'text/html');
    expect(printed.querySelectorAll('.page').length).toBe(2);
    expect(Array.from(printed.querySelectorAll('[data-ticket-field="periodo"]')).map(element => element.textContent)).toEqual([
      'Septiembre 2026', 'Septiembre 2026', 'Octubre 2026', 'Octubre 2026',
    ]);
    expect(Array.from(printed.querySelectorAll('.copy-text')).map(element => element.textContent)).toEqual([
      'Copia Cliente', 'Copia Orca', 'Copia Cliente', 'Copia Orca',
    ]);
  });
});
