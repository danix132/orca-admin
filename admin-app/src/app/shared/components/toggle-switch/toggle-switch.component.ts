import { Component, Input, forwardRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

@Component({
  selector: 'app-toggle-switch',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="form-check form-switch">
      <input class="form-check-input" type="checkbox"
             [checked]="value"
             [disabled]="disabled"
             (change)="onChange($event)"
             [id]="switchId" />
      <label class="form-check-label" [for]="switchId">{{ label }}</label>
    </div>
  `,
  providers: [{
    provide: NG_VALUE_ACCESSOR,
    useExisting: forwardRef(() => ToggleSwitchComponent),
    multi: true
  }]
})
export class ToggleSwitchComponent implements ControlValueAccessor {
  @Input() label = '';
  @Input() switchId = 'switch-' + Math.random().toString(36).slice(2);

  value = false;
  disabled = false;
  private _onChange: (v: boolean) => void = () => {};
  private _onTouched: () => void = () => {};

  writeValue(val: boolean): void { this.value = val; }
  registerOnChange(fn: (v: boolean) => void): void { this._onChange = fn; }
  registerOnTouched(fn: () => void): void { this._onTouched = fn; }
  setDisabledState(isDisabled: boolean): void { this.disabled = isDisabled; }

  onChange(event: Event): void {
    this.value = (event.target as HTMLInputElement).checked;
    this._onChange(this.value);
    this._onTouched();
  }
}
