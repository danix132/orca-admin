export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthUser {
  id: number;
  nombre: string;
  apellidos: string;
  email: string;
  rol: string;
  permisos: string[];
  token: string;
}
