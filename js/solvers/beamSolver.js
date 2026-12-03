// Euler-Bernoulli Beam Solver (Static Superposition + Exact Analytical Modal Analysis)
window.StructSim = window.StructSim || {};

window.StructSim.BeamSolver = (function () {
  function computeSection(sectionType, b, h, t) {
    if (sectionType === 'ibeam') {
      const tf = Math.min(t, h * 0.42);
      const tw = Math.min(t, b * 0.85);
      const hw = h - 2 * tf;
      const A = 2 * b * tf + hw * tw;
      const I = (b * Math.pow(h, 3) - (b - tw) * Math.pow(hw, 3)) / 12;
      // First moment of area Q at neutral axis
      const Q = b * tf * (h / 2 - tf / 2) + tw * (hw / 2) * (hw / 4);
      return { A, I, c: h / 2, Q, bWeb: tw, tf, tw };
    }
    if (sectionType === 'box') {
      const tw = Math.min(t, Math.min(b, h) * 0.42);
      const bi = b - 2 * tw;
      const hi = h - 2 * tw;
      const A = b * h - bi * hi;
      const I = (b * Math.pow(h, 3) - bi * Math.pow(hi, 3)) / 12;
      const Q = (b * h * h) / 8 - (bi * hi * hi) / 8;
      return { A, I, c: h / 2, Q, bWeb: 2 * tw, tw };
    }
    // Solid rectangular cross-section
    const A = b * h;
    const I = (b * Math.pow(h, 3)) / 12;
    const Q = (b * h * h) / 8;
    return { A, I, c: h / 2, Q, bWeb: b };
  }

  function solveStatic(params, material) {
    const {
      bc,          // 'simply-supported' | 'cantilever' | 'fixed-fixed'
      L,           // m
      b, h, t,     // m
      sectionType, // 'rect' | 'ibeam' | 'box'
      P,           // N (downward positive)
      loadPosFrac, // 0..1
      q,           // N/m (downward positive UDL)
      M0           // N*m (counter-clockwise positive applied moment at loadPosFrac)
    } = params;

    const sec = computeSection(sectionType, b, h, t);
    const EI = material.E * sec.I;
    const maxA = bc === 'cantilever' ? L : 0.99 * L;
    const a = Math.max(0.01 * L, Math.min(maxA, loadPosFrac * L));
    const bSpan = L - a;

    // Reactions: RA, RB (upward positive), MA, MB (internal sagging moment at ends)
    let RA = 0, RB = 0, MA = 0, MB = 0;

    if (bc === 'simply-supported') {
      // Point load P
      RA += (P * bSpan) / L;
      RB += (P * a) / L;
      // UDL q
      RA += (q * L) / 2;
      RB += (q * L) / 2;
      // Applied CCW moment M0 at x = a
      RA += M0 / L;
      RB -= M0 / L;
    } else if (bc === 'cantilever') {
      RA = P + q * L;
      MA = -(P * a + (q * L * L) / 2 + M0);
      RB = 0;
      MB = 0;
    } else {
      // fixed-fixed
      // Point load P
      RA += (P * bSpan * bSpan * (3 * a + bSpan)) / Math.pow(L, 3);
      RB += (P * a * a * (a + 3 * bSpan)) / Math.pow(L, 3);
      MA += -(P * a * bSpan * bSpan) / (L * L);
      MB += -(P * a * a * bSpan) / (L * L);
      // UDL q
      RA += (q * L) / 2;
      RB += (q * L) / 2;
      MA += -(q * L * L) / 12;
      MB += -(q * L * L) / 12;
      // Applied moment M0 at x = a
      const raM = (6 * M0 * a * bSpan) / Math.pow(L, 3);
      RA += raM;
      RB -= raM;
      MA += (M0 * bSpan * (bSpan - 2 * a)) / (L * L);
      MB += (M0 * a * (a - 2 * bSpan)) / (L * L);
    }

    const N = 120;
    const xs = [];
    const w = [];
    const V = [];
    const M = [];
    const sigmaTop = [];
    const sigmaBot = [];
    const tauMax = [];

    let maxDefl = 0;
    let maxDeflX = 0;
    let maxBendStress = 0;
    let maxShearStress = 0;
    let maxMoment = 0;
    let maxShear = 0;

    for (let i = 0; i <= N; i++) {
      const x = (i / N) * L;
      xs.push(x);

      let vx = 0, mx = 0, wx = 0;
      const pastA = x >= a;
      const xmA = pastA ? x - a : 0;

      if (bc === 'simply-supported') {
        // Shear & Moment
        vx = RA - q * x - (pastA ? P : 0);
        mx = RA * x - 0.5 * q * x * x - P * xmA - (pastA ? M0 : 0);

        // Deflection (upward positive)
        let wP = 0;
        if (x <= a) {
          wP = -(P * bSpan * x * (L * L - bSpan * bSpan - x * x)) / (6 * EI * L);
        } else {
          const lx = L - x;
          wP = -(P * a * lx * (L * L - a * a - lx * lx)) / (6 * EI * L);
        }
        const wQ = -(q * x * (L * L * L - 2 * L * x * x + x * x * x)) / (24 * EI);
        const c1M = (M0 / (6 * L)) * (3 * bSpan * bSpan - L * L);
        const wM = ((M0 / (6 * L)) * x * x * x - 0.5 * M0 * xmA * xmA + c1M * x) / EI;
        wx = wP + wQ + wM;
      } else if (bc === 'cantilever') {
        vx = (x <= a ? P : 0) + q * (L - x);
        mx = -(x <= a ? P * (a - x) : 0) - 0.5 * q * Math.pow(L - x, 2) - (x <= a ? M0 : 0);

        const wP = x <= a
          ? -(P * x * x * (3 * a - x)) / (6 * EI)
          : -(P * a * a * (3 * x - a)) / (6 * EI);
        const wQ = -(q * x * x * (6 * L * L - 4 * L * x + x * x)) / (24 * EI);
        const wM = x <= a
          ? -(M0 * x * x) / (2 * EI)
          : -(M0 * a * (2 * x - a)) / (2 * EI);
        wx = wP + wQ + wM;
      } else {
        // fixed-fixed
        vx = RA - q * x - (pastA ? P : 0);
        mx = MA + RA * x - 0.5 * q * x * x - P * xmA - (pastA ? M0 : 0);

        // Exact integration from x = 0 where w(0) = 0, w'(0) = 0
        wx = (
          0.5 * MA * x * x +
          (RA / 6) * x * x * x -
          (q / 24) * Math.pow(x, 4) -
          (P / 6) * Math.pow(xmA, 3) -
          0.5 * M0 * xmA * xmA
        ) / EI;
      }

      const sTop = (-mx * sec.c) / sec.I;
      const sBot = (mx * sec.c) / sec.I;
      const tau = (Math.abs(vx) * sec.Q) / (sec.I * sec.bWeb);

      w.push(wx);
      V.push(vx);
      M.push(mx);
      sigmaTop.push(sTop);
      sigmaBot.push(sBot);
      tauMax.push(tau);

      if (Math.abs(wx) > Math.abs(maxDefl)) {
        maxDefl = wx;
        maxDeflX = x;
      }
      maxBendStress = Math.max(maxBendStress, Math.abs(sTop));
      maxShearStress = Math.max(maxShearStress, tau);
      maxMoment = Math.max(maxMoment, Math.abs(mx));
      maxShear = Math.max(maxShear, Math.abs(vx));
    }

    const vonMisesMax = Math.max(maxBendStress, Math.sqrt(3) * maxShearStress);
    const safetyFactor = vonMisesMax > 1e-3 ? material.yieldStrength / vonMisesMax : Infinity;

    return {
      section: sec,
      reactions: { RA, RB, MA, MB },
      xs, w, V, M, sigmaTop, sigmaBot, tauMax,
      maxDefl,
      maxDeflAbs: Math.abs(maxDefl),
      maxDeflX,
      maxBendStress,
      maxShearStress,
      maxMoment,
      maxShear,
      safetyFactor
    };
  }

  function solveModal(params, material) {
    const { bc, L, b, h, t, sectionType } = params;
    const sec = computeSection(sectionType, b, h, t);
    const EI = material.E * sec.I;
    const rhoA = material.rho * sec.A;

    const lambdasByBC = {
      'simply-supported': [Math.PI, 2 * Math.PI, 3 * Math.PI, 4 * Math.PI],
      'cantilever': [1.87510407, 4.69409113, 7.85475744, 10.99554073],
      'fixed-fixed': [4.73004074, 7.85320462, 10.99560784, 14.13716549]
    };

    const lambdas = lambdasByBC[bc] || lambdasByBC['simply-supported'];
    const N = 120;
    const xs = [];
    for (let i = 0; i <= N; i++) xs.push((i / N) * L);

    const modes = lambdas.map((lam, idx) => {
      const freq = ((lam * lam) / (2 * Math.PI * L * L)) * Math.sqrt(EI / rhoA);
      const omega = 2 * Math.PI * freq;
      const period = freq > 0 ? 1 / freq : Infinity;

      const phi = [];
      const curv = [];
      let maxPhi = 0;

      if (bc === 'simply-supported') {
        for (let i = 0; i <= N; i++) {
          const xi = i / N;
          const val = Math.sin(lam * xi);
          const d2 = -lam * lam * val;
          phi.push(val);
          curv.push(d2);
          maxPhi = Math.max(maxPhi, Math.abs(val));
        }
      } else if (bc === 'cantilever') {
        const sig = (Math.sinh(lam) - Math.sin(lam)) / (Math.cosh(lam) + Math.cos(lam));
        for (let i = 0; i <= N; i++) {
          const z = lam * (i / N);
          const val = Math.cosh(z) - Math.cos(z) - sig * (Math.sinh(z) - Math.sin(z));
          const d2 = lam * lam * (Math.cosh(z) + Math.cos(z) - sig * (Math.sinh(z) + Math.sin(z)));
          phi.push(val);
          curv.push(d2);
          maxPhi = Math.max(maxPhi, Math.abs(val));
        }
      } else {
        // fixed-fixed
        const sig = (Math.cosh(lam) - Math.cos(lam)) / (Math.sinh(lam) - Math.sin(lam));
        for (let i = 0; i <= N; i++) {
          const z = lam * (i / N);
          const val = Math.cosh(z) - Math.cos(z) - sig * (Math.sinh(z) - Math.sin(z));
          const d2 = lam * lam * (Math.cosh(z) + Math.cos(z) - sig * (Math.sinh(z) + Math.sin(z)));
          phi.push(val);
          curv.push(d2);
          maxPhi = Math.max(maxPhi, Math.abs(val));
        }
      }

      const normPhi = phi.map(v => (maxPhi > 1e-12 ? v / maxPhi : 0));
      let maxCurv = 0;
      const normCurv = curv.map(v => {
        const nv = maxPhi > 1e-12 ? v / maxPhi : 0;
        maxCurv = Math.max(maxCurv, Math.abs(nv));
        return nv;
      });
      const relStress = normCurv.map(v => (maxCurv > 1e-12 ? v / maxCurv : 0));

      return {
        modeIndex: idx + 1,
        label: 'Mode ' + (idx + 1),
        lambda: lam,
        freq,
        omega,
        period,
        phi: normPhi,
        relStress
      };
    });

    return { xs, modes, section: sec };
  }

  return { computeSection, solveStatic, solveModal };
})();
