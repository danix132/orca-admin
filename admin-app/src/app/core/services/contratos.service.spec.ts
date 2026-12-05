import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ContratosService, mapContractFromSQL } from './contratos.service';

describe('ContratosService', () => {
  let service: ContratosService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ContratosService);
    httpTesting = TestBed.inject(HttpTestingController);
    httpTesting.expectOne('/api/data/contratos').flush([]);
  });

  afterEach(() => httpTesting.verify());

  it('sends a contract document to the authenticated same-origin endpoint', () => {
    const file = new File(['synthetic image'], 'ine.png', { type: 'image/png' });
    let url = '';
    service.uploadFile(file, 'ine-frente').subscribe(result => url = result);

    const request = httpTesting.expectOne('/api/data/contratos/archivos');
    expect(request.request.method).toBe('POST');
    const form = request.request.body as FormData;
    const uploadedFile = form.get('archivo') as File;
    expect(uploadedFile.name).toBe(file.name);
    expect(uploadedFile.size).toBe(file.size);
    expect(form.get('tipo')).toBe('ine-frente');
    request.flush({ url: '/customers/contratos/ine-frente/test.png' });

    expect(url).toBe('/customers/contratos/ine-frente/test.png');
  });

  it('sends the client IP, documents and location when creating and updating a contract', fakeAsync(() => {
    const datos = {
      clienteId: 5, servicioId: 2, antenaId: 3, sectorialId: 8, diaCobro: 5, fechaInicio: '2026-10-01',
      precio: 300, status: 'Activo', ip: '192.168.1.25', fotoCasaUrl: '/customers/contratos/foto-casa/a.jpg',
      latitud: 26.07, longitud: -108.77,
    };

    service.create(datos).subscribe();
    const creation = httpTesting.expectOne('/api/data/contratos');
    expect(creation.request.method).toBe('POST');
    expect(creation.request.body).toEqual(datos);
    creation.flush({ success: true, id: 9 });
    tick(300);
    httpTesting.expectOne('/api/data/contratos').flush([]);

    service.update(9, { ip: '', latitud: '', longitud: '' }).subscribe();
    const update = httpTesting.expectOne('/api/data/contratos/9');
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual({ ip: '', latitud: '', longitud: '' });
    update.flush({ success: true });
    tick(300);
    httpTesting.expectOne('/api/data/contratos').flush([]);
  }));
});

describe('mapContractFromSQL', () => {
  const row = {
    id: 12, customer_id: 5, service_id: 2, antenna_id: 3, sectorial_id: 8, status: 1,
    date_initial: '2026-10-01T00:00:00.000Z', service_price: '300.00',
  };

  it('maps the client IP, documents, location and house reference of the contract', () => {
    const contract = mapContractFromSQL({
      ...row,
      ip_address: '192.168.1.25',
      photo: 'customers/casa.jpg',
      bill: '/customers/contratos/recibo-luz/r.png',
      ine1: 'https://example.com/ine1.jpg',
      ine2: '',
      latitude: '26.0715',
      longitude: '-108.7742',
      house_reference: '  Casa azul junto a la tienda ',
    });

    expect(contract.ip).toBe('192.168.1.25');
    expect(contract.fotoCasaUrl).toBe('/customers/casa.jpg');
    expect(contract.reciboUrl).toBe('/customers/contratos/recibo-luz/r.png');
    expect(contract.ineFrenteUrl).toBe('https://example.com/ine1.jpg');
    expect(contract.ineReversoUrl).toBeUndefined();
    expect(contract.latitud).toBe(26.0715);
    expect(contract.longitud).toBe(-108.7742);
    expect(contract.referencia).toBe('Casa azul junto a la tienda');
  });

  it('leaves the IP, documents, location and reference empty when the contract has none', () => {
    const contract = mapContractFromSQL({ ...row, ip_address: null, photo: '', bill: '', ine1: '', ine2: '', latitude: '', longitude: '', house_reference: '  ' });

    expect(contract.ip).toBeUndefined();
    expect(contract.fotoCasaUrl).toBeUndefined();
    expect(contract.latitud).toBeUndefined();
    expect(contract.longitud).toBeUndefined();
    expect(contract.referencia).toBeUndefined();
  });

  it('reads the status from both status and active so suspended and cancelled legacy contracts show correctly', () => {
    const status = (valores: { status: number; active?: string }) => mapContractFromSQL({ ...row, ...valores }).status;

    expect(status({ status: 1, active: 'A' })).toBe('Activo');
    expect(status({ status: 1, active: 'S' })).toBe('Suspendido');
    expect(status({ status: 0, active: 'S' })).toBe('Suspendido');
    expect(status({ status: 0, active: 'A' })).toBe('Suspendido');
    expect(status({ status: 1, active: 'C' })).toBe('Cancelado');
    expect(status({ status: 2, active: 'C' })).toBe('Cancelado');
    expect(status({ status: 2 })).toBe('Cancelado');
    expect(status({ status: 1 })).toBe('Activo');
  });

  it('leaves the antenna and sectorial names empty when the contract has none assigned', () => {
    const sinRed = mapContractFromSQL({ ...row, antenna_id: null, sectorial_id: null });
    const conRed = mapContractFromSQL({ ...row, antenna_name: 'Torre', sectorial_name: 'Sec 1' });

    expect(sinRed.antenaNombre).toBe('');
    expect(sinRed.sectorialNombre).toBe('');
    expect(sinRed.antenaSectorial).toBe('');
    expect(conRed.antenaSectorial).toBe('Torre - Sec 1');
  });
});
