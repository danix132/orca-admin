import { Component, Input, Output, EventEmitter, OnInit, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-pagination',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (totalPages > 1) {
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 w-100">
        <small class="text-muted">
          Mostrando {{ startItem }}-{{ endItem }} de {{ totalItems }} registros
        </small>
        <nav aria-label="Paginación de clientes">
          <ul class="pagination pagination-sm mb-0 compact-pagination">
            <li class="page-item" [class.disabled]="currentPage === 1">
              <button class="page-link" (click)="goTo(currentPage - 1)" aria-label="Página anterior">
                <i class="bi bi-chevron-left"></i>
              </button>
            </li>

            @for (item of visiblePages; track item.track) {
              @if (item.type === 'page') {
                <li class="page-item" [class.active]="item.value === currentPage">
                  <button class="page-link" (click)="goTo(item.value)">{{ item.value }}</button>
                </li>
              } @else {
                <li class="page-item disabled">
                  <span class="page-link">...</span>
                </li>
              }
            }

            <li class="page-item" [class.disabled]="currentPage === totalPages">
              <button class="page-link" (click)="goTo(currentPage + 1)" aria-label="Página siguiente">
                <i class="bi bi-chevron-right"></i>
              </button>
            </li>
          </ul>
        </nav>
      </div>
    }
  `
})
export class PaginationComponent implements OnInit, OnChanges {
  @Input() totalItems = 0;
  @Input() pageSize = 10;
  @Input() currentPage = 1;
  @Output() pageChange = new EventEmitter<number>();

  totalPages = 0;
  visiblePages: Array<{ type: 'page' | 'ellipsis'; value: number; track: string }> = [];
  startItem = 0;
  endItem = 0;

  ngOnInit(): void { this.build(); }
  ngOnChanges(): void { this.build(); }

  goTo(p: number): void {
    if (p < 1 || p > this.totalPages) return;
    this.pageChange.emit(p);
  }

  private build(): void {
    this.totalPages = Math.ceil(this.totalItems / this.pageSize);
    this.startItem = this.totalItems === 0 ? 0 : ((this.currentPage - 1) * this.pageSize) + 1;
    this.endItem = Math.min(this.currentPage * this.pageSize, this.totalItems);
    this.visiblePages = this.buildVisiblePages();
  }

  private buildVisiblePages(): Array<{ type: 'page' | 'ellipsis'; value: number; track: string }> {
    if (this.totalPages <= 7) {
      return Array.from({ length: this.totalPages }, (_, i) => {
        const value = i + 1;
        return { type: 'page' as const, value, track: `p-${value}` };
      });
    }

    const pages = new Set<number>([1, this.totalPages]);
    for (let page = this.currentPage - 1; page <= this.currentPage + 1; page++) {
      if (page > 1 && page < this.totalPages) {
        pages.add(page);
      }
    }

    const ordered = Array.from(pages).sort((a, b) => a - b);
    const result: Array<{ type: 'page' | 'ellipsis'; value: number; track: string }> = [];

    for (let index = 0; index < ordered.length; index++) {
      const current = ordered[index];
      const previous = ordered[index - 1];

      if (previous && current - previous > 1) {
        result.push({ type: 'ellipsis', value: -1, track: `e-${previous}-${current}` });
      }

      result.push({ type: 'page', value: current, track: `p-${current}` });
    }

    return result;
  }
}
