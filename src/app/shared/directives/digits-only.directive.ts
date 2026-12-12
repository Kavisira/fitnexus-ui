import { Directive, ElementRef, HostListener, inject } from '@angular/core';
import { NgControl } from '@angular/forms';

/**
 * Blocks non-digit keystrokes/paste in a phone input, as a typing-time
 * companion to PHONE_PATTERN (shared/validators/validators.ts) — the
 * pattern validator still runs on submit as a backstop (e.g. for
 * autofill or programmatic value changes this directive doesn't see),
 * but this stops someone from ever typing a letter into a phone field
 * in the first place.
 *
 * Allows: digits, one leading "+" at position 0 (international
 * numbers), and the usual non-character control/navigation keys
 * (backspace, delete, arrows, tab, home/end, copy/paste shortcuts).
 * Paste is sanitized rather than blocked outright — pasting
 * "+91 98765-43210" strips to "+919876543210" instead of being
 * rejected wholesale.
 */
@Directive({
  selector: '[appDigitsOnly]',
  standalone: true,
})
export class DigitsOnlyDirective {
  private readonly el = inject(ElementRef<HTMLInputElement>);
  private readonly ngControl = inject(NgControl, { optional: true, self: true });

  private static readonly NAV_KEYS = new Set([
    'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End',
  ]);

  @HostListener('keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (DigitsOnlyDirective.NAV_KEYS.has(event.key)) {
      return;
    }
    // Allow copy/select-all/cut/paste/undo shortcuts (Cmd/Ctrl+A/C/V/X/Z).
    if (event.metaKey || event.ctrlKey) {
      return;
    }
    const input = event.target as HTMLInputElement;
    const isDigit = /^\d$/.test(event.key);
    const isLeadingPlus = event.key === '+' && input.selectionStart === 0 && !input.value.includes('+');
    if (!isDigit && !isLeadingPlus) {
      event.preventDefault();
    }
  }

  @HostListener('paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text') ?? '';
    const hasLeadingPlus = text.trim().startsWith('+');
    const digits = text.replace(/\D/g, '');
    const sanitized = (hasLeadingPlus ? '+' : '') + digits;
    if (sanitized === text) {
      // Already clean — let the browser's normal paste happen so
      // cursor position/selection replacement behaves natively.
      return;
    }
    event.preventDefault();
    const input = event.target as HTMLInputElement;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const next = input.value.slice(0, start) + sanitized + input.value.slice(end);
    if (this.ngControl?.control) {
      this.ngControl.control.setValue(next);
    } else {
      input.value = next;
    }
    const caret = start + sanitized.length;
    queueMicrotask(() => input.setSelectionRange(caret, caret));
  }
}
