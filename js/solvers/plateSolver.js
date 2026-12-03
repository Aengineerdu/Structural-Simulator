// Kirchhoff-Love Thin Rectangular Plate Solver (SSSS Navier Series + CCCC Clamped Approximation)
window.StructSim = window.StructSim || {};

window.StructSim.PlateSolver = (function () {
  // Normalized clamped-clamped beam eigenfunction X_m(xi) on [0, 1] and its second derivative X_m''(xi)
  const CLAMPED_LAMBDAS = [4.73004074, 7.85320462, 10.99560784, 14.13716549];

  function clampedBeamPhi(modeIdx, xi) {
    const lam = CLAMPED_LAMBDAS[modeIdx];
    const sig = (Math.cosh(lam) - Math.cos(lam)) / (Math.sinh(lam) - Math.sin(lam));
    const z = lam * xi;
    const val = Math.cosh(z) - Math.cos(z) - sig * (Math.sinh(z) - Math.sin(z));
    const d2 = lam * lam * (Math.cosh(z) + Math.cos(z) - sig * (Math.sinh(z) + Math.sin(z)));
    return { val, d2 };
  }

  function computeRigidity(material, t) {
    return (material.E * Math.pow(t, 3)) / (12 * (1 - material.nu * material.nu));
  }

  function solveStatic(params, material) {
    const {
      bc,       // 'ssss' | 'cccc'
      a, b, t,  // m
      loadType, // 'uniform' | 'point'
      q,        // Pa (N/m^2)
      P         // N (central point load)
    } = params;

    const D = computeRigidity(material, t);
    const nu = material.nu;
    const nx = 22;
    const ny = 22;

    const gridW = [];
    const gridVM = [];
    const gridSx = [];
    const gridSy = [];

    let maxDefl = 0;
    let maxVM = 0;
    let maxSx = 0;
    let maxSy = 0;

    if (bc === 'ssss') {
      // Exact Navier Double-Sine Series (odd harmonics m, n = 1, 3, 5, 7, 9)
      const terms = [];
      const maxHarm = loadType === 'point' ? 11 : 9;
      for (let m = 1; m <= maxHarm; m += 2) {
        for (let n = 1; n <= maxHarm; n += 2) {
          let qmn = 0;
          if (loadType === 'uniform') {
            qmn = (16 * q) / (Math.PI * Math.PI * m * n);
          } else {
            // Central point load P at (a/2, b/2) with small patch smoothing for finite stress
            const signM = ((m - 1) / 2) % 2 === 0 ? 1 : -1;
            const signN = ((n - 1) / 2) % 2 === 0 ? 1 : -1;
            const patch = 0.08;
            const sm = Math.sin(m * Math.PI * patch) / (m * Math.PI * patch);
            const sn = Math.sin(n * Math.PI * patch) / (n * Math.PI * patch);
            qmn = ((4 * P) / (a * b)) * signM * signN * sm * sn;
          }
          const km = (m * Math.PI) / a;
          const kn = (n * Math.PI) / b;
          const denom = D * Math.pow(km * km + kn * kn, 2);
          terms.push({ m, n, km, kn, amn: qmn / denom });
        }
      }

      for (let j = 0; j <= ny; j++) {
        const y = (j / ny) * b;
        const rowW = [], rowVM = [], rowSx = [], rowSy = [];
        for (let i = 0; i <= nx; i++) {
          const x = (i / nx) * a;
          let w = 0, wxx = 0, wyy = 0, wxy = 0;
          for (let k = 0; k < terms.length; k++) {
            const tm = terms[k];
            const sx = Math.sin(tm.km * x);
            const sy = Math.sin(tm.kn * y);
            const cx = Math.cos(tm.km * x);
            const cy = Math.cos(tm.kn * y);
            w += tm.amn * sx * sy;
            wxx -= tm.amn * tm.km * tm.km * sx * sy;
            wyy -= tm.amn * tm.kn * tm.kn * sx * sy;
            wxy += tm.amn * tm.km * tm.kn * cx * cy;
          }
          // Downward load -> negative z deflection
          const wSigned = -w;
          const Mx = -D * (wxx + nu * wyy);
          const My = -D * (wyy + nu * wxx);
          const Mxy = -D * (1 - nu) * wxy;

          const sigX = (6 * Mx) / (t * t);
          const sigY = (6 * My) / (t * t);
          const tauXY = (6 * Mxy) / (t * t);
          const vm = Math.sqrt(sigX * sigX - sigX * sigY + sigY * sigY + 3 * tauXY * tauXY);

          rowW.push(wSigned);
          rowVM.push(vm);
          rowSx.push(sigX);
          rowSy.push(sigY);

          if (Math.abs(wSigned) > Math.abs(maxDefl)) maxDefl = wSigned;
          maxVM = Math.max(maxVM, vm);
          maxSx = Math.max(maxSx, Math.abs(sigX));
          maxSy = Math.max(maxSy, Math.abs(sigY));
        }
        gridW.push(rowW);
        gridVM.push(rowVM);
        gridSx.push(rowSx);
        gridSy.push(rowSy);
      }
    } else {
      // CCCC Clamped Rectangular Plate: 1-term & 2-term Rayleigh-Ritz using (1 - cos(2*pi*x/a)) basis
      // Exact variational energy for w(x,y) = C * sin^2(pi*x/a) * sin^2(pi*y/b)
      // Integrals on [0,1]: int(s^2)=1/2, int(s^4)=3/8, int((s^2)')^2 = pi^2/2, int((s^2)'')^2 = 2*pi^4
      const invA4 = 1 / Math.pow(a, 4);
      const invB4 = 1 / Math.pow(b, 4);
      const invA2B2 = 1 / (a * a * b * b);
      // Strain energy U = (D*a*b/2) * C^2 * pi^4 * [ (3/4)/a^4 + (3/4)/b^4 + (1/2)/(a^2 b^2) ]
      const stiffCoeff = D * a * b * Math.pow(Math.PI, 4) * (0.75 * invA4 + 0.75 * invB4 + 0.5 * invA2B2);
      // External work W_ext: for uniform q -> q * a * b * (1/4) * C; for central point load P -> P * 1 * C
      const forceCoeff = loadType === 'uniform' ? 0.25 * q * a * b : P;
      const C = forceCoeff / stiffCoeff;

      for (let j = 0; j <= ny; j++) {
        const eta = j / ny;
        const sY = Math.sin(Math.PI * eta);
        const fY = sY * sY;
        const fY_d = (Math.PI / b) * Math.sin(2 * Math.PI * eta);
        const fY_dd = (2 * Math.PI * Math.PI / (b * b)) * Math.cos(2 * Math.PI * eta);

        const rowW = [], rowVM = [], rowSx = [], rowSy = [];
        for (let i = 0; i <= nx; i++) {
          const xi = i / nx;
          const sX = Math.sin(Math.PI * xi);
          const fX = sX * sX;
          const fX_d = (Math.PI / a) * Math.sin(2 * Math.PI * xi);
          const fX_dd = (2 * Math.PI * Math.PI / (a * a)) * Math.cos(2 * Math.PI * xi);

          const wSigned = -C * fX * fY;
          const wxx = C * fX_dd * fY;
          const wyy = C * fX * fY_dd;
          const wxy = C * fX_d * fY_d;

          const Mx = -D * (wxx + nu * wyy);
          const My = -D * (wyy + nu * wxx);
          const Mxy = -D * (1 - nu) * wxy;

          const sigX = (6 * Mx) / (t * t);
          const sigY = (6 * My) / (t * t);
          const tauXY = (6 * Mxy) / (t * t);
          const vm = Math.sqrt(sigX * sigX - sigX * sigY + sigY * sigY + 3 * tauXY * tauXY);

          rowW.push(wSigned);
          rowVM.push(vm);
          rowSx.push(sigX);
          rowSy.push(sigY);

          if (Math.abs(wSigned) > Math.abs(maxDefl)) maxDefl = wSigned;
          maxVM = Math.max(maxVM, vm);
          maxSx = Math.max(maxSx, Math.abs(sigX));
          maxSy = Math.max(maxSy, Math.abs(sigY));
        }
        gridW.push(rowW);
        gridVM.push(rowVM);
        gridSx.push(rowSx);
        gridSy.push(rowSy);
      }
    }

    const safetyFactor = maxVM > 1e-3 ? material.yieldStrength / maxVM : Infinity;

    return {
      nx, ny, a, b, t, D,
      gridW, gridVM, gridSx, gridSy,
      maxDefl,
      maxDeflAbs: Math.abs(maxDefl),
      maxVM,
      maxSx,
      maxSy,
      safetyFactor
    };
  }

  function solveModal(params, material) {
    const { bc, a, b, t } = params;
    const D = computeRigidity(material, t);
    const nx = 22;
    const ny = 22;

    const modePairs = [
      { m: 1, n: 1 },
      { m: 2, n: 1 },
      { m: 1, n: 2 },
      { m: 2, n: 2 }
    ];

    const modes = modePairs.map(({ m, n }, idx) => {
      let freq = 0;
      if (bc === 'ssss') {
        freq = (Math.PI / 2) * (Math.pow(m / a, 2) + Math.pow(n / b, 2)) * Math.sqrt(D / (material.rho * t));
      } else {
        // Warburton / Rayleigh formula for CCCC rectangular plate
        const Gx = m === 1 ? 1.506 : m + 0.5;
        const Gy = n === 1 ? 1.506 : n + 0.5;
        const Hx = m === 1 ? 1.248 : (m + 0.5) * (m + 0.5) * (1 - 2 / ((m + 0.5) * Math.PI));
        const Hy = n === 1 ? 1.248 : (n + 0.5) * (n + 0.5) * (1 - 2 / ((n + 0.5) * Math.PI));
        const lam2 = Math.PI * Math.PI * Math.sqrt(
          Math.pow(Gx / a, 4) + Math.pow(Gy / b, 4) + (2 * Hx * Hy) / (a * a * b * b)
        );
        freq = (lam2 / (2 * Math.PI)) * Math.sqrt(D / (material.rho * t));
      }

      const gridPhi = [];
      const gridStress = [];
      let maxPhi = 0;
      let maxStress = 0;

      for (let j = 0; j <= ny; j++) {
        const eta = j / ny;
        const rowPhi = [];
        const rowStr = [];
        for (let i = 0; i <= nx; i++) {
          const xi = i / nx;
          let phiVal = 0;
          let curvMag = 0;
          if (bc === 'ssss') {
            const sx = Math.sin(m * Math.PI * xi);
            const sy = Math.sin(n * Math.PI * eta);
            phiVal = sx * sy;
            curvMag = Math.abs(phiVal) * (Math.pow(m / a, 2) + Math.pow(n / b, 2));
          } else {
            const bx = clampedBeamPhi(m - 1, xi);
            const by = clampedBeamPhi(n - 1, eta);
            phiVal = bx.val * by.val;
            curvMag = Math.abs(bx.d2 * by.val / (a * a) + bx.val * by.d2 / (b * b));
          }
          rowPhi.push(phiVal);
          rowStr.push(curvMag);
          maxPhi = Math.max(maxPhi, Math.abs(phiVal));
          maxStress = Math.max(maxStress, curvMag);
        }
        gridPhi.push(rowPhi);
        gridStress.push(rowStr);
      }

      for (let j = 0; j <= ny; j++) {
        for (let i = 0; i <= nx; i++) {
          gridPhi[j][i] = maxPhi > 1e-12 ? gridPhi[j][i] / maxPhi : 0;
          gridStress[j][i] = maxStress > 1e-12 ? gridStress[j][i] / maxStress : 0;
        }
      }

      return {
        modeIndex: idx + 1,
        label: `Mode (${m},${n})`,
        m, n,
        freq,
        omega: 2 * Math.PI * freq,
        period: freq > 0 ? 1 / freq : Infinity,
        gridPhi,
        gridStress
      };
    });

    // Sort by frequency ascending
    modes.sort((p, q) => p.freq - q.freq);
    modes.forEach((md, idx) => { md.modeIndex = idx + 1; });

    return { nx, ny, a, b, t, D, modes };
  }

  return { computeRigidity, solveStatic, solveModal };
})();
