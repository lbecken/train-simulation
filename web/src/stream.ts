// Asks the worker for short stretches of movement ahead of time and says which one to draw now.
import type { Clock } from './clock'

export class Stream<F extends { from: number; to: number }> {
  frame: F | null = null
  /** Set when the view changed, so that the next picture is asked for at once. */
  stale = true
  private next: F | null = null
  private asking = false
  private seat = 0
  private pace = 16
  private ticked = 0
  /**
   * @param least shortest stretch in real seconds, for steady movement
   * @param ahead number of pictures a stretch must last
   * @param calm shortest stretch in simulated seconds
   */
  constructor(private clock: () => Clock, private make: (from: number, span: number) => Promise<F>, private show: (f: F) => void, private least: number, private ahead: number, private calm: number) {}

  /** Call after the clock was moved, so that no picture of the old time is shown. */
  reset() { this.seat++; this.next = null; this.asking = false; this.stale = true }

  share() {
    const f = this.frame
    return !f || f.to <= f.from ? 0 : Math.min(1.5, Math.max(0, (this.clock().now() - f.from) / (f.to - f.from)))
  }

  /** Once per picture. Returns whether time stands still. */
  tick(real: number) {
    // slow devices get movement computed further ahead, so that it never runs out between two pictures
    const gap = real - this.ticked
    this.ticked = real
    if (gap < 1000) this.pace = Math.max(gap, this.pace + (gap - this.pace) * 0.1) // longer gaps mean the page was hidden
    const clock = this.clock(), now = clock.now()
    if (this.next && now >= this.next.from) { this.set(this.next); this.next = null }
    const f = this.frame, still = clock.paused && !clock.live, span = still ? 0 : clock.speed * Math.max(this.least, (this.pace * this.ahead) / 1000, this.calm / clock.speed)
    if (!this.asking) {
      if (this.stale || !f || now < f.from - 0.5 || (!still && now > f.to + span)) { this.next = null; this.ask(now, span) }
      else if (!still && !this.next && now > f.from + (f.to - f.from) * 0.2) this.ask(f.to, span)
    }
    return still
  }

  private set(f: F) { this.frame = f; this.show(f) }
  private ask(from: number, span: number) {
    const seat = this.seat
    this.asking = true; this.stale = false
    void this.make(from, span).then((f) => {
      if (seat !== this.seat) return
      this.asking = false
      if (this.frame && f.from > this.clock().now()) this.next = f; else { this.next = null; this.set(f) }
    }, () => { if (seat === this.seat) this.asking = false })
  }
}
