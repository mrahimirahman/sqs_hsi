import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PublicVisitsApi, VisitGroup, VisitGroupMember } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';

/** Where the switcher remembers the members' tracker tokens for this browser session (API-P20 is called once per group). */
const GROUP_KEY = 'hqs.group.';
/** Set by the poster-QR self check-in page (SCR-10) so "Tambah ahli keluarga" can reopen it with the same poster. */
export const POSTER_KEY = 'hqs.poster';

/**
 * REQ-62: one phone, several tickets. A strip of chips, one per family member (ticket and a coarse status); tapping a
 * sibling opens their tracker. Tokens come from API-P20 the first time and are kept in sessionStorage so a navigation
 * back and forth does not mint new ones. A companion link never sees this strip (the tracker hides it).
 */
@Component({
  selector: 'app-family-switcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card family" data-testid="family-switcher" aria-labelledby="family-title">
      <div class="family__head">
        <span class="hqs-icon" aria-hidden="true">family_restroom</span>
        <h2 id="family-title">{{ t('family.title', { n: group().size }) }}</h2>
      </div>
      <div class="family__chips" role="list">
        @for (m of group().members; track m.visit_id) {
          <button
            type="button"
            role="listitem"
            class="chip"
            [class.chip--current]="m.current"
            [attr.aria-current]="m.current ? 'true' : null"
            [attr.data-ticket]="m.ticket"
            [disabled]="busy() || m.current"
            (click)="open(m)"
          >
            <span class="chip__ticket">{{ m.ticket }}</span>
            <span class="chip__status">{{ t('family.status.' + m.status) }}</span>
          </button>
        }
      </div>
      <p class="hqs-muted hint">{{ t('family.hint') }}</p>
      @if (canAdd()) {
        <button type="button" class="hqs-btn hqs-btn--secondary hqs-btn--block" data-testid="family-add" (click)="add()">
          <span class="hqs-icon" aria-hidden="true">person_add</span>
          {{ t('family.add') }}
        </button>
      }
    </section>
  `,
  styles: `
    .family {
      display: grid;
      gap: 10px;
    }
    .family__head {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .family__head h2 {
      margin: 0;
      font-size: 1rem;
    }
    .family__chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .chip {
      display: inline-flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      min-height: 44px;
      padding: 6px 12px;
      border: 1px solid var(--hqs-line, #d7dfe2);
      border-radius: 12px;
      background: var(--hqs-surface, #fff);
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .chip--current {
      border-color: var(--hqs-primary, #0b7a6e);
      background: var(--hqs-primary-soft, #e2f0ed);
      cursor: default;
    }
    .chip__ticket {
      font-weight: 700;
      font-size: 1.05rem;
      letter-spacing: 0.02em;
    }
    .chip__status {
      font-size: 0.8rem;
      color: var(--hqs-muted, #5b6b78);
    }
    .hint {
      margin: 0;
      font-size: 0.85rem;
    }
  `,
})
export class FamilySwitcherComponent {
  private readonly api = inject(PublicVisitsApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly t = inject(I18nService).t;

  /** The group from the tracker snapshot (API-P03): tickets and statuses, no tokens. */
  readonly group = input.required<VisitGroup>();
  /** The token this tracker was opened with: the patient's own, used for API-P20. */
  readonly token = input.required<string>();

  protected readonly busy = signal(false);

  /** "Tambah ahli keluarga" only when this phone came through a poster QR (it knows the poster) and the group has room. */
  protected readonly canAdd = computed(() => !!this.poster() && this.group().size < this.group().max);

  protected async open(member: VisitGroupMember): Promise<void> {
    if (member.current || this.busy()) return;
    this.busy.set(true);
    try {
      const tokens = this.cached() ?? (await this.fetchTokens());
      const target = tokens[member.visit_id];
      if (!target) throw new Error('no token for member');
      await this.router.navigateByUrl('/t/' + encodeURIComponent(target));
    } catch {
      this.toast.show(this.t('family.error'));
    } finally {
      this.busy.set(false);
    }
  }

  protected add(): void {
    const poster = this.poster();
    if (!poster) return;
    void this.router.navigate(['/daftar'], {
      queryParams: { lokasi: poster.lokasi, kod: poster.kod, kumpulan: this.token() },
    });
  }

  private poster(): { lokasi: string; kod: string } | null {
    try {
      const raw = sessionStorage.getItem(POSTER_KEY);
      const parsed = raw ? (JSON.parse(raw) as { lokasi?: string; kod?: string }) : null;
      return parsed?.lokasi && parsed?.kod ? { lokasi: parsed.lokasi, kod: parsed.kod } : null;
    } catch {
      return null;
    }
  }

  private cached(): Record<string, string> | null {
    try {
      const raw = sessionStorage.getItem(GROUP_KEY + this.group().group_id);
      const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : null;
      // every current member must be known, otherwise refresh (a member may have been added since)
      return parsed && this.group().members.every((m) => !!parsed[m.visit_id]) ? parsed : null;
    } catch {
      return null;
    }
  }

  private async fetchTokens(): Promise<Record<string, string>> {
    const g = await this.api.group(this.token());
    const tokens: Record<string, string> = {};
    for (const m of g.members) if (m.tracker_token) tokens[m.visit_id] = m.tracker_token;
    try {
      sessionStorage.setItem(GROUP_KEY + g.group_id, JSON.stringify(tokens));
    } catch {
      /* private mode: no cache, tokens are fetched again next time */
    }
    return tokens;
  }
}
