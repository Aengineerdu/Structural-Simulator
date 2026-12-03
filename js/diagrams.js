// 2D Engineering Diagrams Renderer (V/M Diagrams, Stress Profiles, Member Forces, Modal Spectrum)
window.StructSim = window.StructSim || {};

window.StructSim.Diagrams = (function () {
  const U = window.StructSim.Units;

  function drawLinePlot(ctx, box, xs, ys, opts) {
    const { x, y, w, h } = box;
    const { title, unitLabel, color, fillColor, zeroCenter = true, xLabel = '' } = opts;

    // Frame
    ctx.save();
    ctx.fillStyle = '#0d1422';
    ctx.strokeStyle = '#253147';
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    const padL = 54, padR = 16, padT = 24, padB = 22;
    const pw = Math.max(40, w - padL - padR);
    const ph = Math.max(30, h - padT - padB);
    const px0 = x + padL, py0 = y + padT;

    // Title
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11.5px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 10, y + 15);

    let yMin = Infinity, yMax = -Infinity;
    for (let i = 0; i < ys.length; i++) {
      if (ys[i] < yMin) yMin = ys[i];
      if (ys[i] > yMax) yMax = ys[i];
    }
    if (zeroCenter) {
      const absMax = Math.max(Math.abs(yMin), Math.abs(yMax), 1e-9);
      yMin = -absMax * 1.15;
      yMax = absMax * 1.15;
    } else {
      yMin = Math.min(0, yMin);
      const span = Math.max(yMax - yMin, 1e-9);
      yMax += span * 0.15;
      if (yMin < 0) yMin -= span * 0.1;
    }

    const xMin = xs[0], xMax = xs[xs.length - 1] || 1;
    const mapX = v => px0 + ((v - xMin) / (xMax - xMin || 1)) * pw;
    const mapY = v => py0 + ph - ((v - yMin) / (yMax - yMin || 1)) * ph;
    const zeroY = mapY(0);

    // Zero baseline
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px0, zeroY);
    ctx.lineTo(px0 + pw, zeroY);
    ctx.stroke();

    // Shaded area
    ctx.beginPath();
    ctx.moveTo(mapX(xs[0]), zeroY);
    for (let i = 0; i < xs.length; i++) {
      ctx.lineTo(mapX(xs[i]), mapY(ys[i]));
    }
    ctx.lineTo(mapX(xs[xs.length - 1]), zeroY);
    ctx.closePath();
    ctx.fillStyle = fillColor || 'rgba(56, 189, 248, 0.18)';
    ctx.fill();

    // Curve
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) {
      const sx = mapX(xs[i]), sy = mapY(ys[i]);
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = color || '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Peak label
    let peakVal = 0;
    for (let i = 0; i < ys.length; i++) {
      if (Math.abs(ys[i]) > Math.abs(peakVal)) peakVal = ys[i];
    }
    ctx.fillStyle = color || '#38bdf8';
    ctx.font = '11px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`Peak: ${peakVal.toFixed(2)} ${unitLabel}`, x + w - 10, y + 15);

    // Y axis ticks
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(yMax.toFixed(1), px0 - 5, py0 + 8);
    ctx.fillText('0', px0 - 5, zeroY + 3);
    ctx.fillText(yMin.toFixed(1), px0 - 5, py0 + ph);

    if (xLabel) {
      ctx.textAlign = 'center';
      ctx.fillText(xLabel, px0 + pw / 2, y + h - 5);
    }
    ctx.restore();
  }

  function drawSectionStressProfile(ctx, box, state, beamStatic) {
    const { x, y, w, h } = box;
    ctx.save();
    ctx.fillStyle = '#0d1422';
    ctx.strokeStyle = '#253147';
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11.5px Segoe UI, sans-serif';
    ctx.fillText('Cross-Section & Peak Bending Stress σ(y) = -My/I', x + 10, y + 15);

    const cy = y + h * 0.56;
    const secH = Math.min(h * 0.58, 92);
    const secW = secH * Math.max(0.35, Math.min(1.1, state.beam.b / state.beam.h));
    const sx = x + w * 0.24;

    // Draw cross section shape
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    if (state.beam.sectionType === 'rect') {
      ctx.fillRect(sx - secW / 2, cy - secH / 2, secW, secH);
      ctx.strokeRect(sx - secW / 2, cy - secH / 2, secW, secH);
    } else if (state.beam.sectionType === 'box') {
      ctx.fillRect(sx - secW / 2, cy - secH / 2, secW, secH);
      ctx.strokeRect(sx - secW / 2, cy - secH / 2, secW, secH);
      const tPx = Math.max(5, Math.min(secW, secH) * 0.22);
      ctx.fillStyle = '#0d1422';
      ctx.fillRect(sx - secW / 2 + tPx, cy - secH / 2 + tPx, secW - 2 * tPx, secH - 2 * tPx);
      ctx.strokeRect(sx - secW / 2 + tPx, cy - secH / 2 + tPx, secW - 2 * tPx, secH - 2 * tPx);
    } else {
      // I-Beam
      const tf = Math.max(6, secH * 0.18);
      const tw = Math.max(6, secW * 0.22);
      ctx.beginPath();
      ctx.rect(sx - secW / 2, cy - secH / 2, secW, tf);
      ctx.rect(sx - secW / 2, cy + secH / 2 - tf, secW, tf);
      ctx.rect(sx - tw / 2, cy - secH / 2 + tf, tw, secH - 2 * tf);
      ctx.fill();
      ctx.stroke();
    }

    // Neutral axis line
    ctx.strokeStyle = 'rgba(148,163,184,0.5)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(sx - secW * 0.75, cy);
    ctx.lineTo(x + w * 0.90, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Linear bending stress bow-tie diagram
    const px = x + w * 0.64;
    const maxDx = Math.min(w * 0.18, 65);
    const sigVal = U.fromSI('stress', beamStatic.maxBendStress);

    ctx.strokeStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(px, cy - secH / 2 - 4);
    ctx.lineTo(px, cy + secH / 2 + 4);
    ctx.stroke();

    // Top triangle (Compression - blue)
    ctx.fillStyle = 'rgba(59, 130, 246, 0.35)';
    ctx.strokeStyle = '#3b82f6';
    ctx.beginPath();
    ctx.moveTo(px, cy);
    ctx.lineTo(px - maxDx, cy - secH / 2);
    ctx.lineTo(px, cy - secH / 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Bottom triangle (Tension - red)
    ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.strokeStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(px, cy);
    ctx.lineTo(px + maxDx, cy + secH / 2);
    ctx.lineTo(px, cy + secH / 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    ctx.font = '11px Consolas, monospace';
    ctx.fillStyle = '#93c5fd';
    ctx.textAlign = 'right';
    ctx.fillText(`-${sigVal.toFixed(1)} ${U.label('stress')} (C)`, px - maxDx - 4, cy - secH / 2 + 4);
    ctx.fillStyle = '#fca5a5';
    ctx.textAlign = 'left';
    ctx.fillText(`+${sigVal.toFixed(1)} ${U.label('stress')} (T)`, px + maxDx + 4, cy + secH / 2 + 4);
    ctx.restore();
  }

  function drawBarChart(ctx, box, items, opts) {
    const { x, y, w, h } = box;
    const { title, unitLabel, diverging = false, highlightIdx = -1 } = opts;

    ctx.save();
    ctx.fillStyle = '#0d1422';
    ctx.strokeStyle = '#253147';
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11.5px Segoe UI, sans-serif';
    ctx.fillText(title, x + 10, y + 16);

    const padL = 48, padR = 16, padT = 26, padB = 24;
    const pw = Math.max(40, w - padL - padR);
    const ph = Math.max(30, h - padT - padB);
    const px0 = x + padL, py0 = y + padT;

    if (!items.length) { ctx.restore(); return; }

    let maxAbs = 1e-6;
    items.forEach(it => { maxAbs = Math.max(maxAbs, Math.abs(it.value)); });
    const zeroY = diverging ? py0 + ph / 2 : py0 + ph;
    const scaleY = diverging ? (ph * 0.44) / maxAbs : (ph * 0.86) / maxAbs;

    // Baseline
    ctx.strokeStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(px0, zeroY);
    ctx.lineTo(px0 + pw, zeroY);
    ctx.stroke();

    const slot = pw / items.length;
    const barW = Math.max(4, Math.min(46, slot * 0.65));

    items.forEach((it, idx) => {
      const bx = px0 + idx * slot + (slot - barW) / 2;
      const bh = it.value * scaleY;
      const by = bh >= 0 ? zeroY - bh : zeroY;

      let fill = '#38bdf8';
      if (diverging) {
        fill = it.value >= 0 ? '#ef4444' : '#3b82f6';
      } else if (idx === highlightIdx) {
        fill = '#38bdf8';
      } else {
        fill = '#475569';
      }
      ctx.fillStyle = fill;
      ctx.fillRect(bx, by, barW, Math.max(1.5, Math.abs(bh)));

      // Labels
      if (items.length <= 16 || idx % 2 === 0) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(it.label, bx + barW / 2, y + h - 7);
      }
      if (!diverging && items.length <= 8) {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 10.5px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(it.value.toFixed(1) + ' ' + unitLabel, bx + barW / 2, by - 5);
      }
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(maxAbs.toFixed(1), px0 - 5, py0 + 8);
    if (diverging) {
      ctx.fillText('0', px0 - 5, zeroY + 3);
      ctx.fillText((-maxAbs).toFixed(1), px0 - 5, py0 + ph);
    } else {
      ctx.fillText('0', px0 - 5, zeroY);
    }
    ctx.restore();
  }

  function render(canvas, state, result) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width));
    const h = Math.max(80, Math.floor(rect.height));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!result) return;
    const pad = 8;
    const halfW = (w - pad * 3) / 2;
    const leftBox = { x: pad, y: pad, w: halfW, h: h - pad * 2 };
    const rightBox = { x: pad * 2 + halfW, y: pad, w: halfW, h: h - pad * 2 };
    const fullBox = { x: pad, y: pad, w: w - pad * 2, h: h - pad * 2 };

    // Modal frequency spectrum tab (common across all structures)
    if (state.diagTab === 'modal') {
      const modes = state.structure === 'truss' ? result.modes : result.modal.modes;
      const items = modes.map(m => ({ label: m.label, value: m.freq }));
      drawBarChart(ctx, fullBox, items, {
        title: 'Natural Frequencies (Undamped Free Vibration Spectrum)',
        unitLabel: 'Hz',
        diverging: false,
        highlightIdx: state.selectedMode
      });
      return;
    }

    if (state.structure === 'simply-supported' || state.structure === 'fixed-end') {
      const st = result.static;
      const xsDisp = st.xs.map(x => U.fromSI('length', x));
      if (state.diagTab === 'primary') {
        drawLinePlot(ctx, leftBox, xsDisp, st.V.map(v => U.fromSI('force', v)), {
          title: `Shear Force Diagram V(x) [${U.label('force')}]`,
          unitLabel: U.label('force'),
          color: '#38bdf8',
          fillColor: 'rgba(56, 189, 248, 0.16)'
        });
        drawLinePlot(ctx, rightBox, xsDisp, st.M.map(v => U.fromSI('moment', v)), {
          title: `Bending Moment Diagram M(x) [${U.label('moment')}]`,
          unitLabel: U.label('moment'),
          color: '#f97316',
          fillColor: 'rgba(249, 115, 22, 0.16)'
        });
      } else {
        drawLinePlot(ctx, leftBox, xsDisp, st.w.map(v => U.fromSI('deflection', v)), {
          title: `Elastic Deflection Curve w(x) [${U.label('deflection')}]`,
          unitLabel: U.label('deflection'),
          color: '#4ade80',
          fillColor: 'rgba(74, 222, 128, 0.16)'
        });
        drawSectionStressProfile(ctx, rightBox, state, st);
      }
    } else if (state.structure === 'plate') {
      const st = result.static;
      const midJ = Math.floor(st.ny / 2);
      const midI = Math.floor(st.nx / 2);
      const xs = [];
      for (let i = 0; i <= st.nx; i++) xs.push(U.fromSI('length', (i / st.nx) * st.a));
      const ys = [];
      for (let j = 0; j <= st.ny; j++) ys.push(U.fromSI('length', (j / st.ny) * st.b));

      if (state.diagTab === 'primary') {
        drawLinePlot(ctx, leftBox, xs, st.gridW[midJ].map(v => U.fromSI('deflection', v)), {
          title: `Centerline Deflection w(x, b/2) [${U.label('deflection')}]`,
          unitLabel: U.label('deflection'),
          color: '#4ade80',
          fillColor: 'rgba(74, 222, 128, 0.16)'
        });
        drawLinePlot(ctx, rightBox, xs, st.gridSx[midJ].map(v => U.fromSI('stress', v)), {
          title: `Centerline Bending Stress σₓ(x, b/2) [${U.label('stress')}]`,
          unitLabel: U.label('stress'),
          color: '#f97316',
          fillColor: 'rgba(249, 115, 22, 0.16)'
        });
      } else {
        const wY = [];
        for (let j = 0; j <= st.ny; j++) wY.push(U.fromSI('deflection', st.gridW[j][midI]));
        drawLinePlot(ctx, leftBox, ys, wY, {
          title: `Transverse Deflection w(a/2, y) [${U.label('deflection')}]`,
          unitLabel: U.label('deflection'),
          color: '#38bdf8',
          fillColor: 'rgba(56, 189, 248, 0.16)'
        });
        drawLinePlot(ctx, rightBox, xs, st.gridVM[midJ].map(v => U.fromSI('stress', v)), {
          title: `Centerline von Mises Stress σ_vm(x, b/2) [${U.label('stress')}]`,
          unitLabel: U.label('stress'),
          color: '#ef4444',
          fillColor: 'rgba(239, 68, 68, 0.16)',
          zeroCenter: false
        });
      }
    } else if (state.structure === 'truss') {
      if (state.diagTab === 'primary') {
        const items = result.members.map(m => ({
          label: 'M' + m.index,
          value: U.fromSI('stress', m.stress)
        }));
        drawBarChart(ctx, fullBox, items, {
          title: `Member Axial Stress (${U.label('stress')}) — Red: Tension (+), Blue: Compression (−)`,
          unitLabel: U.label('stress'),
          diverging: true
        });
      } else {
        // Bottom chord deflection profile (nodes at y == 0, z <= 0)
        const bot = result.nodes
          .map((nd, idx) => ({ x: nd.x, y: nd.y, z: nd.z, uy: result.displacements[idx].uy }))
          .filter(n => Math.abs(n.y) < 1e-6 && n.z <= 1e-6)
          .sort((a, b) => a.x - b.x);
        const xs = bot.map(n => U.fromSI('length', n.x));
        const wy = bot.map(n => U.fromSI('deflection', n.uy));
        drawLinePlot(ctx, fullBox, xs, wy, {
          title: `Bottom Chord Vertical Deflection [${U.label('deflection')}]`,
          unitLabel: U.label('deflection'),
          color: '#4ade80',
          fillColor: 'rgba(74, 222, 128, 0.16)'
        });
      }
    }
  }

  return { render };
})();
