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

    window.addEventListener('keydown', this.handleKeyDown);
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

    this.choicesEl.innerHTML = '';
    turn.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dialogue-choice-btn';
      btn.dataset.choiceId = choice.id;
      btn.innerHTML = `<span class="choice-num">${idx + 1}</span> <span>${choice.label}</span>`;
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

    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
      e.preventDefault();
      const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
      const choice = this.currentChoices[idx];
      if (choice) this.onChoiceSelect?.(choice);
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyE') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const closeChoice =
        this.currentChoices.find((c) => c.action === 'close') ??
        this.currentChoices[this.currentChoices.length - 1];
      if (closeChoice) this.onChoiceSelect?.(closeChoice);
    }
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }
}
