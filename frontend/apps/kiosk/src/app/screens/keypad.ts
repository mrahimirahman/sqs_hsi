/** The on-screen keypad of the MRN screen (SQS HSI K2): a phone-style digit pad, or QWERTY letters. */
export type KeypadMode = 'digits' | 'letters';

export interface KeypadKey {
  /** What the key types (`char`, `prefix`); empty for the function keys. */
  value: string;
  kind: 'char' | 'prefix' | 'delete' | 'toggle';
  /** Relative width in its row (1 = one letter key). */
  span: number;
}

const char = (value: string): KeypadKey => ({ value, kind: 'char', span: 1 });
const HSI: KeypadKey = { value: 'HSI', kind: 'prefix', span: 1 };
const DELETE: KeypadKey = { value: '', kind: 'delete', span: 1 };
const TOGGLE: KeypadKey = { value: '', kind: 'toggle', span: 1 };

const DIGIT_ROWS: KeypadKey[][] = [
  ['1', '2', '3'].map(char),
  ['4', '5', '6'].map(char),
  ['7', '8', '9'].map(char),
  [HSI, char('0'), DELETE],
  [{ ...TOGGLE, span: 3 }],
];

const LETTER_ROWS: KeypadKey[][] = [
  [...'QWERTYUIOP'].map(char),
  [...'ASDFGHJKL'].map(char),
  [...[...'ZXCVBNM'].map(char), { ...DELETE, span: 3 }],
  [
    { ...TOGGLE, span: 5 },
    { ...HSI, span: 5 },
  ],
];

export function keypadRows(mode: KeypadMode): KeypadKey[][] {
  return mode === 'letters' ? LETTER_ROWS : DIGIT_ROWS;
}

export function otherMode(mode: KeypadMode): KeypadMode {
  return mode === 'letters' ? 'digits' : 'letters';
}

/** The MRN after a key press; `toggle` leaves it unchanged. MRNs are upper case. */
export function applyKey(value: string, key: KeypadKey): string {
  switch (key.kind) {
    case 'delete':
      return value.slice(0, -1);
    case 'toggle':
      return value;
    default:
      return (value + key.value).toUpperCase();
  }
}
