export interface Servicio {
  id: number;
  nombre: string;
  precio: number;
  velocidadBajada?: string;
  velocidadSubida?: string;
  descripcion?: string;
  activo: boolean;
}
