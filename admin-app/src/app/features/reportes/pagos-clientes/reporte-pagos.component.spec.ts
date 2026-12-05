import { ReportesService } from '../../../core/services/reportes.service';
import { AntenasService } from '../../../core/services/antenas.service';
import { SectorialesService } from '../../../core/services/sectoriales.service';
import { ReportePagosComponent } from './reporte-pagos.component';

describe('ReportePagosComponent', () => {
  it('exports the current rows as a readable XLSX file', async () => {
    const component = new ReportePagosComponent(
      {} as unknown as ReportesService,
      {} as unknown as AntenasService,
      {} as unknown as SectorialesService,
    );
    component.data.set([{
      clienteId: 7,
      clienteNombre: 'Cliente de prueba',
      antenaSectorial: 'Antena - Sectorial',
      contratos: 1,
      totalPagos: 2,
      totalPagado: 600,
      adeudo: 300,
    }]);

    const createObjectURL = spyOn(URL, 'createObjectURL').and.returnValue('blob:test');
    const anchorClick = spyOn(HTMLAnchorElement.prototype, 'click');

    await component.exportar();

    const blob = createObjectURL.calls.mostRecent().args[0] as Blob;
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    const exceljsModule = await import('exceljs') as typeof import('exceljs') & { default?: typeof import('exceljs') };
    const ExcelJS = exceljsModule.default ?? exceljsModule;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const worksheet = workbook.getWorksheet('Pagos por cliente');
    expect(worksheet).toBeDefined();
    expect(worksheet!.getRow(2).getCell(1).value).toBe('Cliente de prueba');
    expect(worksheet!.columnCount).toBe(4);
    expect(worksheet!.getRow(1).values).toEqual([undefined, 'Cliente', 'Antena_Sectorial', 'Contratos', 'Adeudo_Mes_Actual']);
    expect(worksheet!.getRow(2).getCell(4).value).toBe(300);
    expect(anchorClick.calls.mostRecent().object).toEqual(jasmine.objectContaining({ download: 'reporte-pagos.xlsx' }));
  });
});