import type { DialogueChoice, DialogueTurn } from '../npcs/NPCTypes.ts';

export class DialogueUI {
  private root: HTMLElement;
  private kickerEl: HTMLElement | null;
  private speakerNameEl: HTMLElement;
  private speakerRoleEl: HTMLElement;
  private skipBtn: HTMLButtonElement;
  private textEl: HTMLElement;
  private choicesEl: HTMLElement;
  private hintEl: HTMLElement | null;
  private open = false;
  private isDecisionTurn = false;
  private choiceCommitted = false;
  private openedAtMs = 0;
  private currentChoices: DialogueChoice[] = [];
  private onChoiceSelect?: (choice: DialogueChoice) => void;
  private onSkipCutscene?: () => void;

  constructor(
    onChoiceSelect: (choice: DialogueChoice) => void,
    onSkipCutscene?: () => void,
  ) {
    this.onChoiceSelect = onChoiceSelect;
    this.onSkipCutscene = onSkipCutscene;
    this.root = this.requireEl('dialogue-overlay');
    this.kickerEl = document.getElementById('dialogue-decision-kicker');
    this.speakerNameEl = this.requireEl('dialogue-speaker');
    this.speakerRoleEl = this.requireEl('dialogue-role');
    this.skipBtn = this.requireEl('btn-dialogue-skip') as HTMLButtonElement;
    this.textEl = this.requireEl('dialogue-text');
    this.choicesEl = this.requireEl('dialogue-choices');
    this.hintEl = this.root.querySelector('.dialogue-hint');

    this.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onSkipCutscene?.();
    });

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

  public showTurn(turn: DialogueTurn, allowSkip = false): void {
    this.open = true;
    this.choiceCommitted = false;
    this.openedAtMs = performance.now();
    const hasDecision = Boolean(
      turn.isMajorDecision || turn.choices.some((c) => c.action === 'mission_decision'),
    );
    this.isDecisionTurn = hasDecision;

    this.root.classList.toggle('is-story-decision', hasDecision);
    if (this.kickerEl) {
      if (hasDecision) {
        this.kickerEl.textContent = turn.decisionKicker ?? 'CONSEQUENTIAL DECISION';
        this.kickerEl.classList.remove('hidden');
      } else {
        this.kickerEl.classList.add('hidden');
      }
    }

    this.speakerNameEl.textContent = turn.speakerName;
    this.speakerRoleEl.textContent = turn.speakerRole;
    this.skipBtn.classList.toggle('hidden', !allowSkip || hasDecision);
    this.textEl.textContent = turn.text;
    this.currentChoices = turn.choices;

    this.choicesEl.replaceChildren();
    if (this.hintEl) {
      const enabledCount = turn.choices.filter((c) => !c.disabled).length;
      this.hintEl.textContent = hasDecision
        ? `Tap a decision or press 1–${Math.max(2, enabledCount)} (cannot cancel)`
        : 'Tap choice or press 1–4 • E / Esc to close';
    }

    turn.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dialogue-choice-btn';
      btn.dataset.choiceId = choice.id;
      if (choice.action === 'start_mission' || choice.action === 'mission_decision') {
        btn.classList.add('is-mission-choice');
      }
      if (choice.disabled) {
        btn.disabled = true;
        btn.classList.add('is-disabled');
      }

      const numSpan = document.createElement('span');
      numSpan.className = 'choice-num';
      numSpan.textContent = String(idx + 1);

      const contentSpan = document.createElement('span');
      contentSpan.className = 'choice-content';

      const topRow = document.createElement('span');
      topRow.className = 'choice-top-row';

      const labelSpan = document.createElement('span');
      labelSpan.className = 'choice-label-text';
      labelSpan.textContent = choice.disabledReason
        ? `${choice.label} (${choice.disabledReason})`
        : choice.label;
      topRow.appendChild(labelSpan);

      if (choice.badge) {
        const tagSpan = document.createElement('span');
        tagSpan.className = 'choice-tag';
        tagSpan.textContent = choice.badge;
        topRow.appendChild(tagSpan);
      }

      contentSpan.appendChild(topRow);

      if (choice.consequenceHint) {
        const hintSpan = document.createElement('span');
        hintSpan.className = 'choice-stakes';
        hintSpan.textContent = choice.consequenceHint;
        contentSpan.appendChild(hintSpan);
      }

      btn.append(numSpan, contentSpan);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.choiceCommitted || choice.disabled) return;
        // Brief 140ms arming window prevents leftover click/tap from previous screen hitting Option 1
        if (this.isDecisionTurn && performance.now() - this.openedAtMs < 140) return;
        this.commitChoice(choice);
      });
      this.choicesEl.appendChild(btn);
    });

    this.root.classList.remove('hidden');
  }

  private commitChoice(choice: DialogueChoice): void {
    if (this.choiceCommitted || choice.disabled) return;
    this.choiceCommitted = true;
    const buttons = this.choicesEl.querySelectorAll('button');
    buttons.forEach((b) => {
      b.disabled = true;
    });
    this.onChoiceSelect?.(choice);
  }

  public close(): void {
    this.open = false;
    this.isDecisionTurn = false;
    this.choiceCommitted = false;
    this.currentChoices = [];
    this.root.classList.remove('is-story-decision');
    this.root.classList.add('hidden');
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.open || this.choiceCommitted) return;
    const pauseEl = document.getElementById('pause-menu');
    if (pauseEl && !pauseEl.classList.contains('hidden')) return;

    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
      const choice = this.currentChoices[idx];
      if (choice && !choice.disabled) this.commitChoice(choice);
      return;
    }

    if (e.code === 'Space' && this.isDecisionTurn) {
      // Prevent lingering Space press from cinematic skips or jumping from picking a choice
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }

    if (e.code === 'Enter') {
      if (this.isDecisionTurn || this.currentChoices.length !== 1) {
        if (this.isDecisionTurn) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const only = this.currentChoices[0];
      if (only && !only.disabled) this.commitChoice(only);
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyE') {
      if (this.isDecisionTurn) {
        // Prevent accidentally picking a branching story decision via Escape/E
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const closeChoice =
        this.currentChoices.find((c) => c.action === 'close' && !c.disabled) ??
        this.currentChoices[this.currentChoices.length - 1];
      if (closeChoice && !closeChoice.disabled) this.commitChoice(closeChoice);
    }
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
  }
}
