import { ReportesService } from '../../../core/services/reportes.service';
import { ReporteIngresosComponent } from './reporte-ingresos.component';

describe('ReporteIngresosComponent', () => {
  it('exports the current rows as a readable XLSX file', async () => {
    const component = new ReporteIngresosComponent({} as unknown as ReportesService);
    component.data.set([{
      mes: 'Octubre',
      anio: 2026,
      totalPagos: 2,
      ingresosBrutos: 600,
      iva: 0,
      ingresosNetos: 600,
      ingresosPorForma: { Efectivo: 300, Tarjeta: 300 },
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
    const worksheet = workbook.getWorksheet('Ingresos por mes');
    expect(worksheet).toBeDefined();
    expect(worksheet!.getRow(2).getCell(1).value).toBe('Octubre');
    expect(worksheet!.getRow(2).getCell(7).value).toBe(300);
    expect(worksheet!.getRow(2).getCell(10).value).toBe(300);
    expect(anchorClick.calls.mostRecent().object).toEqual(jasmine.objectContaining({ download: 'reporte-ingresos.xlsx' }));
  });
});