// 展示ブース用の無操作リセット（?booth=1 の時だけ有効）。
// 通常利用時はタイマーを一切作らず、URL も変えない。

export const BOOTH_IDLE_MS = 60_000;

export function isBoothMode(search: string): boolean {
  return new URLSearchParams(search).get('booth') === '1';
}

/** ?booth=1 の時だけ遷移先リンクへ booth=1 を引き継ぐ。通常時はそのまま返す。 */
export function withBoothParam(href: string, booth: boolean): string {
  if (!booth) return href;
  const hashIndex = href.indexOf('#');
  const beforeHash = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const hash = hashIndex >= 0 ? href.slice(hashIndex) : '';
  const queryIndex = beforeHash.indexOf('?');
  const path = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  const params = new URLSearchParams(queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '');
  params.set('booth', '1');
  return `${path}?${params.toString()}${hash}`;
}

export type BoothIdleGuard = Readonly<{
  touch(): void;
  dispose(): void;
}>;

type TimerTarget = {
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions | boolean): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: EventListenerOptions | boolean): void;
};

const ACTIVITY_EVENTS = [
  'pointerdown',
  'pointermove',
  'keydown',
  'touchstart',
  'wheel',
  'input',
  'change',
  'click',
] as const;

/**
 * 最後の操作から timeoutMs 経過した時に onIdle を呼ぶ。
 * isActive() が false の間は、満了しても onIdle を呼ばない（既にタイトルにいる時など）。
 */
export function createBoothIdleGuard(options: {
  enabled: boolean;
  timeoutMs?: number;
  target?: TimerTarget | null;
  shouldReset: () => boolean;
  onIdle: () => void;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}): BoothIdleGuard {
  if (!options.enabled) {
    return { touch() {}, dispose() {} };
  }
  const timeoutMs = options.timeoutMs ?? BOOTH_IDLE_MS;
  const target = options.target === undefined ? (typeof window !== 'undefined' ? window : null) : options.target;
  const schedule = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel = options.clearTimer ?? ((id) => clearTimeout(id));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  function arm(): void {
    if (disposed) return;
    if (timer !== null) cancel(timer);
    timer = schedule(() => {
      timer = null;
      if (disposed) return;
      if (options.shouldReset()) {
        options.onIdle();
      }
      arm();
    }, timeoutMs);
  }

  const onActivity = (): void => {
    arm();
  };

  if (target) {
    for (const type of ACTIVITY_EVENTS) {
      target.addEventListener(type, onActivity, { passive: true, capture: true });
    }
  }
  arm();

  return {
    touch: arm,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (timer !== null) {
        cancel(timer);
        timer = null;
      }
      if (target) {
        for (const type of ACTIVITY_EVENTS) {
          target.removeEventListener(type, onActivity, { capture: true });
        }
      }
    },
  };
}
