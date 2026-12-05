import { AbstractControl, ValidationErrors } from '@angular/forms';

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

export function isValidIpv4(value: unknown): boolean {
  return IPV4.test(String(value ?? '').trim());
}

/** Vacío es válido: la IP es opcional. */
export function ipv4Validator(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  return !value || IPV4.test(value) ? null : { ipv4: true };
}
