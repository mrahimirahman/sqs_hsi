import { TestBed } from '@angular/core/testing';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { KIOSK_TRANSLATIONS } from '../kiosk.translations';
import { IdentifyScreen } from './identify.screen';
import { applyKey, KeypadKey, keypadRows, otherMode } from './keypad';

describe('keypad', () => {
  const flat = (mode: 'digits' | 'letters') => keypadRows(mode).flat();
  const find = (mode: 'digits' | 'letters', kind: KeypadKey['kind']) => flat(mode).find((k) => k.kind === kind);

  it('has the digit pad with HSI, delete and the ABC toggle', () => {
    const chars = flat('digits').filter((k) => k.kind === 'char').map((k) => k.value);
    expect(chars.sort().join('')).toBe('0123456789');
    expect(find('digits', 'prefix')?.value).toBe('HSI');
    expect(find('digits', 'delete')).toBeTruthy();
    expect(find('digits', 'toggle')).toBeTruthy();
  });

  it('has QWERTY A–Z with HSI, delete and the 123 toggle', () => {
    const rows = keypadRows('letters');
    expect(rows[0].map((k) => k.value).join('')).toBe('QWERTYUIOP');
    const chars = flat('letters').filter((k) => k.kind === 'char').map((k) => k.value);
    expect(chars.sort().join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    expect(find('letters', 'prefix')?.value).toBe('HSI');
    expect(find('letters', 'delete')).toBeTruthy();
    expect(find('letters', 'toggle')).toBeTruthy();
  });

  it('switches modes back and forth', () => {
    expect(otherMode('digits')).toBe('letters');
    expect(otherMode('letters')).toBe('digits');
  });

  it('types, deletes and leaves the value alone on toggle', () => {
    const hsi = find('digits', 'prefix') as KeypadKey;
    const del = find('digits', 'delete') as KeypadKey;
    const toggle = find('digits', 'toggle') as KeypadKey;
    let v = applyKey('', hsi);
    v = applyKey(v, { value: '1', kind: 'char', span: 1 });
    v = applyKey(v, toggle);
    v = applyKey(v, { value: 'x', kind: 'char', span: 1 });
    expect(v).toBe('HSI1X');
    expect(applyKey(v, del)).toBe('HSI1');
    expect(applyKey('', del)).toBe('');
  });
});

describe('IdentifyScreen keypad', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideTranslations(COMMON_TRANSLATIONS), provideTranslations(KIOSK_TRANSLATIONS)],
    });
  });

  it('toggles between the digit pad and letters and types into the MRN box', async () => {
    const fixture = TestBed.createComponent(IdentifyScreen);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const keypad = () => el.querySelector('.keypad') as HTMLElement;
    const key = (k: string) => el.querySelector(`.keypad [data-key="${k}"]`) as HTMLButtonElement | null;

    expect(keypad().dataset['mode']).toBe('digits');
    expect(key('Q')).toBeNull();
    expect(key('toggle')?.textContent).toContain('ABC');

    key('HSI')?.click();
    key('toggle')?.click();
    await fixture.whenStable();
    expect(keypad().dataset['mode']).toBe('letters');
    expect(key('toggle')?.textContent).toContain('123');
    key('Q')?.click();
    key('delete')?.click();
    key('Z')?.click();
    key('toggle')?.click();
    await fixture.whenStable();
    key('7')?.click();
    await fixture.whenStable();

    expect(keypad().dataset['mode']).toBe('digits');
    expect((el.querySelector('input[aria-label="MRN"]') as HTMLInputElement).value).toBe('HSIZ7');
  });
});
