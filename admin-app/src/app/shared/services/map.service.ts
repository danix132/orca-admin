import { Injectable } from '@angular/core';
import * as L from 'leaflet';

@Injectable({ providedIn: 'root' })
export class MapService {
  private map?: L.Map;
  private streetLayer?: L.TileLayer;
  private satelliteLayer?: L.TileLayer;
  private activeBaseLayer: 'street' | 'satellite' = 'street';
  private resizeObserver?: ResizeObserver | null = null;
  private mutationObserver?: MutationObserver | null = null;
  private scrollParents: HTMLElement[] = [];
  private transitionParents: HTMLElement[] = [];

  create(mapTarget: string | HTMLElement, lat = 0, lng = 0, zoom = 13): L.Map {
    if (this.map) this.destroy();

    const options: L.MapOptions = {
      center: [lat, lng],
      zoom,
      zoomControl: true,
    };

    // L.map accepts either an id string or an HTMLElement
    this.map = typeof mapTarget === 'string' ? L.map(mapTarget, options) : L.map(mapTarget as HTMLElement, options);

    this.streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors'
    }).addTo(this.map);
    this.satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles © Esri'
    });
    this.activeBaseLayer = 'street';

    return this.map;
  }

  setBaseLayer(layer: 'street' | 'satellite'): void {
    if (!this.map || !this.streetLayer || !this.satelliteLayer || this.activeBaseLayer === layer) return;
    this.map.removeLayer(this.activeBaseLayer === 'street' ? this.streetLayer : this.satelliteLayer);
    this.map.addLayer(layer === 'street' ? this.streetLayer : this.satelliteLayer);
    this.activeBaseLayer = layer;
  }

  destroy(): void {
    try {
      if (this.map) {
        this.map.remove();
      }
    } catch {}
    this.map = undefined;
    this.streetLayer = undefined;
    this.satelliteLayer = undefined;
    this.activeBaseLayer = 'street';
    if (this.resizeObserver && this.resizeObserver.disconnect) this.resizeObserver.disconnect();
    if (this.mutationObserver) this.mutationObserver.disconnect();
    this.scrollParents.forEach(p => p.removeEventListener('scroll', this.onScroll));
    this.scrollParents = [];
  }

  invalidateWithRetries(retries = 3, delays: number[] = [50, 200, 600]): void {
    if (!this.map) return;
    try { this.map.invalidateSize(); } catch {}
    for (let i = 0; i < retries && i < delays.length; i++) {
      const d = delays[i];
      setTimeout(() => { try { this.map?.invalidateSize(); } catch {} }, d);
    }
  }

  attachObservers(container: HTMLElement | null): void {
    if (!container || !this.map) return;

    try {
      // ResizeObserver
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.invalidateWithRetries(3));
        this.resizeObserver.observe(container);
      }

      // MutationObserver to detect style/class changes (e.g., modal open/close animations)
      this.mutationObserver = new MutationObserver(() => this.invalidateWithRetries(3));
      this.mutationObserver.observe(container, { attributes: true, subtree: true, childList: false });

      // Attach scroll listeners to nearest scrollable parents up to document body
      let parent: HTMLElement | null = container;
      while (parent && parent !== document.body) {
        const overflowY = window.getComputedStyle(parent).overflowY;
        if (overflowY === 'auto' || overflowY === 'scroll') {
          parent.addEventListener('scroll', this.onScroll, { passive: true });
          this.scrollParents.push(parent);
        }
        parent = parent.parentElement;
      }

      // Attach transition/animation end listeners to nearest modal-like parents
      parent = container;
      while (parent) {
        if (parent.classList && parent.classList.contains('app-modal')) {
          parent.addEventListener('transitionend', this.onTransitionEnd);
          parent.addEventListener('animationend', this.onTransitionEnd);
          this.transitionParents.push(parent);
          break;
        }
        parent = parent.parentElement;
      }
    } catch {}
  }

  private onScroll = () => { try { this.map?.invalidateSize(); } catch {} };
  private onTransitionEnd = () => { try { this.invalidateWithRetries(3, [20, 120, 400]); } catch {} };

  addMarker(lat: number, lng: number, draggable = true): L.Marker | undefined {
    if (!this.map) return undefined;
    const existing = this.map.eachLayer((layer: any) => {});
    const marker = L.marker([lat, lng], { draggable }).addTo(this.map);
    return marker;
  }

  getMap(): L.Map | undefined { return this.map; }
}
