import { ReportesService } from '../../../core/services/reportes.service';
import { CorteClientesComponent } from './corte-clientes.component';

describe('CorteClientesComponent', () => {
  it('exports the print date and fixed columns while respecting the shared sectorial order', async () => {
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
      sectorialId: 8,
      torreNombre: 'Antena',
      antenaSectorial: 'Antena - Sectorial',
      servicio: 'Servicio 300',
      mensualidad: 300,
      mesesAtraso: 3,
      mesesPendientes: ['sep', 'oct', 'nov'],
      adeudo: 900,
    }, {
      contratoId: 19,
      clienteId: 5,
      clienteNombre: 'Cliente anterior',
      comunidad: 'La comunidad',
      direccion: 'Calle 2',
      telefono: '6620000001',
      numeroContrato: 'C-19',
      numeroAntena: '19.4',
      sectorialId: 3,
      torreNombre: 'Torre anterior',
      antenaSectorial: 'Torre anterior - Sectorial',
      servicio: 'Servicio 300',
      mensualidad: 300,
      mesesAtraso: 3,
      mesesPendientes: ['sep', 'oct', 'nov'],
      adeudo: 900,
    }]);
    component.ordenSectoriales.set([3, 8]);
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
    expect(worksheet!.getRow(5).getCell(1).value).toBe('Cliente anterior');
    expect(worksheet!.getRow(6).getCell(1).value).toBeNull();
    expect(worksheet!.getRow(5).getCell(5).value).toBe('$900.00\nsep, oct, nov');
    expect(worksheet!.getRow(7).getCell(1).value).toBe('Cliente de prueba');
    expect(worksheet!.getRow(7).getCell(5).value).toBe('$900.00\nsep, oct, nov');
  });

  it('keeps newly encountered sectorials after the saved order', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.data.set([
      { contratoId: 1, clienteId: 1, clienteNombre: 'A', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 9, torreNombre: '', antenaSectorial: 'Sectorial nueva', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
      { contratoId: 2, clienteId: 2, clienteNombre: 'B', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 3, torreNombre: '', antenaSectorial: 'Sectorial guardada', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
    ]);
    component.ordenSectoriales.set([3]);
    component.ordenSectorialesBorrador.set([3]);

    expect(component.filasFiltradas().map(row => row.sectorialId)).toEqual([3, 9]);
    expect(component.sectorialesEnEdicion().map(sectorial => sectorial.id)).toEqual([3, 9]);
  });

  it('discards draft moves when the order editor is cancelled', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.ordenSectoriales.set([3, 9]);
    component.abrirEditorOrden();

    component.moverSectorialArrastrando({ previousIndex: 0, currentIndex: 1 });
    expect(component.ordenSectorialesBorrador()).toEqual([9, 3]);
    expect(component.ordenSectoriales()).toEqual([3, 9]);

    component.cerrarEditorOrden();
    expect(component.editorOrdenAbierto()).toBeFalse();
    expect(component.ordenSectorialesBorrador()).toEqual([3, 9]);
  });

  it('moves a sectorial with the accessible keyboard shortcut', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.ordenSectorialesBorrador.set([3, 9]);
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, cancelable: true });

    component.manejarTecladoOrden(event, 3);

    expect(component.ordenSectorialesBorrador()).toEqual([9, 3]);
    expect(event.defaultPrevented).toBeTrue();
  });

  it('shows ten rows per page and resets pagination when filters change', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.data.set(Array.from({ length: 12 }, (_, index) => ({
      contratoId: index + 1,
      clienteId: index + 1,
      clienteNombre: `Cliente ${String(index + 1).padStart(2, '0')}`,
      comunidad: 'Comunidad',
      direccion: '',
      telefono: '',
      numeroContrato: `C-${index + 1}`,
      numeroAntena: '',
      sectorialId: 1,
      torreNombre: 'Torre - Sectorial',
      antenaSectorial: 'Torre - Sectorial',
      servicio: '',
      mensualidad: 0,
      mesesAtraso: 1,
      mesesPendientes: ['oct'],
      adeudo: 0,
    })));

    expect(component.filasPagina().length).toBe(10);
    component.currentPage.set(2);
    expect(component.filasPagina().map(row => row.contratoId)).toEqual([11, 12]);

    component.actualizarBusqueda('Cliente 12');
    expect(component.currentPage()).toBe(1);
    expect(component.filasPagina().map(row => row.contratoId)).toEqual([12]);
  });
});