import { Component } from '@angular/core';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [],
  template: `
    <div class="settings">
      <h2>Configuración</h2>
      <p>Página de configuración del sistema.</p>
    </div>
  `,
  styles: [`
    .settings h2 {
      margin: 0 0 16px;
      font-weight: 700;
    }
  `],
})
export class SettingsComponent {}
