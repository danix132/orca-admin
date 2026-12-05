import { ReportesService } from '../../../core/services/reportes.service';
import { CorteClientesComponent } from './corte-clientes.component';
import { of } from 'rxjs';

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
      referencia: 'Casa azul junto a la tienda',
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
      referencia: 'Frente al parque',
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
      'Teléfono',
      'Torre / sectorial',
      'Referencia',
      'Mensualidad que debe',
    ]);
    expect(worksheet!.getRow(5).getCell(1).value).toBe('Cliente anterior');
    expect(worksheet!.getRow(6).getCell(1).value).toBeNull();
    expect(worksheet!.getRow(5).getCell(4).value).toBe('Frente al parque');
    expect(worksheet!.getRow(5).getCell(5).value).toBe('$900.00\nsep, oct, nov');
    expect(worksheet!.getRow(7).getCell(1).value).toBe('Cliente de prueba');
    expect(worksheet!.getRow(7).getCell(4).value).toBe('Casa azul junto a la tienda');
    expect(worksheet!.getRow(7).getCell(5).value).toBe('$900.00\nsep, oct, nov');
  });

  it('exports clients from the first overdue month and colors rows by overdue months', async () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.data.set([1, 2, 3, 4].map(monthsAtraso => ({
      contratoId: monthsAtraso,
      clienteId: monthsAtraso,
      clienteNombre: `Cliente ${monthsAtraso}`,
      comunidad: 'Comunidad',
      direccion: '',
      telefono: '',
      numeroContrato: `C-${monthsAtraso}`,
      numeroAntena: '',
      sectorialId: 1,
      torreNombre: 'Torre',
      antenaSectorial: 'Torre - Sectorial',
      servicio: 'Servicio',
      mensualidad: 100,
      mesesAtraso: monthsAtraso,
      mesesPendientes: Array.from({ length: monthsAtraso }, (_, index) => `mes ${index + 1}`),
      adeudo: monthsAtraso * 100,
    })));
    const createObjectURL = spyOn(URL, 'createObjectURL').and.returnValue('blob:test');
    spyOn(HTMLAnchorElement.prototype, 'click');
    await component.exportar();

    const blob = createObjectURL.calls.mostRecent().args[0] as Blob;
    const exceljsModule = await import('exceljs') as typeof import('exceljs') & { default?: typeof import('exceljs') };
    const ExcelJS = exceljsModule.default ?? exceljsModule;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const worksheet = workbook.getWorksheet('Corte de clientes');

    expect(String(worksheet!.getCell('A3').value)).toContain('Contratos con atraso: 4');
    expect(worksheet!.getRow(5).getCell(1).value).toBe('Cliente 1');
    const oneMonthFill = worksheet!.getRow(5).getCell(1).fill;
    expect(oneMonthFill.type).toBe('pattern');
    if (oneMonthFill.type === 'pattern') expect(oneMonthFill.fgColor?.argb).toBe('FFFFEB9C');
    expect(worksheet!.getRow(6).getCell(1).value).toBe('Cliente 2');
    const orangeFill = worksheet!.getRow(6).getCell(1).fill;
    expect(orangeFill.type).toBe('pattern');
    if (orangeFill.type === 'pattern') expect(orangeFill.fgColor?.argb).toBe('FFFFC000');
    expect(worksheet!.getRow(7).getCell(1).value).toBe('Cliente 3');
    const threeMonthFill = worksheet!.getRow(7).getCell(1).fill;
    expect(threeMonthFill.type).toBe('pattern');
    if (threeMonthFill.type === 'pattern') expect(threeMonthFill.fgColor?.argb).toBe('FFFF0000');
    expect(worksheet!.getRow(8).getCell(1).value).toBe('Cliente 4');
    const redFill = worksheet!.getRow(8).getCell(1).fill;
    expect(redFill.type).toBe('pattern');
    if (redFill.type === 'pattern') expect(redFill.fgColor?.argb).toBe('FFFF0000');
    expect(worksheet!.getRow(7).getCell(1).font.color?.argb).toBe('FFFFFFFF');
    expect(worksheet!.getRow(8).getCell(1).font.color?.argb).toBe('FFFFFFFF');
    expect(worksheet!.rowCount).toBe(8);
  });

  it('keeps newly encountered sectorials after the saved order', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.data.set([
      { contratoId: 1, clienteId: 1, clienteNombre: 'A', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 9, torreNombre: 'Torre nueva', sectorialNombre: 'Sectorial nueva', antenaSectorial: 'Torre nueva - Sectorial nueva', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
      { contratoId: 2, clienteId: 2, clienteNombre: 'B', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 3, torreNombre: 'Torre guardada', sectorialNombre: 'Sectorial guardada', antenaSectorial: 'Torre guardada - Sectorial guardada', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
    ]);
    component.ordenSectoriales.set([3]);
    component.abrirEditorOrden();

    expect(component.filasFiltradas().map(row => row.sectorialId)).toEqual([3, 9]);
    expect(component.torresEnEdicion().map(torre => torre.nombre)).toEqual(['Torre guardada', 'Torre nueva']);
    expect(component.sectorialesEnEdicion().map(sectorial => sectorial.id)).toEqual([3]);
    const torreNueva = component.torresEnEdicion().find(torre => torre.nombre === 'Torre nueva');
    expect(torreNueva).toBeDefined();
    component.seleccionarTorre(torreNueva!.id);
    expect(component.sectorialesEnEdicion().map(sectorial => sectorial.id)).toEqual([9]);
  });

  it('discards draft moves when the order editor is cancelled', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.ordenSectoriales.set([3, 9]);
    component.data.set([
      { contratoId: 1, clienteId: 1, clienteNombre: 'A', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 3, torreNombre: 'Torre', sectorialNombre: 'Sectorial 3', antenaSectorial: 'Torre - Sectorial 3', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
      { contratoId: 2, clienteId: 2, clienteNombre: 'B', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 9, torreNombre: 'Torre', sectorialNombre: 'Sectorial 9', antenaSectorial: 'Torre - Sectorial 9', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
    ]);
    component.abrirEditorOrden();

    component.moverSectorialArrastrando({ previousIndex: 0, currentIndex: 1 });
    expect(component.ordenSectorialesBorrador()).toEqual([9, 3]);
    expect(component.ordenSectoriales()).toEqual([3, 9]);

    component.cerrarEditorOrden();
    expect(component.editorOrdenAbierto()).toBeFalse();
    expect(component.ordenSectorialesBorrador()).toEqual([3, 9]);
  });

  it('keeps the table grouped when reordering sectorials and towers', () => {
    const reportesService = {
      guardarOrdenCorteClientes: (ordenSectoriales: number[]) => of({ success: true, ordenSectoriales }),
    } as unknown as ReportesService;
    const component = new CorteClientesComponent(reportesService);
    component.data.set([
      { contratoId: 1, clienteId: 1, clienteNombre: 'A', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 3, torreNombre: 'Torre A', sectorialNombre: 'Sectorial 1', antenaSectorial: 'Torre A - Sectorial 1', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
      { contratoId: 2, clienteId: 2, clienteNombre: 'B', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 4, torreNombre: 'Torre B', sectorialNombre: 'Sectorial 2', antenaSectorial: 'Torre B - Sectorial 2', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
      { contratoId: 3, clienteId: 3, clienteNombre: 'C', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 9, torreNombre: 'Torre A', sectorialNombre: 'Sectorial 3', antenaSectorial: 'Torre A - Sectorial 3', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
    ]);
    component.ordenSectoriales.set([3, 4, 9]);
    component.abrirEditorOrden();

    expect(component.sectorialesEnEdicion().map(sectorial => sectorial.id)).toEqual([3, 9]);
    component.moverSectorialArrastrando({ previousIndex: 0, currentIndex: 1 });

    expect(component.ordenSectorialesBorrador()).toEqual([9, 3, 4]);
    component.guardarOrden();
    expect(component.ordenSectoriales()).toEqual([9, 3, 4]);
    expect(component.filasFiltradas().map(row => row.sectorialId)).toEqual([9, 3, 4]);

    component.abrirEditorOrden();
    const torreB = component.torresEnEdicion()[1];
    component.cambiarPosicionTorre(torreB.id, { target: { value: '1' } } as unknown as Event);

    expect(component.ordenSectorialesBorrador()).toEqual([4, 9, 3]);
    component.guardarOrden();
    expect(component.ordenSectoriales()).toEqual([4, 9, 3]);
    expect(component.filasFiltradas().map(row => row.sectorialId)).toEqual([4, 9, 3]);
  });

  it('groups previously interleaved saved sectorials by tower when loading', () => {
    const filas = [
      { contratoId: 1, clienteId: 1, clienteNombre: 'A', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 3, torreNombre: 'Torre A', sectorialNombre: 'Sectorial 1', antenaSectorial: 'Torre A - Sectorial 1', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
      { contratoId: 2, clienteId: 2, clienteNombre: 'B', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 4, torreNombre: 'Torre B', sectorialNombre: 'Sectorial 2', antenaSectorial: 'Torre B - Sectorial 2', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
      { contratoId: 3, clienteId: 3, clienteNombre: 'C', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 9, torreNombre: 'Torre A', sectorialNombre: 'Sectorial 3', antenaSectorial: 'Torre A - Sectorial 3', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
    ];
    const reportesService = {
      getClientesCorte: () => of({ data: filas }),
      getOrdenCorteClientes: () => of({ ordenSectoriales: [3, 4, 9] }),
    } as unknown as ReportesService;
    const component = new CorteClientesComponent(reportesService);

    component.cargar();

    expect(component.ordenSectoriales()).toEqual([3, 9, 4]);
    expect(component.filasFiltradas().map(row => row.sectorialId)).toEqual([3, 9, 4]);
  });

  it('moves a sectorial with the accessible keyboard shortcut', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.data.set([
      { contratoId: 1, clienteId: 1, clienteNombre: 'A', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 3, torreNombre: 'Torre', sectorialNombre: 'Sectorial 3', antenaSectorial: 'Torre - Sectorial 3', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
      { contratoId: 2, clienteId: 2, clienteNombre: 'B', comunidad: '', direccion: '', telefono: '', numeroContrato: '', numeroAntena: '', sectorialId: 9, torreNombre: 'Torre', sectorialNombre: 'Sectorial 9', antenaSectorial: 'Torre - Sectorial 9', servicio: '', mensualidad: 0, mesesAtraso: 1, mesesPendientes: ['oct'], adeudo: 0 },
    ]);
    component.ordenSectoriales.set([3, 9]);
    component.abrirEditorOrden();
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

  it('filters one, two and three-or-more overdue months, and combines selections', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.data.set([1, 2, 3, 4].map(mesesAtraso => ({
      contratoId: mesesAtraso,
      clienteId: mesesAtraso,
      clienteNombre: `Cliente ${mesesAtraso}`,
      comunidad: 'Comunidad',
      direccion: '',
      telefono: '',
      numeroContrato: `C-${mesesAtraso}`,
      numeroAntena: '',
      sectorialId: 1,
      torreNombre: 'Torre',
      antenaSectorial: 'Torre - Sectorial',
      servicio: 'Servicio',
      mensualidad: 100,
      mesesAtraso,
      mesesPendientes: Array.from({ length: mesesAtraso }, (_, index) => `mes ${index + 1}`),
      adeudo: mesesAtraso * 100,
    })));

    component.actualizarFiltroMesesAtraso('un-mes', true);
    expect(component.filasFiltradas().map(row => row.mesesAtraso)).toEqual([1]);

    component.actualizarFiltroMesesAtraso('dos-meses', true);
    component.actualizarFiltroMesesAtraso('tres-o-mas', true);
    expect(component.filasFiltradas().map(row => row.mesesAtraso)).toEqual([1, 2, 3, 4]);

    component.limpiarFiltros();
    expect(component.filasFiltradas().map(row => row.mesesAtraso)).toEqual([1, 2, 3, 4]);
  });

  it('finds report clients by full name despite inconsistent spacing', () => {
    const component = new CorteClientesComponent({} as unknown as ReportesService);
    component.data.set([{
      contratoId: 921,
      clienteId: 4,
      clienteNombre: 'Rosario  Torres Zayas',
      comunidad: '',
      direccion: '',
      telefono: '',
      numeroContrato: 'C-921',
      numeroAntena: '',
      sectorialId: 1,
      torreNombre: 'El cerro',
      antenaSectorial: 'El cerro - sec 01',
      servicio: 'Servicio 300',
      mensualidad: 300,
      mesesAtraso: 1,
      mesesPendientes: ['oct'],
      adeudo: 300,
    }]);

    component.actualizarBusqueda('Rosario Torres Zayas');

    expect(component.filasFiltradas().map(row => row.contratoId)).toEqual([921]);
  });
});