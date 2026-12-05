import { Component, OnInit, AfterViewInit, OnChanges, OnDestroy, SimpleChanges, Input, Output, EventEmitter, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as L from 'leaflet';
import { MapService } from '../../services/map.service';

@Component({
  selector: 'app-map-picker',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="map-picker-container">
      <div *ngIf="readonly" class="alert alert-info py-2 px-3 mb-2 d-flex align-items-center" style="font-size: 0.875rem;">
        <i class="bi bi-info-circle me-2"></i>
        <span>Vista de solo lectura - El marcador no se puede mover</span>
      </div>
      <div class="map-layer-switch" role="group" aria-label="Capas del mapa">
        <button type="button" class="map-layer-switch__button" [class.map-layer-switch__button--active]="selectedLayer === 'street'"
                [attr.aria-pressed]="selectedLayer === 'street'" (click)="setBaseLayer('street')">
          <i class="bi bi-map" aria-hidden="true"></i><span>Mapa</span>
        </button>
        <button type="button" class="map-layer-switch__button" [class.map-layer-switch__button--active]="selectedLayer === 'satellite'"
                [attr.aria-pressed]="selectedLayer === 'satellite'" (click)="setBaseLayer('satellite')">
          <i class="bi bi-globe-americas" aria-hidden="true"></i><span>Satélite</span>
        </button>
      </div>
      <div #mapContainer class="map-container"></div>
      <div *ngIf="selectedLat !== null && selectedLng !== null" class="coordinates-display mt-2">
        <small class="text-muted">
          <i class="bi bi-geo-alt-fill"></i>
          Lat: {{ selectedLat.toFixed(6) }}, Lng: {{ selectedLng.toFixed(6) }}
        </small>
      </div>
    </div>
  `,
  styles: [
    `
    .map-picker-container { width: 100%; overflow: hidden; }
    .map-layer-switch { display: inline-flex; width: fit-content; margin-bottom: .5rem; padding: 3px; gap: 3px; border: 1px solid #cfdcdd; border-radius: 6px; background: #f2f6f5; }
    .map-layer-switch__button { display: inline-flex; min-height: 34px; align-items: center; justify-content: center; gap: 7px; padding: 5px 11px; border: 0; border-radius: 4px; background: transparent; color: #42585b; font: inherit; font-size: .82rem; cursor: pointer; }
    .map-layer-switch__button:hover { background: #e3eceb; }
    .map-layer-switch__button--active, .map-layer-switch__button--active:hover { background: #176f73; color: #fff; }
    .map-layer-switch__button:focus-visible { outline: 2px solid #176f73; outline-offset: 2px; }
    .map-container { width: 100%; height: 400px; border: 1px solid #dee2e6; border-radius: .375rem; z-index: 1; background: #f8f9fa; position: relative; }
    @media (max-width: 576px) { .map-container { height: 240px; } }
    .map-container .leaflet-container { width: 100% !important; height: 100% !important; max-width: 100% !important; }
    .coordinates-display { text-align: center; padding: .5rem; }
    `
  ]
})
export class MapPickerComponent implements OnInit, AfterViewInit, OnChanges, OnDestroy {
  @Input() latitude: number | null = null;
  @Input() longitude: number | null = null;
  @Input() readonly = false;
  @Output() locationChange = new EventEmitter<{ lat: number; lng: number }>();

  @ViewChild('mapContainer', { static: true }) mapContainer!: ElementRef<HTMLDivElement>;

  private map?: L.Map;
  private marker?: L.Marker;
  private defaultLat = 26.077535;
  private defaultLng = -108.759456;
  selectedLat: number | null = null;
  selectedLng: number | null = null;
  selectedLayer: 'street' | 'satellite' = 'street';

  constructor(private mapService: MapService) {}

  ngOnInit(): void {
    // Configure Leaflet icons
    delete (L.Icon.Default.prototype as any)._getIconUrl;
    L.Icon.Default.mergeOptions({
      iconRetinaUrl: 'assets/leaflet/marker-icon-2x.png',
      iconUrl: 'assets/leaflet/marker-icon.png',
      shadowUrl: 'assets/leaflet/marker-shadow.png',
    });
  }

  ngAfterViewInit(): void {
    const lat = this.latitude ?? this.defaultLat;
    const lng = this.longitude ?? this.defaultLng;
    // Create map via service
    // Create map via service but wait until container has dimensions (modal/animaciones)
    const container = this.mapContainer.nativeElement;
    const tryInit = (attempts: number[], delays: number[]) => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        try {
          // Prefer passing element reference to avoid id lookup timing issues
          this.map = this.mapService.create(container, lat, lng, 13);
          this.mapService.attachObservers(container);
          // Add initial marker if coordinates provided
          if (this.latitude !== null && this.longitude !== null) {
            this.addOrUpdateMarker(lat, lng);
          }
          if (!this.readonly) {
            this.map.on('click', (e: L.LeafletMouseEvent) => {
              this.addOrUpdateMarker(e.latlng.lat, e.latlng.lng);
              this.emitLocation(e.latlng.lat, e.latlng.lng);
            });
          }
          this.mapService.invalidateWithRetries(3, [50, 200, 600]);
        } catch (err) {
          console.error('Error inicializando mapa:', err);
        }
        return;
      }
      if (attempts.length === 0) {
        // Final fallback: try once with element id
        try {
          const id = this.ensureId(container);
          this.map = this.mapService.create(id, lat, lng, 13);
          this.mapService.attachObservers(container);
          this.mapService.invalidateWithRetries(3, [50, 200, 600]);
        } catch (err) {
          console.error('Error inicializando mapa (fallback):', err);
        }
        return;
      }
      const delay = delays.shift() ?? 100;
      setTimeout(() => tryInit(attempts.slice(1), delays), delay);
    };
    tryInit([1,2,3,4,5], [50,100,200,400,800]);
    // initialization handled in tryInit
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.map || (!changes['latitude'] && !changes['longitude'])) return;

    if (this.latitude === null || this.longitude === null) {
      this.marker?.remove();
      this.marker = undefined;
      this.selectedLat = null;
      this.selectedLng = null;
      return;
    }
    // Ignora el eco de un clic o arrastre que ya movió el marcador
    if (this.latitude === this.selectedLat && this.longitude === this.selectedLng) return;

    this.addOrUpdateMarker(this.latitude, this.longitude);
    this.map.setView([this.latitude, this.longitude], Math.max(this.map.getZoom(), 16));
  }

  setBaseLayer(layer: 'street' | 'satellite'): void {
    this.selectedLayer = layer;
    this.mapService.setBaseLayer(layer);
  }

  ngOnDestroy(): void {
    this.mapService.destroy();
  }

  private ensureId(el: HTMLElement): string {
    if (!el.id) el.id = `map-${Math.random().toString(36).substr(2, 9)}`;
    return el.id;
  }

  private addOrUpdateMarker(lat: number, lng: number): void {
    if (!this.map) return;
    this.selectedLat = lat;
    this.selectedLng = lng;
    if (this.marker) {
      this.marker.setLatLng([lat, lng]);
    } else {
      this.marker = L.marker([lat, lng], { draggable: !this.readonly }).addTo(this.map);
      if (!this.readonly) {
        this.marker.on('dragend', () => {
          const pos = this.marker!.getLatLng();
          this.selectedLat = pos.lat;
          this.selectedLng = pos.lng;
          this.emitLocation(pos.lat, pos.lng);
        });
      }
    }
    // Pan the map to the marker without changing the current zoom level
    this.map.panTo([lat, lng]);
  }

  private emitLocation(lat: number, lng: number): void {
    this.locationChange.emit({ lat, lng });
  }
}
