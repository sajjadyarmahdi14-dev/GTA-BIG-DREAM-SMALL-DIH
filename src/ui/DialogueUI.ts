import type { DialogueChoice, DialogueTurn } from '../npcs/NPCTypes.ts';

export class DialogueUI {
  private root: HTMLElement;
  private speakerNameEl: HTMLElement;
  private speakerRoleEl: HTMLElement;
  private textEl: HTMLElement;
  private choicesEl: HTMLElement;
  private open = false;
  private currentChoices: DialogueChoice[] = [];
  private onChoiceSelect?: (choice: DialogueChoice) => void;

  constructor(onChoiceSelect: (choice: DialogueChoice) => void) {
    this.onChoiceSelect = onChoiceSelect;
    this.root = this.requireEl('dialogue-overlay');
    this.speakerNameEl = this.requireEl('dialogue-speaker');
    this.speakerRoleEl = this.requireEl('dialogue-role');
    this.textEl = this.requireEl('dialogue-text');
    this.choicesEl = this.requireEl('dialogue-choices');

    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing dialogue element #${id}`);
    return el;
  }

  public isOpen(): boolean {
    return this.open;
  }

  public showTurn(turn: DialogueTurn): void {
    this.open = true;
    this.speakerNameEl.textContent = turn.speakerName;
    this.speakerRoleEl.textContent = turn.speakerRole;
    this.textEl.textContent = turn.text;
    this.currentChoices = turn.choices;

    this.choicesEl.replaceChildren();
    turn.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dialogue-choice-btn';
      btn.dataset.choiceId = choice.id;
      if (choice.action === 'start_mission' || choice.action === 'mission_decision') {
        btn.classList.add('is-mission-choice');
      }

      const numSpan = document.createElement('span');
      numSpan.className = 'choice-num';
      numSpan.textContent = String(idx + 1);

      const labelSpan = document.createElement('span');
      labelSpan.textContent = choice.label;

      btn.append(numSpan, labelSpan);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onChoiceSelect?.(choice);
      });
      this.choicesEl.appendChild(btn);
    });

    this.root.classList.remove('hidden');
  }

  public close(): void {
    this.open = false;
    this.currentChoices = [];
    this.root.classList.add('hidden');
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.open) return;
    const pauseEl = document.getElementById('pause-menu');
    if (pauseEl && !pauseEl.classList.contains('hidden')) return;

    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
      const choice = this.currentChoices[idx];
      if (choice) this.onChoiceSelect?.(choice);
      return;
    }

    if (e.code === 'Enter' && this.currentChoices.length === 1) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.onChoiceSelect?.(this.currentChoices[0]);
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyE') {
      const hasDecision = this.currentChoices.some((c) => c.action === 'mission_decision');
      if (hasDecision) {
        // Prevent accidentally picking a branching story decision via Escape/E
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const closeChoice =
        this.currentChoices.find((c) => c.action === 'close') ??
        this.currentChoices[this.currentChoices.length - 1];
      if (closeChoice) this.onChoiceSelect?.(closeChoice);
    }
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
  }
}
