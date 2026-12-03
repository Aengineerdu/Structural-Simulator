// 2D & 3D Direct Stiffness Method (DSM) Truss Solver + Generalized Eigenvalue Modal Analysis
window.StructSim = window.StructSim || {};

window.StructSim.TrussSolver = (function () {
  function generateGeometry(params) {
    const { topology, span, height, width, bays } = params;
    const nodes = [];
    const members = [];
    const supports = []; // { node, fx, fy, fz } (true = constrained)
    const loadNodes = [];

    const N = Math.max(2, Math.min(8, Math.round(bays)));
    const dx = span / N;

    if (topology === 'pratt' || topology === 'warren') {
      const is3D = false;
      if (topology === 'pratt') {
        // Bottom chord nodes 0..N, Top chord nodes (N+1)..(2N-1) (for trapezoid/pitched or flat)
        // Flat Pratt truss: bottom 0..N, top (N+1)..(2N+1)
        for (let i = 0; i <= N; i++) {
          nodes.push({ x: i * dx, y: 0, z: 0 });
        }
        for (let i = 0; i <= N; i++) {
          nodes.push({ x: i * dx, y: height, z: 0 });
        }
        const topOff = N + 1;
        // Bottom & top chords
        for (let i = 0; i < N; i++) {
          members.push([i, i + 1]);
          members.push([topOff + i, topOff + i + 1]);
        }
        // Verticals
        for (let i = 0; i <= N; i++) {
          members.push([i, topOff + i]);
        }
        // Pratt diagonals: slope down toward center (tension under gravity)
        const mid = N / 2;
        for (let i = 0; i < N; i++) {
          if (i + 0.5 < mid) {
            members.push([topOff + i, i + 1]);
          } else {
            members.push([i, topOff + i + 1]);
          }
        }
        supports.push({ node: 0, fx: true, fy: true, fz: true });
        supports.push({ node: N, fx: false, fy: true, fz: true });
        for (let i = 1; i < N; i++) loadNodes.push(i);
      } else {
        // Warren truss: bottom 0..N, top (N+1)..(2N) shifted by dx/2
        for (let i = 0; i <= N; i++) {
          nodes.push({ x: i * dx, y: 0, z: 0 });
        }
        for (let i = 0; i < N; i++) {
          nodes.push({ x: (i + 0.5) * dx, y: height, z: 0 });
        }
        const topOff = N + 1;
        for (let i = 0; i < N; i++) {
          members.push([i, i + 1]);
          members.push([i, topOff + i]);
          members.push([i + 1, topOff + i]);
        }
        for (let i = 0; i < N - 1; i++) {
          members.push([topOff + i, topOff + i + 1]);
        }
        supports.push({ node: 0, fx: true, fy: true, fz: true });
        supports.push({ node: N, fx: false, fy: true, fz: true });
        for (let i = 1; i < N; i++) loadNodes.push(i);
      }
      return { nodes, members, supports, loadNodes, is3D };
    }

    // 3D Space Truss (Triangular-section 3D Warren Bridge / Boom Truss)
    // Two bottom chords at z = -width/2 and z = +width/2 (0..N and N+1..2N+1)
    // One top ridge chord at z = 0, y = height shifted by dx/2 (2N+2..3N+1)
    const halfW = width / 2;
    const b1Off = 0;
    const b2Off = N + 1;
    const topOff = 2 * (N + 1);

    for (let i = 0; i <= N; i++) {
      nodes.push({ x: i * dx, y: 0, z: -halfW });
    }
    for (let i = 0; i <= N; i++) {
      nodes.push({ x: i * dx, y: 0, z: halfW });
    }
    for (let i = 0; i < N; i++) {
      nodes.push({ x: (i + 0.5) * dx, y: height, z: 0 });
    }

    // Bottom longitudinal chords + cross ties + bottom X-bracing (single diagonal per bay for stability)
    for (let i = 0; i < N; i++) {
      members.push([b1Off + i, b1Off + i + 1]);
      members.push([b2Off + i, b2Off + i + 1]);
      members.push([b1Off + i, b2Off + i + 1]); // horizontal wind bracing
    }
    for (let i = 0; i <= N; i++) {
      members.push([b1Off + i, b2Off + i]);
    }
    // Top ridge chord
    for (let i = 0; i < N - 1; i++) {
      members.push([topOff + i, topOff + i + 1]);
    }
    // Tetrahedral web diagonals connecting top ridge to both bottom chords
    for (let i = 0; i < N; i++) {
      const tNode = topOff + i;
      members.push([b1Off + i, tNode]);
      members.push([b1Off + i + 1, tNode]);
      members.push([b2Off + i, tNode]);
      members.push([b2Off + i + 1, tNode]);
    }

    // Statically determinate 3D supports at ends
    supports.push({ node: b1Off, fx: true, fy: true, fz: true });       // Pin
    supports.push({ node: b2Off, fx: true, fy: true, fz: false });      // Guided pin
    supports.push({ node: b1Off + N, fx: false, fy: true, fz: true });  // Roller X
    supports.push({ node: b2Off + N, fx: false, fy: true, fz: false }); // Roller X,Z

    for (let i = 1; i < N; i++) {
      loadNodes.push(b1Off + i);
      loadNodes.push(b2Off + i);
    }

    return { nodes, members, supports, loadNodes, is3D: true };
  }

  function solveLinearSystem(A, b) {
    const n = b.length;
    const M = A.map((row, i) => row.concat([b[i]]));

    for (let col = 0; col < n; col++) {
      let maxRow = col;
      let maxVal = Math.abs(M[col][col]);
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > maxVal) {
          maxVal = Math.abs(M[r][col]);
          maxRow = r;
        }
      }
      if (maxVal < 1e-14) continue;
      if (maxRow !== col) {
        const tmp = M[col];
        M[col] = M[maxRow];
        M[maxRow] = tmp;
      }
      const pivot = M[col][col];
      for (let r = col + 1; r < n; r++) {
        const factor = M[r][col] / pivot;
        if (Math.abs(factor) < 1e-16) continue;
        for (let c = col; c <= n; c++) {
          M[r][c] -= factor * M[col][c];
        }
      }
    }

    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = M[i][n];
      for (let j = i + 1; j < n; j++) {
        sum -= M[i][j] * x[j];
      }
      x[i] = Math.abs(M[i][i]) > 1e-14 ? sum / M[i][i] : 0;
    }
    return x;
  }

  // Jacobi symmetric eigenvalue solver for small dense matrices (n <= 60)
  function jacobiEigen(matrix) {
    const n = matrix.length;
    const A = matrix.map(row => row.slice());
    const V = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
    );

    const maxIter = Math.min(2500, n * n * 18);
    for (let iter = 0; iter < maxIter; iter++) {
      let p = 0, q = 1, maxOff = 0;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const val = Math.abs(A[i][j]);
          if (val > maxOff) {
            maxOff = val;
            p = i;
            q = j;
          }
        }
      }
      if (maxOff < 1e-10) break;

      const app = A[p][p];
      const aqq = A[q][q];
      const apq = A[p][q];
      const tau = (aqq - app) / (2 * apq);
      const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
      const c = 1 / Math.sqrt(1 + t * t);
      const s = t * c;

      for (let i = 0; i < n; i++) {
        if (i !== p && i !== q) {
          const aip = A[i][p];
          const aiq = A[i][q];
          A[i][p] = A[p][i] = c * aip - s * aiq;
          A[i][q] = A[q][i] = s * aip + c * aiq;
        }
      }
      A[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
      A[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
      A[p][q] = A[q][p] = 0;

      for (let i = 0; i < n; i++) {
        const vip = V[i][p];
        const viq = V[i][q];
        V[i][p] = c * vip - s * viq;
        V[i][q] = s * vip + c * viq;
      }
    }

    const pairs = [];
    for (let i = 0; i < n; i++) {
      const vec = [];
      for (let r = 0; r < n; r++) vec.push(V[r][i]);
      pairs.push({ val: A[i][i], vec });
    }
    pairs.sort((a, b) => a.val - b.val);
    return pairs;
  }

  function solve(params, material) {
    const geom = generateGeometry(params);
    const { nodes, members, supports, loadNodes, is3D } = geom;
    const dofPerNode = is3D ? 3 : 2;
    const totalDof = nodes.length * dofPerNode;

    // Member cross-section: hollow circular tube (outer diameter d, wall thickness t)
    const dOut = params.memberDia;
    const tWall = Math.min(params.memberThick, dOut * 0.45);
    const dIn = Math.max(0, dOut - 2 * tWall);
    const A = (Math.PI / 4) * (dOut * dOut - dIn * dIn);

    // Assemble global stiffness matrix K and lumped mass diagonal M
    const K = Array.from({ length: totalDof }, () => new Array(totalDof).fill(0));
    const Mdiag = new Array(totalDof).fill(0);
    const memberInfo = [];

    for (let e = 0; e < members.length; e++) {
      const [i, j] = members[e];
      const ni = nodes[i], nj = nodes[j];
      const dx = nj.x - ni.x;
      const dy = nj.y - ni.y;
      const dz = is3D ? nj.z - ni.z : 0;
      const L = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const cx = dx / L, cy = dy / L, cz = dz / L;
      const k = (material.E * A) / L;

      const dir = is3D ? [cx, cy, cz] : [cx, cy];
      const dofs = [];
      for (let d = 0; d < dofPerNode; d++) dofs.push(i * dofPerNode + d);
      for (let d = 0; d < dofPerNode; d++) dofs.push(j * dofPerNode + d);

      const signVec = dir.concat(dir.map(v => -v));
      for (let r = 0; r < signVec.length; r++) {
        for (let c = 0; c < signVec.length; c++) {
          K[dofs[r]][dofs[c]] += k * signVec[r] * signVec[c];
        }
      }

      // Lumped mass: half of member mass to each end node
      const halfMass = 0.5 * material.rho * A * L;
      for (let d = 0; d < dofPerNode; d++) {
        Mdiag[i * dofPerNode + d] += halfMass;
        Mdiag[j * dofPerNode + d] += halfMass;
      }

      memberInfo.push({ i, j, L, cx, cy, cz });
    }

    // Build constrained DOF set
    const fixedDof = new Array(totalDof).fill(false);
    supports.forEach(s => {
      if (s.fx) fixedDof[s.node * dofPerNode + 0] = true;
      if (s.fy) fixedDof[s.node * dofPerNode + 1] = true;
      if (is3D && s.fz) fixedDof[s.node * dofPerNode + 2] = true;
    });

    const freeDofs = [];
    for (let d = 0; d < totalDof; d++) {
      if (!fixedDof[d]) freeDofs.push(d);
    }

    // Build load vector F (downward vertical loads in -Y): superpose UDL + 1..n point loads
    const F = new Array(totalDof).fill(0);

    // 1. Uniformly distributed load w (N/m) along the truss span, tributary to interior bottom panel nodes
    const udl = params.udl || 0;
    if (Math.abs(udl) > 1e-6 && loadNodes.length > 0) {
      const totalUDL = udl * params.span;
      const pEach = totalUDL / loadNodes.length;
      loadNodes.forEach(idx => {
        F[idx * dofPerNode + 1] -= pEach;
      });
    }

    // 2. Superpose 1..n point loads at specified x/L locations (snapped to nearest interior bottom chord node(s))
    const pointLoads = Array.isArray(params.pointLoads)
      ? params.pointLoads
      : (params.loadP ? [{ P: params.loadP, posFrac: 0.5 }] : []);

    for (const ld of pointLoads) {
      if (!ld.P || loadNodes.length === 0) continue;
      const targetX = ld.posFrac * params.span;
      let bestDist = Infinity;
      loadNodes.forEach(idx => {
        bestDist = Math.min(bestDist, Math.abs(nodes[idx].x - targetX));
      });
      const nearNodes = loadNodes.filter(idx => Math.abs(nodes[idx].x - targetX) <= bestDist + 1e-5);
      const pEach = nearNodes.length > 0 ? ld.P / nearNodes.length : 0;
      nearNodes.forEach(idx => {
        F[idx * dofPerNode + 1] -= pEach;
      });
    }

    // Reduced static system K_ff * u_f = F_f
    const nf = freeDofs.length;
    const Kff = Array.from({ length: nf }, (_, r) =>
      Array.from({ length: nf }, (_, c) => K[freeDofs[r]][freeDofs[c]])
    );
    const Ff = freeDofs.map(d => F[d]);
    const uf = solveLinearSystem(Kff, Ff);

    const u = new Array(totalDof).fill(0);
    for (let r = 0; r < nf; r++) u[freeDofs[r]] = uf[r];

    // Reactions R = K * u - F
    const R = new Array(totalDof).fill(0);
    for (let r = 0; r < totalDof; r++) {
      let sum = 0;
      for (let c = 0; c < totalDof; c++) sum += K[r][c] * u[c];
      R[r] = sum - F[r];
    }

    // Node displacements & max deflection
    const displacements = [];
    let maxDeflAbs = 0;
    for (let n = 0; n < nodes.length; n++) {
      const ux = u[n * dofPerNode + 0];
      const uy = u[n * dofPerNode + 1];
      const uz = is3D ? u[n * dofPerNode + 2] : 0;
      const mag = Math.sqrt(ux * ux + uy * uy + uz * uz);
      if (mag > maxDeflAbs) maxDeflAbs = mag;
      displacements.push({ ux, uy, uz, mag });
    }

    // Member forces & axial stresses
    let maxTension = 0;
    let maxCompression = 0;
    let maxAbsStress = 0;
    const memberResults = memberInfo.map((m, idx) => {
      const di = displacements[m.i];
      const dj = displacements[m.j];
      const deltaL = (dj.ux - di.ux) * m.cx + (dj.uy - di.uy) * m.cy + (dj.uz - di.uz) * m.cz;
      const strain = deltaL / m.L;
      const stress = material.E * strain; // + tension, - compression
      const force = stress * A;
      if (stress > maxTension) maxTension = stress;
      if (stress < maxCompression) maxCompression = stress;
      if (Math.abs(stress) > maxAbsStress) maxAbsStress = Math.abs(stress);
      return { index: idx + 1, ...m, force, stress, strain };
    });

    const safetyFactor = maxAbsStress > 1e-3 ? material.yieldStrength / maxAbsStress : Infinity;

    // Modal Analysis: Mass-normalized matrix H = M^-1/2 * K_ff * M^-1/2
    const invSqrtM = freeDofs.map(d => 1 / Math.sqrt(Math.max(1e-9, Mdiag[d])));
    const H = Array.from({ length: nf }, (_, r) =>
      Array.from({ length: nf }, (_, c) => Kff[r][c] * invSqrtM[r] * invSqrtM[c])
    );
    const eigenPairs = jacobiEigen(H);
    const positiveModes = eigenPairs.filter(ep => ep.val > 1e-4).slice(0, 4);

    const modes = positiveModes.map((ep, idx) => {
      const omega = Math.sqrt(ep.val);
      const freq = omega / (2 * Math.PI);
      const period = freq > 0 ? 1 / freq : Infinity;

      const fullPhi = new Array(totalDof).fill(0);
      let maxComp = 0;
      for (let r = 0; r < nf; r++) {
        const val = ep.vec[r] * invSqrtM[r];
        fullPhi[freeDofs[r]] = val;
        maxComp = Math.max(maxComp, Math.abs(val));
      }
      const nodeModes = [];
      for (let n = 0; n < nodes.length; n++) {
        const ux = maxComp > 1e-12 ? fullPhi[n * dofPerNode + 0] / maxComp : 0;
        const uy = maxComp > 1e-12 ? fullPhi[n * dofPerNode + 1] / maxComp : 0;
        const uz = is3D && maxComp > 1e-12 ? fullPhi[n * dofPerNode + 2] / maxComp : 0;
        nodeModes.push({ ux, uy, uz });
      }

      // Relative modal axial stress per member
      let maxRelS = 0;
      const rawRelS = memberInfo.map(m => {
        const di = nodeModes[m.i];
        const dj = nodeModes[m.j];
        const dL = (dj.ux - di.ux) * m.cx + (dj.uy - di.uy) * m.cy + (dj.uz - di.uz) * m.cz;
        const rel = dL / m.L;
        maxRelS = Math.max(maxRelS, Math.abs(rel));
        return rel;
      });
      const memberRelStress = rawRelS.map(v => (maxRelS > 1e-12 ? v / maxRelS : 0));

      return {
        modeIndex: idx + 1,
        label: 'Mode ' + (idx + 1),
        freq,
        omega,
        period,
        nodeModes,
        memberRelStress
      };
    });

    // Summarize support reactions
    const supportReactions = supports.map(s => ({
      node: s.node,
      Rx: R[s.node * dofPerNode + 0],
      Ry: R[s.node * dofPerNode + 1],
      Rz: is3D ? R[s.node * dofPerNode + 2] : 0
    }));

    return {
      is3D,
      nodes,
      members: memberResults,
      supports,
      supportReactions,
      loads: F,
      dofPerNode,
      displacements,
      memberArea: A,
      maxDeflAbs,
      maxTension,
      maxCompression,
      maxAbsStress,
      safetyFactor,
      modes
    };
  }

  return { solve };
})();
