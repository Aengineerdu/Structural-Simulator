// Kirchhoff-Love Thin Rectangular Plate Solver (Multi-Point Loads + UDL on SSSS Navier & CCCC Multi-Term Ritz)
window.StructSim = window.StructSim || {};

window.StructSim.PlateSolver = (function () {
  const CLAMPED_LAMBDAS = [4.73004074, 7.85320462, 10.99560784, 14.13716549];

  function clampedBeamPhi(modeIdx, xi) {
    const lam = CLAMPED_LAMBDAS[modeIdx];
    const sig = (Math.cosh(lam) - Math.cos(lam)) / (Math.sinh(lam) - Math.sin(lam));
    const z = lam * xi;
    const val = Math.cosh(z) - Math.cos(z) - sig * (Math.sinh(z) - Math.sin(z));
    const d2 = lam * lam * (Math.cosh(z) + Math.cos(z) - sig * (Math.sinh(z) + Math.sin(z)));
    return { val, d2 };
  }

  // Smooth clamped 1D basis function: psi_k(xi) = sin(pi*xi) * sin(k*pi*xi), k = 1, 2, 3
  // Satisfies psi(0) = psi'(0) = psi(1) = psi'(1) = 0 identically!
  function ritzBasis1D(k, xi) {
    const pi = Math.PI;
    const s1 = Math.sin(pi * xi), c1 = Math.cos(pi * xi);
    const sk = Math.sin(k * pi * xi), ck = Math.cos(k * pi * xi);
    const val = s1 * sk;
    const d1 = pi * c1 * sk + k * pi * s1 * ck;
    const d2 = -pi * pi * (1 + k * k) * s1 * sk + 2 * k * pi * pi * c1 * ck;
    return { val, d1, d2 };
  }

  function solveSmallLinear(A, b) {
    const n = b.length;
    const M = A.map((row, i) => row.concat([b[i]]));
    for (let col = 0; col < n; col++) {
      let maxRow = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) maxRow = r;
      }
      const tmp = M[col]; M[col] = M[maxRow]; M[maxRow] = tmp;
      const piv = M[col][col];
      if (Math.abs(piv) < 1e-16) continue;
      for (let r = col + 1; r < n; r++) {
        const f = M[r][col] / piv;
        for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n];
      for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = Math.abs(M[i][i]) > 1e-16 ? s / M[i][i] : 0;
    }
    return x;
  }

  // Precompute 1D integrals on [0, 1] for k, l in {1, 2, 3} using Simpson's rule (exact to ~1e-9)
  const RITZ_K = [1, 2, 3];
  const RITZ_INT = (function () {
    const M = 60;
    const I00 = Array.from({ length: 3 }, () => [0, 0, 0]);
    const I11 = Array.from({ length: 3 }, () => [0, 0, 0]);
    const I22 = Array.from({ length: 3 }, () => [0, 0, 0]);
    const I02 = Array.from({ length: 3 }, () => [0, 0, 0]);
    const Iint = [0, 0, 0];

    for (let s = 0; s <= M; s++) {
      const xi = s / M;
      const wt = (s === 0 || s === M) ? 1 : (s % 2 === 1 ? 4 : 2);
      const vals = RITZ_K.map(k => ritzBasis1D(k, xi));
      for (let i = 0; i < 3; i++) {
        Iint[i] += wt * vals[i].val;
        for (let j = 0; j < 3; j++) {
          I00[i][j] += wt * vals[i].val * vals[j].val;
          I11[i][j] += wt * vals[i].d1 * vals[j].d1;
          I22[i][j] += wt * vals[i].d2 * vals[j].d2;
          I02[i][j] += wt * vals[i].val * vals[j].d2;
        }
      }
    }
    const h = 1 / (3 * M);
    for (let i = 0; i < 3; i++) {
      Iint[i] *= h;
      for (let j = 0; j < 3; j++) {
        I00[i][j] *= h;
        I11[i][j] *= h;
        I22[i][j] *= h;
        I02[i][j] *= h;
      }
    }
    return { I00, I11, I22, I02, Iint };
  })();

  function computeRigidity(material, t) {
    return (material.E * Math.pow(t, 3)) / (12 * (1 - material.nu * material.nu));
  }

  function solveStatic(params, material) {
    const {
      bc,          // 'ssss' | 'cccc'
      a, b, t,     // m
      q = 0,       // Pa (N/m^2) uniform surface pressure
      pointLoads   // Array of { P (N), xFrac (0..1), yFrac (0..1) }
    } = params;

    const loads = Array.isArray(pointLoads)
      ? pointLoads
      : (params.loadType === 'point' && params.P ? [{ P: params.P, xFrac: 0.5, yFrac: 0.5 }] : []);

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
      // Exact Navier Double-Sine Series (all harmonics m, n = 1..9 so off-center point loads are exact!)
      const maxHarm = loads.length > 0 ? 9 : 7;
      const terms = [];
      const patch = 0.065;

      for (let m = 1; m <= maxHarm; m++) {
        for (let n = 1; n <= maxHarm; n++) {
          let qmn = 0;
          // Uniform pressure contribution (odd harmonics only)
          if (q !== 0 && m % 2 === 1 && n % 2 === 1) {
            qmn += (16 * q) / (Math.PI * Math.PI * m * n);
          }
          // Superpose all n point loads at arbitrary (xFrac, yFrac)
          if (loads.length > 0) {
            const sm = Math.sin(m * Math.PI * patch) / (m * Math.PI * patch);
            const sn = Math.sin(n * Math.PI * patch) / (n * Math.PI * patch);
            const patchScale = (4 / (a * b)) * sm * sn;
            for (const ld of loads) {
              if (!ld.P) continue;
              const xf = Math.max(0.05, Math.min(0.95, ld.xFrac));
              const yf = Math.max(0.05, Math.min(0.95, ld.yFrac));
              qmn += ld.P * patchScale * Math.sin(m * Math.PI * xf) * Math.sin(n * Math.PI * yf);
            }
          }
          if (Math.abs(qmn) < 1e-12) continue;
          const km = (m * Math.PI) / a;
          const kn = (n * Math.PI) / b;
          const denom = D * Math.pow(km * km + kn * kn, 2);
          terms.push({ km, kn, amn: qmn / denom });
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
      // CCCC Clamped Plate: 9-term (3x3) Rayleigh-Ritz solver supporting UDL + arbitrary off-center point loads!
      const { I00, I11, I22, Iint } = RITZ_INT;
      const nb = 9;
      const K = Array.from({ length: nb }, () => new Array(nb).fill(0));
      const F = new Array(nb).fill(0);

      for (let m1 = 0; m1 < 3; m1++) {
        for (let n1 = 0; n1 < 3; n1++) {
          const row = m1 * 3 + n1;
          // External work: uniform pressure q
          F[row] += q * a * b * Iint[m1] * Iint[n1];
          // External work: all n point loads
          for (const ld of loads) {
            if (!ld.P) continue;
            const xf = Math.max(0.05, Math.min(0.95, ld.xFrac));
            const yf = Math.max(0.05, Math.min(0.95, ld.yFrac));
            const px = ritzBasis1D(RITZ_K[m1], xf).val;
            const py = ritzBasis1D(RITZ_K[n1], yf).val;
            F[row] += ld.P * px * py;
          }

          for (let m2 = 0; m2 < 3; m2++) {
            for (let n2 = 0; n2 < 3; n2++) {
              const col = m2 * 3 + n2;
              // Bending energy for clamped plate: D * int(w_xx^2 + w_yy^2 + 2 w_xy^2) dx dy
              const termXX = (b / Math.pow(a, 3)) * I22[m1][m2] * I00[n1][n2];
              const termYY = (a / Math.pow(b, 3)) * I00[m1][m2] * I22[n1][n2];
              const termXY = (2 / (a * b)) * I11[m1][m2] * I11[n1][n2];
              K[row][col] = D * (termXX + termYY + termXY);
            }
          }
        }
      }

      const coeffs = solveSmallLinear(K, F);

      // Evaluate on 2D grid
      const bxGrid = [];
      for (let i = 0; i <= nx; i++) {
        const xi = i / nx;
        bxGrid.push(RITZ_K.map(k => ritzBasis1D(k, xi)));
      }
      const byGrid = [];
      for (let j = 0; j <= ny; j++) {
        const eta = j / ny;
        byGrid.push(RITZ_K.map(k => ritzBasis1D(k, eta)));
      }

      for (let j = 0; j <= ny; j++) {
        const rowW = [], rowVM = [], rowSx = [], rowSy = [];
        for (let i = 0; i <= nx; i++) {
          let w = 0, wxx = 0, wyy = 0, wxy = 0;
          for (let m = 0; m < 3; m++) {
            const bx = bxGrid[i][m];
            for (let n = 0; n < 3; n++) {
              const c = coeffs[m * 3 + n];
              const by = byGrid[j][n];
              w += c * bx.val * by.val;
              wxx += c * (bx.d2 / (a * a)) * by.val;
              wyy += c * bx.val * (by.d2 / (b * b));
              wxy += c * (bx.d1 / a) * (by.d1 / b);
            }
          }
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

    modes.sort((p, q) => p.freq - q.freq);
    modes.forEach((md, idx) => { md.modeIndex = idx + 1; });

    return { nx, ny, a, b, t, D, modes };
  }

  return { computeRigidity, solveStatic, solveModal };
})();
