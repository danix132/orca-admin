import { ReportesService } from '../../../core/services/reportes.service';
import { CorteClientesComponent } from './corte-clientes.component';

describe('CorteClientesComponent', () => {
  it('exports the print date and the fixed cutoff column order', async () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.data.set([{
      contratoId: 18,
      clienteId: 4,
      clienteNombre: 'Cliente de prueba',
      comunidad: 'La comunidad',
      direccion: 'Calle 1',
      telefono: '6620000000',
      numeroContrato: 'C-18',
      numeroAntena: '18.4',
      antenaSectorial: 'Antena - Sectorial',
      servicio: 'Servicio 300',
      mensualidad: 300,
      mesesAtraso: 3,
      adeudo: 900,
    }]);
    const createObjectURL = spyOn(URL, 'createObjectURL').and.returnValue('blob:test');
    spyOn(HTMLAnchorElement.prototype, 'click');
    await component.exportar();

    const blob = createObjectURL.calls.mostRecent().args[0] as Blob;
    const exceljsModule = await import('exceljs') as typeof import('exceljs') & { default?: typeof import('exceljs') };
    const ExcelJS = exceljsModule.default ?? exceljsModule;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const worksheet = workbook.getWorksheet('Corte de clientes');

    expect(worksheet!.getCell('A1').value).toBe('LISTA DE CORTE DE CLIENTES');
    expect(String(worksheet!.getCell('A2').value)).toContain('Fecha de impresión:');
    expect(worksheet!.getRow(4).values).toEqual([
      undefined,
      'Cliente',
      'Número',
      'Teléfono',
      'Torre / sectorial',
      'Mensualidad que debe',
    ]);
    expect(worksheet!.getRow(5).getCell(1).value).toBe('Cliente de prueba');
    expect(worksheet!.getRow(5).getCell(5).value).toBe(900);
  });
});