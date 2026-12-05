import { MapService } from '../../services/map.service';
import { MapPickerComponent } from './map-picker.component';

describe('MapPickerComponent layers', () => {
  it('uses the selected basemap without changing its marker inputs', () => {
    const setBaseLayer = jasmine.createSpy('setBaseLayer');
    const component = new MapPickerComponent({ setBaseLayer } as unknown as MapService);
    component.latitude = 26.1;
    component.longitude = -108.7;

    component.setBaseLayer('satellite');

    expect(component.selectedLayer).toBe('satellite');
    expect(setBaseLayer).toHaveBeenCalledOnceWith('satellite');
    expect(component.latitude).toBe(26.1);
    expect(component.longitude).toBe(-108.7);
  });
});