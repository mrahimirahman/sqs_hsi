import { ApiError, ProblemCodes } from '@hqs/api';
import { environment } from '../../environments/environment';

type Translate = (key: string, params?: Record<string, string | number | null | undefined>) => string;

/** Problem `code`s the staff screens phrase for the user (docs/spec/04 §7). */
export const StaffProblemCodes = {
  ServicePointBusy: 'SERVICE_POINT_BUSY',
  ServicePointPaused: 'SERVICE_POINT_PAUSED',
  MaxCallsReached: 'MAX_CALLS_REACHED',
  StateConflict: 'STATE_CONFLICT',
  Forbidden: 'FORBIDDEN',
  StationClosed: 'STATION_CLOSED',
  Validation: 'VALIDATION',
} as const;

/**
 * Readable one-liner for an API failure. The backend's `detail` is English prose
 * ("Finish or skip A0003 first"); the ticket or count is lifted out of it so the message can be
 * translated.
 */
export function problemMessage(err: ApiError, t: Translate): string {
  const detail = err.problem.detail || err.problem.title || err.code;
  switch (err.code) {
    case StaffProblemCodes.ServicePointBusy: {
      const ticket = /skip\s+(\S+)\s+first/i.exec(detail)?.[1] ?? detail;
      return t('staff.problem.SERVICE_POINT_BUSY', { ticket });
    }
    case StaffProblemCodes.ServicePointPaused:
      return t('staff.problem.SERVICE_POINT_PAUSED');
    case StaffProblemCodes.MaxCallsReached: {
      const n = /(\d+)\s+times/i.exec(detail)?.[1] ?? environment.maxCalls;
      return t('staff.problem.MAX_CALLS_REACHED', { n });
    }
    case StaffProblemCodes.Forbidden:
      return t('staff.problem.FORBIDDEN');
    case StaffProblemCodes.StateConflict:
      return t('staff.problem.STATE_CONFLICT', { detail });
    case StaffProblemCodes.StationClosed:
      return t('staff.problem.STATION_CLOSED');
    case StaffProblemCodes.Validation:
      return t('staff.problem.VALIDATION', { detail });
    case ProblemCodes.Unauthenticated:
      return t('staff.problem.UNAUTHENTICATED');
    case ProblemCodes.NotFound:
      return t('staff.problem.NOT_FOUND', { detail });
    case ProblemCodes.Network:
      return t('common.error.network');
    default:
      return t('staff.problem.generic', { code: err.code, detail });
  }
}
