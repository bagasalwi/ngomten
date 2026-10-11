/** Drain queued jobs immediately, but avoid constant database work when idle. */
export class QueuePollSchedule {
  private idleDelay = 0;
  private readonly baseMs: number;
  private readonly maxMs: number;

  constructor(baseMs = 2000, maxMs = 10000) {
    this.baseMs = Number.isFinite(baseMs) && baseMs > 0 ? Math.max(100, baseMs) : 2000;
    this.maxMs = Math.max(this.baseMs, Number.isFinite(maxMs) && maxMs > 0 ? maxMs : 10000);
  }

  next(processed: boolean): number {
    if (processed) {
      this.idleDelay = 0;
      return 0;
    }
    this.idleDelay = this.idleDelay === 0 ? this.baseMs : Math.min(this.maxMs, this.idleDelay * 2);
    return this.idleDelay;
  }
}
