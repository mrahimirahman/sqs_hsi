import { Translations } from '@hqs/i18n';
import { VisitView } from '@hqs/api';

/** A tracker message about the blood lab step (V16): translation key, parameters and an optional note key. */
export interface LabMessage {
  key: string;
  params: Record<string, string>;
  note?: string;
  /** Nothing is live while the clinic waits for the result: hide the position tiles. */
  idle: boolean;
}

/** "Counter 2" from the seed reads "Kaunter 2" in BM. */
export function localCounter(label: string | null | undefined, lang: string): string {
  if (!label) return '';
  return lang === 'ms' ? label.replace(/^Counter\b/, 'Kaunter') : label;
}

/**
 * What the tracker says about the lab, or `null` when the lab is not the story right now:
 * - called to the lab: "Sila ke Makmal darah, Kaunter 2";
 * - waiting at the lab, fasting: the fasting note;
 * - sample taken and the clinic waits for the result: "Sampel diambil — tunggu keputusan";
 * - sample taken (or result ready) and a clinic is live: "Sampel diambil — sila ke Klinik Ortopedik".
 */
export function labMessage(visit: VisitView | null | undefined, lang: string): LabMessage | null {
  const lab = visit?.lab;
  if (!visit || !lab) return null;
  const labName = visit.journey?.find((s) => s.station?.type === 'LAB')?.station?.name ?? '';
  const next = lab.next_station;
  switch (lab.stage) {
    case 'CALLED':
      return {
        key: lab.service_point ? 'tracker.lab.go' : 'tracker.lab.go_station',
        params: { station: labName, counter: localCounter(lab.service_point, lang) },
        note: lab.fasting ? 'tracker.lab.fasting' : undefined,
        idle: false,
      };
    case 'WAITING':
      return lab.fasting
        ? { key: 'tracker.lab.waiting', params: { station: labName }, note: 'tracker.lab.fasting', idle: false }
        : null;
    case 'COLLECTED':
    case 'RESULT_READY': {
      const prefix = lab.stage === 'RESULT_READY' ? 'tracker.lab.result_ready' : 'tracker.lab.collected';
      if (lab.awaiting_result) {
        return { key: 'tracker.lab.collected_wait', params: {}, note: 'tracker.lab.collected_wait.note', idle: true };
      }
      if (next && (next.type === 'CLINIC' || !next.type)) {
        return { key: `${prefix}_go`, params: { station: next.name }, idle: false };
      }
      if (visit.status === 'COMPLETED' || next) return null;
      return { key: prefix, params: {}, idle: true };
    }
    default:
      return null;
  }
}

/** Tracker lab messages, registered next to the patient translations. */
export const LAB_TRACKER_TRANSLATIONS: Translations = {
  ms: {
    'tracker.lab.go': 'Sila ke {station}, {counter}',
    'tracker.lab.go_station': 'Sila ke {station}',
    'tracker.lab.waiting': 'Sedang menunggu di {station}',
    'tracker.lab.fasting': 'Anda berpuasa: jangan makan atau minum (kecuali air kosong) sehingga sampel darah diambil.',
    'tracker.lab.collected': 'Sampel diambil',
    'tracker.lab.collected_go': 'Sampel diambil — sila ke {station}',
    'tracker.lab.collected_wait': 'Sampel diambil — tunggu keputusan',
    'tracker.lab.collected_wait.note': 'Klinik akan memasukkan anda ke giliran sebaik sahaja keputusan makmal sedia. Anda boleh menunggu di mana-mana.',
    'tracker.lab.result_ready': 'Keputusan makmal sedia',
    'tracker.lab.result_ready_go': 'Keputusan sedia — sila ke {station}',
  },
  en: {
    'tracker.lab.go': 'Please go to {station}, {counter}',
    'tracker.lab.go_station': 'Please go to {station}',
    'tracker.lab.waiting': 'Waiting at {station}',
    'tracker.lab.fasting': 'You are fasting: do not eat or drink (plain water is fine) until your blood sample is taken.',
    'tracker.lab.collected': 'Sample taken',
    'tracker.lab.collected_go': 'Sample taken — please go to {station}',
    'tracker.lab.collected_wait': 'Sample taken — wait for the result',
    'tracker.lab.collected_wait.note': 'The clinic will put you in its queue as soon as the lab result is ready. You may wait anywhere.',
    'tracker.lab.result_ready': 'Lab result ready',
    'tracker.lab.result_ready_go': 'Result ready — please go to {station}',
  },
};
