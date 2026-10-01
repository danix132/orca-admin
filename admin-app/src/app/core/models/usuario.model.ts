export interface PermisoModulo {
  modulo: string;
  ver: boolean;
  crear: boolean;
  editar: boolean;
  eliminar: boolean;
}

export interface UsuarioAcceso {
  id: number;
  email: string;
  nombre: string;
  apellidos: string;
  rol: string;
  esGrupo: boolean;
  activo: boolean;
  fechaRegistro: string;
  ultimaSesion?: string;
  telefono?: string;
  foto?: string;
  notas?: string;
  modulos: string[];
  permisos: PermisoModulo[];
}

export interface CrearUsuarioRequest {
  email: string;
  password: string;
  nombre: string;
  apellidos: string;
  rol: string;
  activo: boolean;
  modulos: string[];
  permisos: PermisoModulo[];
  telefono?: string;
  foto?: string;
  notas?: string;
}
