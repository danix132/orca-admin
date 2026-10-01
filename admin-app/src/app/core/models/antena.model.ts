export interface Antena {
  id: number;
  nombre: string;
  numeroAntena?: string;
  ubicacion?: string;
  coordenadas?: string;
  descripcion?: string;
  activo: boolean;
  sectoriales?: Sectorial[];
}

export interface Sectorial {
  id: number;
  antenaId: number;
  antenaNombre?: string;
  nombre: string;
  frecuencia?: string;
  descripcion?: string;
  activo: boolean;
}
