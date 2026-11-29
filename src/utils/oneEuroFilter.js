/**
 * 1€ Filter (One Euro Filter)
 * An adaptive low-pass filter designed for real-time interactive tracking.
 * Provides high smoothing (eliminating jitter) at low speeds, and near-zero lag at high speeds.
 * Reference: Casiez, G., Roussel, N., & Vogel, F. (CHI 2012).
 */

class LowPassFilter {
  constructor(alpha = 1.0, initVal = 0.0) {
    this.alpha = alpha;
    this.s = initVal;
    this.initialized = false;
  }

  filter(value, alpha) {
    if (!this.initialized) {
      this.s = value;
      this.initialized = true;
      return value;
    }
    this.s = alpha * value + (1.0 - alpha) * this.s;
    return this.s;
  }

  reset() {
    this.initialized = false;
  }
}

export class OneEuroFilter {
  constructor(freq = 60, minCutoff = 1.0, beta = 0.007, dCutoff = 1.0) {
    this.freq = freq;
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;

    this.xFilter = new LowPassFilter();
    this.dxFilter = new LowPassFilter();
    this.lastTime = null;
  }

  alpha(cutoff, dt) {
    const tau = 1.0 / (2.0 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }

  filter(val, timestamp) {
    if (this.lastTime === null || timestamp === undefined) {
      this.lastTime = timestamp || performance.now();
      return this.xFilter.filter(val, 1.0);
    }

    const dt = Math.max((timestamp - this.lastTime) / 1000.0, 1e-4);
    this.lastTime = timestamp;

    const prevX = this.xFilter.s;
    const dx = this.xFilter.initialized ? (val - prevX) / dt : 0.0;
    const edx = this.dxFilter.filter(dx, this.alpha(this.dCutoff, dt));

    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(val, this.alpha(cutoff, dt));
  }

  reset() {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTime = null;
  }
}

export class OneEuroFilterVec3 {
  constructor(freq = 60, minCutoff = 1.2, beta = 0.008, dCutoff = 1.0) {
    this.x = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.y = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.z = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
  }

  filter(vec3, timestamp) {
    return {
      x: this.x.filter(vec3.x, timestamp),
      y: this.y.filter(vec3.y, timestamp),
      z: this.z.filter(vec3.z, timestamp)
    };
  }

  reset() {
    this.x.reset();
    this.y.reset();
    this.z.reset();
  }
}

export class OneEuroFilterQuat {
  constructor(freq = 60, minCutoff = 1.2, beta = 0.015, dCutoff = 1.0) {
    this.x = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.y = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.z = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.w = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
  }

  filter(quat, timestamp) {
    // q and -q represent the same rotation. Keep incoming samples on the same
    // quaternion hemisphere as the previous filtered sample before smoothing;
    // otherwise an equivalent sign flip can look like a full-turn rotation.
    const inputLength = Math.hypot(quat.x, quat.y, quat.z, quat.w);
    if (!Number.isFinite(inputLength) || inputLength < 1e-6) {
      return this.getLastValue();
    }

    let qx = quat.x / inputLength;
    let qy = quat.y / inputLength;
    let qz = quat.z / inputLength;
    let qw = quat.w / inputLength;

    const hasPrevious = this.x.xFilter.initialized && this.y.xFilter.initialized &&
      this.z.xFilter.initialized && this.w.xFilter.initialized;
    if (hasPrevious) {
      const dot = qx * this.x.xFilter.s + qy * this.y.xFilter.s +
        qz * this.z.xFilter.s + qw * this.w.xFilter.s;
      if (dot < 0) {
        qx = -qx;
        qy = -qy;
        qz = -qz;
        qw = -qw;
      }
    }

    qx = this.x.filter(qx, timestamp);
    qy = this.y.filter(qy, timestamp);
    qz = this.z.filter(qz, timestamp);
    qw = this.w.filter(qw, timestamp);

    // Normalize quaternion
    const len = Math.hypot(qx, qy, qz, qw);
    if (len > 1e-6) {
      qx /= len;
      qy /= len;
      qz /= len;
      qw /= len;
      return { x: qx, y: qy, z: qz, w: qw };
    }

    return this.getLastValue();
  }

  getLastValue() {
    const qx = this.x.xFilter.s;
    const qy = this.y.xFilter.s;
    const qz = this.z.xFilter.s;
    const qw = this.w.xFilter.s;
    const len = Math.hypot(qx, qy, qz, qw);

    if (!Number.isFinite(len) || len < 1e-6) {
      return { x: 0, y: 0, z: 0, w: 1 };
    }

    return { x: qx / len, y: qy / len, z: qz / len, w: qw / len };
  }

  reset() {
    this.x.reset();
    this.y.reset();
    this.z.reset();
    this.w.reset();
  }
}
