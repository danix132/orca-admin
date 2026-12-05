import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as L from 'leaflet';
import { DashboardMapaCliente } from '../../core/models/dashboard.model';

interface TorreLeyenda {
  key: string;
  nombre: string;
  color: string;
}

@Component({
  selector: 'app-dashboard-map',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="map-panel" aria-labelledby="dashboard-map-title">
      <div class="map-panel__header">
        <div class="map-panel__icon"><i class="bi bi-geo-alt-fill"></i></div>
        <div class="map-panel__heading">
          <h2 id="dashboard-map-title">Mapa de clientes</h2>
          <p>El color del punto identifica la torre del contrato activo.</p>
        </div>
        <span class="map-panel__count">{{ clientes.length }} con ubicación</span>
      </div>

      <div class="map-panel__layers" role="group" aria-label="Capas del mapa">
        <button type="button" class="map-panel__layer-button" [class.map-panel__layer-button--active]="selectedLayer === 'street'"
                [attr.aria-pressed]="selectedLayer === 'street'" (click)="setBaseLayer('street')">
          <i class="bi bi-map" aria-hidden="true"></i><span>Mapa</span>
        </button>
        <button type="button" class="map-panel__layer-button" [class.map-panel__layer-button--active]="selectedLayer === 'satellite'"
                [attr.aria-pressed]="selectedLayer === 'satellite'" (click)="setBaseLayer('satellite')">
          <i class="bi bi-globe-americas" aria-hidden="true"></i><span>Satélite</span>
        </button>
      </div>

      <div class="map-panel__legend" aria-label="Leyenda de torres">
        @for (torre of torres; track torre.key) {
          <span class="map-panel__legend-item">
            <span class="map-panel__swatch" [style.backgroundColor]="torre.color" aria-hidden="true"></span>
            {{ torre.nombre }}
          </span>
        }
      </div>

      <div #mapContainer class="map-panel__map" role="application" aria-label="Mapa de clientes por torre">
        @if (loading) {
          <div class="map-panel__overlay">
            <span class="spinner-border spinner-border-sm text-primary" role="status"></span>
            <span>Cargando ubicaciones…</span>
          </div>
        } @else if (error) {
          <div class="map-panel__overlay map-panel__overlay--error">No se pudieron cargar las ubicaciones.</div>
        } @else if (clientes.length === 0) {
          <div class="map-panel__overlay">No hay clientes con coordenadas registradas.</div>
        }
      </div>
    </section>
  `,
  styles: [`
    :host { display: block; }
    .map-panel { margin: 0 0 48px; animation: mapFadeIn .4s ease both; }
    .map-panel__header { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
    .map-panel__icon { display: grid; place-items: center; width: 48px; height: 48px; flex: 0 0 auto; border-radius: 8px; background: #e8f2f2; color: #167c80; font-size: 1.25rem; }
    .map-panel__heading { min-width: 0; flex: 1; }
    .map-panel__heading h2 { margin: 0 0 4px; color: #16343a; font-size: 1.15rem; font-weight: 750; }
    .map-panel__heading p { margin: 0; color: #63777b; font-size: .85rem; }
    .map-panel__count { color: #24575a; font-size: .82rem; font-weight: 650; white-space: nowrap; }
    .map-panel__layers { display: inline-flex; width: fit-content; margin: 0 0 12px; padding: 3px; gap: 3px; border: 1px solid #cfdcdd; border-radius: 6px; background: #f2f6f5; }
    .map-panel__layer-button { display: inline-flex; min-height: 34px; align-items: center; justify-content: center; gap: 7px; padding: 5px 11px; border: 0; border-radius: 4px; background: transparent; color: #42585b; font: inherit; font-size: .82rem; cursor: pointer; }
    .map-panel__layer-button:hover { background: #e3eceb; }
    .map-panel__layer-button--active, .map-panel__layer-button--active:hover { background: #176f73; color: #fff; }
    .map-panel__layer-button:focus-visible { outline: 2px solid #176f73; outline-offset: 2px; }
    .map-panel__legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; margin-bottom: 12px; }
    .map-panel__legend-item { display: inline-flex; align-items: center; gap: 7px; color: #34494d; font-size: .8rem; }
    .map-panel__swatch { width: 12px; height: 12px; flex: 0 0 auto; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px rgba(20, 40, 44, .3); }
    .map-panel__map { position: relative; width: 100%; height: min(58vh, 540px); min-height: 340px; overflow: hidden; border: 1px solid #d4dfe0; border-radius: 6px; background: #edf2f1; z-index: 0; }
    .map-panel__overlay { position: absolute; z-index: 500; inset: 0; display: flex; align-items: center; justify-content: center; gap: 10px; padding: 20px; background: rgba(246, 249, 248, .82); color: #43575a; text-align: center; font-size: .9rem; }
    .map-panel__overlay--error { color: #9b2c2c; }
    @keyframes mapFadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    @media (max-width: 576px) {
      .map-panel__header { align-items: flex-start; gap: 12px; }
      .map-panel__icon { width: 40px; height: 40px; }
      .map-panel__heading h2 { font-size: 1rem; }
      .map-panel__count { align-self: center; font-size: .72rem; }
      .map-panel__map { height: 360px; min-height: 300px; }
    }
  `],
})
export class DashboardMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() clientes: DashboardMapaCliente[] = [];
  @Input() loading = true;
  @Input() error = false;
  @ViewChild('mapContainer', { static: true }) mapContainer!: ElementRef<HTMLDivElement>;

  private map?: L.Map;
  private streetLayer?: L.TileLayer;
  private satelliteLayer?: L.TileLayer;
  private markers?: L.LayerGroup;
  private renderer?: L.Renderer;
  private resizeObserver?: ResizeObserver;
  selectedLayer: 'street' | 'satellite' = 'street';

  get torres(): TorreLeyenda[] {
    const towers = new Map<string, TorreLeyenda>();
    for (const cliente of this.clientes) {
      const torreId = Number(cliente.torreId) || 0;
      const key = torreId > 0 ? `torre:${torreId}` : 'sin-torre';
      if (!towers.has(key)) {
        towers.set(key, {
          key,
          nombre: torreId > 0 ? cliente.torreNombre || `Torre ${torreId}` : 'Sin torre',
          color: this.colorTorre(torreId),
        });
      }
    }
    return [...towers.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  ngAfterViewInit(): void {
    this.map = L.map(this.mapContainer.nativeElement, {
      center: [26.077535, -108.759456],
      zoom: 11,
      scrollWheelZoom: false,
    });
    this.streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(this.map);
    this.satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles © Esri',
    });
    this.markers = L.layerGroup().addTo(this.map);
    this.renderer = L.canvas({ padding: 0.5 });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.map?.invalidateSize());
      this.resizeObserver.observe(this.mapContainer.nativeElement);
    }
    this.renderMarkers();
    window.setTimeout(() => this.map?.invalidateSize(), 0);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['clientes']) this.renderMarkers();
  }

  setBaseLayer(layer: 'street' | 'satellite'): void {
    this.selectedLayer = layer;
    if (!this.map || !this.streetLayer || !this.satelliteLayer) return;

    const currentLayer = layer === 'satellite' ? this.streetLayer : this.satelliteLayer;
    const nextLayer = layer === 'satellite' ? this.satelliteLayer : this.streetLayer;
    if (this.map.hasLayer(currentLayer)) this.map.removeLayer(currentLayer);
    if (!this.map.hasLayer(nextLayer)) this.map.addLayer(nextLayer);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.map?.remove();
  }

  private renderMarkers(): void {
    if (!this.map || !this.markers || !this.renderer) return;
    this.markers.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    for (const cliente of this.clientes) {
      const latitud = Number(cliente.latitud);
      const longitud = Number(cliente.longitud);
      if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) continue;
      const torreId = Number(cliente.torreId) || 0;
      const torreNombre = torreId > 0 ? cliente.torreNombre || `Torre ${torreId}` : 'Sin torre';
      const color = this.colorTorre(torreId);
      const marker = L.circleMarker([latitud, longitud], {
        renderer: this.renderer,
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      });
      marker.bindPopup(this.popupContent(cliente.clienteNombre, torreNombre));
      marker.addTo(this.markers);
      bounds.push([latitud, longitud]);
    }

    if (bounds.length === 1) this.map.setView(bounds[0], 14);
    else if (bounds.length > 1) this.map.fitBounds(L.latLngBounds(bounds).pad(0.08), { maxZoom: 14 });
  }

  private colorTorre(torreId: number): string {
    if (torreId <= 0) return '#68777d';
    const hue = (torreId * 137.508) % 360;
    return `hsl(${hue.toFixed(1)} 72% 38%)`;
  }

  private popupContent(clienteNombre: string, torreNombre: string): HTMLElement {
    const popup = document.createElement('div');
    const cliente = document.createElement('strong');
    cliente.textContent = clienteNombre;
    const torre = document.createElement('div');
    torre.textContent = torreNombre;
    popup.append(cliente, torre);
    return popup;
  }
}