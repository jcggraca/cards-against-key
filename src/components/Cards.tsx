import { For, Show } from 'solid-js';

import type { BlackCardData } from '../lib/types';

const BLANK = '____';

export function BlackCard(props: {
  blackCard: BlackCardData;
  fill?: string[];
  small?: boolean;
}) {
  const parts = () => props.blackCard.text.split(BLANK);
  const hasBlanks = () => parts().length > 1;

  return (
    <div class={['card', 'black_card', { big: !props.small }]}>
      <p>
        <For each={parts()} keyed={false}>
          {(part, i) => (
            <>
              {part()}
              <Show when={i < parts().length - 1}>
                <span class={['blank', { filled: !!props.fill?.[i] }]}>
                  {props.fill?.[i] || ' '.repeat(10)}
                </span>
              </Show>
            </>
          )}
        </For>
      </p>
      <Show when={!hasBlanks() && props.fill?.length}>
        <p class="blank filled">{props.fill!.join(' / ')}</p>
      </Show>
      <Show when={props.blackCard.pick > 1}>
        <span class="pick">Pick {props.blackCard.pick}</span>
      </Show>
    </div>
  );
}

export function WhiteCard(props: {
  text: string;
  selected?: number;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      class={['card', 'white_card', { selected: props.selected !== undefined }]}
      disabled={props.disabled || !props.onClick}
      aria-pressed={props.selected !== undefined ? 'true' : 'false'}
      onClick={() => props.onClick?.()}
    >
      {props.text}
      <Show when={props.selected !== undefined}>
        <span class="order">{props.selected! + 1}</span>
      </Show>
    </button>
  );
}
