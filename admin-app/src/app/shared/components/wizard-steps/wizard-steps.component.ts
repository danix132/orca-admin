import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface WizardStep {
  label: string;
  icon: string;
}

@Component({
  selector: 'app-wizard-steps',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="wizard-steps">
      @for (step of steps; track $index) {
        <div class="wizard-step" [class.active]="$index === currentStep" [class.done]="$index < currentStep">
          <div class="wizard-step__circle">
            @if ($index < currentStep) {
              <i class="bi bi-check"></i>
            } @else {
              {{ $index + 1 }}
            }
          </div>
          <span class="wizard-step__label">{{ step.label }}</span>
          @if ($index < steps.length - 1) {
            <div class="wizard-step__line"></div>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './wizard-steps.component.scss'
})
export class WizardStepsComponent {
  @Input() steps: WizardStep[] = [];
  @Input() currentStep = 0;
}
