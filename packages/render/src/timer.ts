/**
 * Ekran kartı süresi ölçümü (EXT_disjoint_timer_query_webgl2): kareyi durdurmadan, birkaç kare geriden okunur.
 * Uzantı yoksa (bazı tarayıcılar güvenlik için kapatır) `create` null döner; çağıran yedek ölçüme geçer.
 */

const TIME_ELAPSED_EXT = 0x88bf;
const GPU_DISJOINT_EXT = 0x8fbb;
const POOL = 4;

export class GpuTimer {
  private readonly queries: WebGLQuery[];
  private readonly busy: boolean[];
  private head = 0;
  private open: WebGLQuery | null = null;

  private constructor(private readonly gl: WebGL2RenderingContext) {
    this.queries = [];
    this.busy = [];
    for (let i = 0; i < POOL; i++) {
      const q = gl.createQuery();
      if (!q) throw new Error('sorgu yok');
      this.queries.push(q);
      this.busy.push(false);
    }
  }

  static create(gl: WebGL2RenderingContext): GpuTimer | null {
    try {
      return gl.getExtension('EXT_disjoint_timer_query_webgl2') ? new GpuTimer(gl) : null;
    } catch {
      return null;
    }
  }

  /** Kare başında: boş bir sorguyla ölçüme başla (hepsi doluysa bu kare ölçülmez). */
  begin(): void {
    const i = this.head;
    if (this.busy[i]) return;
    const q = this.queries[i];
    if (!q) return;
    this.gl.beginQuery(TIME_ELAPSED_EXT, q);
    this.open = q;
    this.busy[i] = true;
    this.head = (i + 1) % POOL;
  }

  end(): void {
    if (!this.open) return;
    this.gl.endQuery(TIME_ELAPSED_EXT);
    this.open = null;
  }

  /** Hazır olan en eski sonucu ms olarak ver; hazır sonuç yoksa null. */
  poll(): number | null {
    const gl = this.gl;
    let result: number | null = null;
    const disjoint = Boolean(gl.getParameter(GPU_DISJOINT_EXT));
    for (let k = 0; k < POOL; k++) {
      const i = (this.head + k) % POOL;
      const q = this.queries[i];
      if (!q || !this.busy[i] || q === this.open) continue;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      this.busy[i] = false;
      if (!disjoint) result = ns / 1e6;
    }
    return result;
  }
}
