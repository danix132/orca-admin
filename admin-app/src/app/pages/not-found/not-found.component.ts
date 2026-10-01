import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="not-found">
      <h1>404</h1>
      <p>Página no encontrada</p>
      <a routerLink="/dashboard" class="btn btn--primary">Ir al Dashboard</a>
    </div>
  `,
  styles: [`
    .not-found {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 60vh;
      text-align: center;
    }
    h1 { font-size: 4rem; margin: 0; color: var(--text-secondary); }
    p { font-size: 1.2rem; color: var(--text-secondary); margin-bottom: 24px; }
  `],
})
export class NotFoundComponent {}
