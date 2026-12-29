/** A row of rounded buttons, one of which is pressed: a choice of what a chart below it shows. */

import type { ReactElement } from 'react';

/** One of the choices. */
export type Choice<Value extends string> = {
  value: Value;
  name: string;

  /** Why the choice cannot be made, shown as a tooltip on its grayed-out button; missing if it can. */
  unavailableReason?: string;
};

type ChoiceButtonsProps<Value extends string> = {
  /** What is being chosen, for screen readers. */
  label: string;
  choices: Choice<Value>[];
  chosen: Value;
  onChoose: (value: Value) => void;
};

export function ChoiceButtons<Value extends string>({
  label,
  choices,
  chosen,
  onChoose,
}: ChoiceButtonsProps<Value>): ReactElement {
  return (
    <div className="choice-buttons" role="group" aria-label={label}>
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          aria-pressed={choice.value === chosen}
          disabled={choice.unavailableReason !== undefined}
          title={choice.unavailableReason}
          onClick={() => onChoose(choice.value)}
        >
          {choice.name}
        </button>
      ))}
    </div>
  );
}
