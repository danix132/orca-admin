import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ClientesService } from './clientes.service';
import { Cliente } from '../models/cliente.model';

describe('ClientesService', () => {
  let service: ClientesService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ClientesService);
    httpTesting = TestBed.inject(HttpTestingController);
    httpTesting.expectOne('/api/data/clientes').flush([]);
  });

  afterEach(() => httpTesting.verify());

  it('maps customers without documents, location or house reference, which now belong to the contract', () => {
    let clientes: Cliente[] = [];
    service.getAll().subscribe(result => clientes = result);

    httpTesting.expectOne('/api/data/clientes').flush([{
      id: 5, first_name: 'Ana', last_name: 'Prueba', phone: '555', address: 'Calle 1', city: 'Pueblo',
      is_customer: 1, active: 1, has_contract: 1, photo: 'customers/casa.jpg', latitude: '26.1', longitude: '-108.7',
      house_reference: 'Casa azul junto a la tienda',
    }]);

    expect(clientes.length).toBe(1);
    expect(clientes[0]).toEqual(jasmine.objectContaining({ id: 5, nombre: 'Ana', comunidad: 'Pueblo', tieneContrato: true }));
    for (const field of ['fotoCasaUrl', 'reciboUrl', 'ineFrenteUrl', 'ineReversoUrl', 'latitud', 'longitud', 'referencia']) {
      expect(field in clientes[0]).toBeFalse();
    }
  });
});
