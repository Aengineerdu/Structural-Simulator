// Custom 2D & 3D Structural Mechanics Canvas Renderer (Zero External Dependencies)
window.StructSim = window.StructSim || {};

window.StructSim.Renderer = (function () {
  const U = window.StructSim.Units;

  // Color utilities
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function lerpRGB(c1, c2, t) {
    return [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t)
    ];
  }

  // Sequential engineering stress colormap (0 -> blue, 0.25 -> cyan, 0.5 -> green, 0.75 -> yellow, 1 -> red)
  const SEQ_STOPS = [
    [37, 99, 235],
    [6, 182, 212],
    [34, 197, 94],
    [234, 179, 8],
    [239, 68, 68]
  ];

  function seqColorRGB(t) {
    const x = clamp(t, 0, 1) * (SEQ_STOPS.length - 1);
    const i = Math.min(SEQ_STOPS.length - 2, Math.floor(x));
    return lerpRGB(SEQ_STOPS[i], SEQ_STOPS[i + 1], x - i);
  }

  // Diverging stress colormap (-1 -> blue compression, 0 -> neutral slate, +1 -> red tension)
  const DIV_STOPS = [
    [37, 99, 235],
    [56, 189, 248],
    [148, 163, 184],
    [251, 146, 60],
    [239, 68, 68]
  ];

  function divColorRGB(v) {
    const t = clamp((v + 1) * 0.5, 0, 1) * (DIV_STOPS.length - 1);
    const i = Math.min(DIV_STOPS.length - 2, Math.floor(t));
    return lerpRGB(DIV_STOPS[i], DIV_STOPS[i + 1], t - i);
  }

  function rgbStr(rgb, shade = 1, alpha = 1) {
    const r = clamp(Math.round(rgb[0] * shade), 0, 255);
    const g = clamp(Math.round(rgb[1] * shade), 0, 255);
    const b = clamp(Math.round(rgb[2] * shade), 0, 255);
    return alpha < 1 ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  // 3D Camera state
  const camera = {
    yaw: -0.62,
    pitch: 0.42,
    zoom: 1.0,
    panX: 0,
    panY: 0
  };

  function setPreset(name) {
    camera.panX = 0;
    camera.panY = 0;
    camera.zoom = 1.0;
    if (name === 'iso' || name === 'reset') {
      camera.yaw = -0.62;
      camera.pitch = 0.42;
    } else if (name === 'front') {
      camera.yaw = 0;
      camera.pitch = 0.04;
    } else if (name === 'top') {
      camera.yaw = 0;
      camera.pitch = 1.48;
    } else if (name === 'side') {
      camera.yaw = -Math.PI / 2;
      camera.pitch = 0.08;
    }
  }

  // Vector helpers
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x
    };
  }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function norm(v) {
    const l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  }

  const LIGHT_DIR = norm({ x: 0.42, y: 0.82, z: 0.52 });

  function makeProjector(w, h, center, worldRadius) {
    const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
    const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
    const dist = worldRadius * 3.1 / camera.zoom;
    const focal = Math.min(w, h) * 1.15;

    return function project(pt) {
      const rx = pt.x - center.x;
      const ry = pt.y - center.y;
      const rz = pt.z - center.z;

      // Rotate around Y (yaw)
      const x1 = rx * cy - rz * sy;
      const z1 = rx * sy + rz * cy;
      const y1 = ry;

      // Rotate around X (pitch)
      const y2 = y1 * cp - z1 * sp;
      const z2 = y1 * sp + z1 * cp;
      const x2 = x1;

      const zCam = dist - z2;
      const scale = focal / Math.max(worldRadius * 0.25, zCam);
      return {
        sx: w * 0.5 + camera.panX + x2 * scale,
        sy: h * 0.52 + camera.panY - y2 * scale,
        depth: z2,
        scale
      };
    };
  }

  function drawArrow2D(ctx, x1, y1, x2, y2, color, lineWidth = 2, headLen = 9) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(ang - 0.42), y2 - headLen * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - headLen * Math.cos(ang + 0.42), y2 - headLen * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSupport2D(ctx, x, y, type, side = 'left') {
    ctx.save();
    ctx.strokeStyle = '#94a3b8';
    ctx.fillStyle = '#334155';
    ctx.lineWidth = 1.8;

    if (type === 'pin') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 11, y + 18);
      ctx.lineTo(x + 11, y + 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Ground hatch
      ctx.beginPath();
      ctx.moveTo(x - 16, y + 18);
      ctx.lineTo(x + 16, y + 18);
      ctx.stroke();
      for (let gx = -14; gx <= 12; gx += 6) {
        ctx.beginPath();
        ctx.moveTo(x + gx, y + 18);
        ctx.lineTo(x + gx - 4, y + 24);
        ctx.stroke();
      }
    } else if (type === 'roller') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 10, y + 14);
      ctx.lineTo(x + 10, y + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Rollers
      for (const rx of [-6, 6]) {
        ctx.beginPath();
        ctx.arc(x + rx, y + 18, 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(x - 15, y + 22);
      ctx.lineTo(x + 15, y + 22);
      ctx.stroke();
    } else if (type === 'fixed') {
      const dir = side === 'left' ? -1 : 1;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y - 28);
      ctx.lineTo(x, y + 28);
      ctx.stroke();
      ctx.lineWidth = 1.4;
      for (let gy = -24; gy <= 24; gy += 8) {
        ctx.beginPath();
        ctx.moveTo(x, y + gy);
        ctx.lineTo(x + dir * 10, y + gy + 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawFloorGrid3D(ctx, project, center, size) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    const steps = 8;
    const half = size * 0.75;
    const yFloor = center.y - size * 0.35;
    for (let i = -steps / 2; i <= steps / 2; i++) {
      const t = (i / (steps / 2)) * half;
      const a1 = project({ x: center.x - half, y: yFloor, z: center.z + t });
      const a2 = project({ x: center.x + half, y: yFloor, z: center.z + t });
      ctx.beginPath(); ctx.moveTo(a1.sx, a1.sy); ctx.lineTo(a2.sx, a2.sy); ctx.stroke();

      const b1 = project({ x: center.x + t, y: yFloor, z: center.z - half });
      const b2 = project({ x: center.x + t, y: yFloor, z: center.z + half });
      ctx.beginPath(); ctx.moveTo(b1.sx, b1.sy); ctx.lineTo(b2.sx, b2.sy); ctx.stroke();
    }
    ctx.restore();
  }

  function drawAxesGizmo(ctx, w, h) {
    const ox = 56, oy = h - 54;
    const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
    const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
    const len = 26;
    const axes = [
      { v: { x: 1, y: 0, z: 0 }, label: 'X', color: '#f87171' },
      { v: { x: 0, y: 1, z: 0 }, label: 'Y', color: '#4ade80' },
      { v: { x: 0, y: 0, z: 1 }, label: 'Z', color: '#60a5fa' }
    ];
    ctx.save();
    ctx.font = 'bold 11px Consolas, monospace';
    axes.forEach(a => {
      const x1 = a.v.x * cy - a.v.z * sy;
      const z1 = a.v.x * sy + a.v.z * cy;
      const y2 = a.v.y * cp - z1 * sp;
      const ex = ox + x1 * len;
      const ey = oy - y2 * len;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = a.color;
      ctx.fillText(a.label, ex + (x1 >= 0 ? 4 : -10), ey + (y2 >= 0 ? -3 : 10));
    });
    ctx.restore();
  }

  // ==================== BEAM RENDERING ====================
  function renderBeam(ctx, w, h, state, result) {
    const p = state.beam;
    const isModal = state.mode === 'modal';
    const is3D = state.view === '3d';
    const phaseSin = isModal ? Math.sin(state.phase) : 1;

    const L = p.L;
    // Visual cross-section dimensions (clamped so slender beams remain clearly visible)
    const visH = Math.max(L * 0.045, Math.min(L * 0.16, p.h * 1.4));
    const visB = Math.max(L * 0.035, Math.min(L * 0.14, p.b * 1.4));

    let dispArr, stressTopArr, stressBotArr, maxStressRef;
    if (isModal) {
      const mode = result.modal.modes[state.selectedMode] || result.modal.modes[0];
      const amp = L * 0.11 * state.display.exaggeration * phaseSin;
      dispArr = mode.phi.map(v => v * amp);
      stressTopArr = mode.relStress.map(v => -v * phaseSin);
      stressBotArr = mode.relStress.map(v => v * phaseSin);
      maxStressRef = 1.0;
    } else {
      const st = result.static;
      const targetMax = L * 0.11 * state.display.exaggeration;
      const autoScale = st.maxDeflAbs > 1e-12 ? targetMax / st.maxDeflAbs : 0;
      dispArr = st.w.map(v => v * autoScale);
      stressTopArr = st.sigmaTop;
      stressBotArr = st.sigmaBot;
      maxStressRef = Math.max(1e-6, st.maxBendStress);
    }

    const xs = isModal ? result.modal.xs : result.static.xs;

    if (!is3D) {
      // ===== 2D ORTHOGRAPHIC ENGINEERING VIEW =====
      const padL = 95, padR = 115;
      const availW = Math.max(200, w - padL - padR);
      const scaleX = availW / L;
      const baseY = h * 0.48;
      const pxH = Math.max(16, Math.min(48, (p.h / L) * availW * 1.6));

      const toX = x => padL + x * scaleX;
      const toY = y => baseY - y * scaleX;

      // Subtle engineering grid
      ctx.save();
      ctx.strokeStyle = 'rgba(148,163,184,0.07)';
      ctx.lineWidth = 1;
      for (let gx = padL; gx <= padL + availW; gx += availW / 10) {
        ctx.beginPath(); ctx.moveTo(gx, 40); ctx.lineTo(gx, h - 40); ctx.stroke();
      }
      ctx.restore();

      // Undeformed ghost
      if (state.display.showUndeformed) {
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(toX(0), baseY - pxH / 2, availW, pxH);
        ctx.restore();
      }

      // Deformed beam segments with top/bottom bending stress gradient
      const segStep = 2;
      for (let i = 0; i < xs.length - segStep; i += segStep) {
        const i2 = Math.min(xs.length - 1, i + segStep);
        const x1 = toX(xs[i]), x2 = toX(xs[i2]);
        const y1 = toY(dispArr[i]), y2 = toY(dispArr[i2]);

        const sTop = 0.5 * (stressTopArr[i] + stressTopArr[i2]) / maxStressRef;
        const sBot = 0.5 * (stressBotArr[i] + stressBotArr[i2]) / maxStressRef;

        // Top half
        ctx.beginPath();
        ctx.moveTo(x1, y1 - pxH / 2);
        ctx.lineTo(x2, y2 - pxH / 2);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x1, y1);
        ctx.closePath();
        ctx.fillStyle = state.display.showStress ? rgbStr(divColorRGB(sTop)) : '#64748b';
        ctx.fill();

        // Bottom half
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 + pxH / 2);
        ctx.lineTo(x1, y1 + pxH / 2);
        ctx.closePath();
        ctx.fillStyle = state.display.showStress ? rgbStr(divColorRGB(sBot)) : '#475569';
        ctx.fill();
      }

      // Crisp beam outline + neutral axis
      ctx.save();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < xs.length; i++) {
        const px = toX(xs[i]), py = toY(dispArr[i]) - pxH / 2;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      for (let i = xs.length - 1; i >= 0; i--) {
        ctx.lineTo(toX(xs[i]), toY(dispArr[i]) + pxH / 2);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let i = 0; i < xs.length; i++) {
        const px = toX(xs[i]), py = toY(dispArr[i]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // Supports
      const bc = state.structure === 'simply-supported' ? 'simply-supported' : p.fixedType;
      if (bc === 'simply-supported') {
        drawSupport2D(ctx, toX(0), baseY + pxH / 2, 'pin');
        drawSupport2D(ctx, toX(L), baseY + pxH / 2, 'roller');
      } else if (bc === 'cantilever') {
        drawSupport2D(ctx, toX(0), baseY, 'fixed', 'left');
      } else {
        drawSupport2D(ctx, toX(0), baseY, 'fixed', 'left');
        drawSupport2D(ctx, toX(L), baseY, 'fixed', 'right');
      }

      // Applied loads & Reactions (Static mode)
      if (!isModal && state.display.showLabels) {
        // Uniformly distributed load w
        if (Math.abs(p.q) > 1) {
          const numArr = 9;
          const dir = p.q >= 0 ? 1 : -1;
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.6;
          const topBarY = baseY - (pxH / 2 + 34) * dir;
          ctx.beginPath(); ctx.moveTo(toX(0), topBarY); ctx.lineTo(toX(L), topBarY); ctx.stroke();
          for (let k = 0; k <= numArr; k++) {
            const idx = Math.round((k / numArr) * (xs.length - 1));
            const ax = toX(xs[idx]);
            const ay = toY(dispArr[idx]) - (pxH / 2) * dir;
            drawArrow2D(ctx, ax, topBarY, ax, ay - 3 * dir, '#fbbf24', 1.5, 7);
          }
          ctx.fillStyle = '#fde68a';
          ctx.font = 'bold 11.5px Consolas, monospace';
          ctx.textAlign = 'left';
          ctx.fillText('w = ' + U.format('distLoad', p.q), toX(0) + 6, topBarY - 8 * dir);
        }

        // 1..n Point Loads
        const pLoads = Array.isArray(p.pointLoads) ? p.pointLoads : [];
        pLoads.forEach((ld, k) => {
          if (Math.abs(ld.P) <= 1) return;
          const loadIdx = Math.round(clamp(ld.posFrac, 0, 1) * (xs.length - 1));
          const loadX = toX(xs[loadIdx]);
          const dir = ld.P >= 0 ? 1 : -1;
          const loadY = toY(dispArr[loadIdx]) - (pxH / 2) * dir;
          const stagger = (k % 2) * 16;
          const arrowLen = 54 + stagger;
          drawArrow2D(ctx, loadX, loadY - arrowLen * dir, loadX, loadY - 3 * dir, '#f97316', 2.6, 10);
          ctx.fillStyle = '#fdba74';
          ctx.font = 'bold 11.5px Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`P${k + 1}=${U.format('force', ld.P, 1)}`, loadX, loadY - (arrowLen + 7) * dir);
        });

        // Applied Moment M0
        if (Math.abs(p.M0) > 1) {
          const mIdx = Math.round(clamp(p.momentPosFrac ?? 0.5, 0, 1) * (xs.length - 1));
          const mX = toX(xs[mIdx]);
          ctx.save();
          ctx.strokeStyle = '#c084fc';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(mX, toY(dispArr[mIdx]), 22, -Math.PI * 0.7, Math.PI * 0.4);
          ctx.stroke();
          ctx.fillStyle = '#e9d5ff';
          ctx.font = 'bold 11.5px Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.fillText('M₀ = ' + U.format('moment', p.M0), mX, toY(dispArr[mIdx]) + 38);
          ctx.restore();
        }

        // Reaction arrows
        const rx = result.static.reactions;
        ctx.font = '11.5px Consolas, monospace';
        ctx.textAlign = 'center';
        if (Math.abs(rx.RA) > 1) {
          drawArrow2D(ctx, toX(0), baseY + pxH / 2 + 58, toX(0), baseY + pxH / 2 + 24, '#38bdf8', 2.2, 8);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText('Rₐ=' + U.format('force', rx.RA), toX(0), baseY + pxH / 2 + 72);
        }
        if (bc !== 'cantilever' && Math.abs(rx.RB) > 1) {
          drawArrow2D(ctx, toX(L), baseY + pxH / 2 + 58, toX(L), baseY + pxH / 2 + 24, '#38bdf8', 2.2, 8);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText('Rᵦ=' + U.format('force', rx.RB), toX(L), baseY + pxH / 2 + 72);
        }

        // Dimension line
        const dimY = h - 30;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(toX(0), dimY); ctx.lineTo(toX(L), dimY);
        ctx.moveTo(toX(0), dimY - 5); ctx.lineTo(toX(0), dimY + 5);
        ctx.moveTo(toX(L), dimY - 5); ctx.lineTo(toX(L), dimY + 5);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('L = ' + U.format('length', L), (toX(0) + toX(L)) / 2, dimY - 6);
      }
      return;
    }

    // ===== 3D SHADED EXTRUDED BEAM VIEW =====
    const center = { x: L / 2, y: 0, z: 0 };
    const project = makeProjector(w, h, center, L * 0.65);
    drawFloorGrid3D(ctx, project, center, L);

    const halfB = visB / 2;
    const halfH = visH / 2;

    // Undeformed wireframe ghost
    if (state.display.showUndeformed) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      const corners = [
        [0, -halfH, -halfB], [L, -halfH, -halfB],
        [0, halfH, -halfB], [L, halfH, -halfB],
        [0, -halfH, halfB], [L, -halfH, halfB],
        [0, halfH, halfB], [L, halfH, halfB]
      ].map(c => project({ x: c[0], y: c[1], z: c[2] }));
      for (let k = 0; k < 8; k += 2) {
        ctx.beginPath(); ctx.moveTo(corners[k].sx, corners[k].sy); ctx.lineTo(corners[k + 1].sx, corners[k + 1].sy); ctx.stroke();
      }
      ctx.restore();
    }

    // Collect 3D quads for painter's depth sorting
    const quads = [];
    const step = 3; // 40 segments along L
    function pushQuad(p0, p1, p2, p3, rgb, strokeAlpha = 0.14) {
      const e1 = sub(p1, p0);
      const e2 = sub(p3, p0);
      const n = norm(cross(e1, e2));
      const shade = 0.58 + 0.42 * Math.abs(dot(n, LIGHT_DIR));
      const q0 = project(p0), q1 = project(p1), q2 = project(p2), q3 = project(p3);
      const depth = 0.25 * (q0.depth + q1.depth + q2.depth + q3.depth);
      quads.push({ pts: [q0, q1, q2, q3], depth, fill: rgbStr(rgb, shade), strokeAlpha });
    }

    for (let i = 0; i < xs.length - step; i += step) {
      const j = Math.min(xs.length - 1, i + step);
      const x1 = xs[i], x2 = xs[j];
      const y1 = dispArr[i], y2 = dispArr[j];

      const sTop = 0.5 * (stressTopArr[i] + stressTopArr[j]) / maxStressRef;
      const sBot = 0.5 * (stressBotArr[i] + stressBotArr[j]) / maxStressRef;
      const cTop = state.display.showStress ? divColorRGB(sTop) : [148, 163, 184];
      const cBot = state.display.showStress ? divColorRGB(sBot) : [100, 116, 139];

      // Top face
      pushQuad(
        { x: x1, y: y1 + halfH, z: -halfB }, { x: x2, y: y2 + halfH, z: -halfB },
        { x: x2, y: y2 + halfH, z: halfB }, { x: x1, y: y1 + halfH, z: halfB }, cTop
      );
      // Bottom face
      pushQuad(
        { x: x1, y: y1 - halfH, z: halfB }, { x: x2, y: y2 - halfH, z: halfB },
        { x: x2, y: y2 - halfH, z: -halfB }, { x: x1, y: y1 - halfH, z: -halfB }, cBot
      );
      // Front side (split into upper & lower half to show bending stress gradient!)
      pushQuad(
        { x: x1, y: y1, z: halfB }, { x: x2, y: y2, z: halfB },
        { x: x2, y: y2 + halfH, z: halfB }, { x: x1, y: y1 + halfH, z: halfB }, cTop
      );
      pushQuad(
        { x: x1, y: y1 - halfH, z: halfB }, { x: x2, y: y2 - halfH, z: halfB },
        { x: x2, y: y2, z: halfB }, { x: x1, y: y1, z: halfB }, cBot
      );
      // Back side (split upper & lower)
      pushQuad(
        { x: x2, y: y2, z: -halfB }, { x: x1, y: y1, z: -halfB },
        { x: x1, y: y1 + halfH, z: -halfB }, { x: x2, y: y2 + halfH, z: -halfB }, cTop
      );
      pushQuad(
        { x: x2, y: y2 - halfH, z: -halfB }, { x: x1, y: y1 - halfH, z: -halfB },
        { x: x1, y: y1, z: -halfB }, { x: x2, y: y2, z: -halfB }, cBot
      );
    }

    // End caps
    const cEndL = state.display.showStress ? divColorRGB(stressTopArr[0] / maxStressRef) : [148, 163, 184];
    const cEndR = state.display.showStress ? divColorRGB(stressTopArr[xs.length - 1] / maxStressRef) : [148, 163, 184];
    pushQuad(
      { x: 0, y: dispArr[0] - halfH, z: -halfB }, { x: 0, y: dispArr[0] - halfH, z: halfB },
      { x: 0, y: dispArr[0] + halfH, z: halfB }, { x: 0, y: dispArr[0] + halfH, z: -halfB }, cEndL
    );
    const last = xs.length - 1;
    pushQuad(
      { x: L, y: dispArr[last] - halfH, z: halfB }, { x: L, y: dispArr[last] - halfH, z: -halfB },
      { x: L, y: dispArr[last] + halfH, z: -halfB }, { x: L, y: dispArr[last] + halfH, z: halfB }, cEndR
    );

    // 3D Fixed Wall blocks if cantilever / fixed-fixed
    const bc = state.structure === 'simply-supported' ? 'simply-supported' : p.fixedType;
    if (bc === 'cantilever' || bc === 'fixed-fixed') {
      const wThick = L * 0.03;
      const wH = visH * 1.9, wZ = visB * 1.9;
      pushQuad(
        { x: 0, y: -wH, z: -wZ }, { x: 0, y: -wH, z: wZ },
        { x: 0, y: wH, z: wZ }, { x: 0, y: wH, z: -wZ }, [51, 65, 85], 0.45
      );
      if (bc === 'fixed-fixed') {
        pushQuad(
          { x: L, y: -wH, z: wZ }, { x: L, y: -wH, z: -wZ },
          { x: L, y: wH, z: -wZ }, { x: L, y: wH, z: wZ }, [51, 65, 85], 0.45
        );
      }
      void wThick;
    }

    quads.sort((a, b) => a.depth - b.depth);
    for (let k = 0; k < quads.length; k++) {
      const q = quads[k];
      ctx.beginPath();
      ctx.moveTo(q.pts[0].sx, q.pts[0].sy);
      ctx.lineTo(q.pts[1].sx, q.pts[1].sy);
      ctx.lineTo(q.pts[2].sx, q.pts[2].sy);
      ctx.lineTo(q.pts[3].sx, q.pts[3].sy);
      ctx.closePath();
      ctx.fillStyle = q.fill;
      ctx.fill();
      ctx.strokeStyle = `rgba(15, 23, 42, ${q.strokeAlpha})`;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // 3D Pin/Roller Support markers
    if (bc === 'simply-supported') {
      const pL = project({ x: 0, y: -halfH, z: 0 });
      const pR = project({ x: L, y: -halfH, z: 0 });
      drawSupport2D(ctx, pL.sx, pL.sy, 'pin');
      drawSupport2D(ctx, pR.sx, pR.sy, 'roller');
    }

    // 3D Load Arrows (Static Mode)
    if (!isModal && state.display.showLabels) {
      if (Math.abs(p.q) > 1) {
        const dir = p.q >= 0 ? 1 : -1;
        for (let k = 0; k <= 6; k++) {
          const idx = Math.round((k / 6) * (xs.length - 1));
          const ptTip = project({ x: xs[idx], y: dispArr[idx] + halfH * dir, z: 0 });
          const ptTop = project({ x: xs[idx], y: dispArr[idx] + (halfH + L * 0.10) * dir, z: 0 });
          drawArrow2D(ctx, ptTop.sx, ptTop.sy, ptTip.sx, ptTip.sy, '#fbbf24', 1.6, 7);
        }
      }
      const pLoads = Array.isArray(p.pointLoads) ? p.pointLoads : [];
      pLoads.forEach((ld, k) => {
        if (Math.abs(ld.P) <= 1) return;
        const loadIdx = Math.round(clamp(ld.posFrac, 0, 1) * (xs.length - 1));
        const dir = ld.P >= 0 ? 1 : -1;
        const ptTip = project({ x: xs[loadIdx], y: dispArr[loadIdx] + halfH * dir, z: 0 });
        const ptTop = project({ x: xs[loadIdx], y: dispArr[loadIdx] + (halfH + L * (0.16 + (k % 2) * 0.04)) * dir, z: 0 });
        drawArrow2D(ctx, ptTop.sx, ptTop.sy, ptTip.sx, ptTip.sy, '#f97316', 2.6, 10);
        ctx.fillStyle = '#fdba74';
        ctx.font = 'bold 11.5px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`P${k + 1}=${U.format('force', ld.P, 1)}`, ptTop.sx, ptTop.sy - 8 * dir);
      });
    }

    drawAxesGizmo(ctx, w, h);
  }

  // ==================== FLAT PLATE RENDERING ====================
  function renderPlate(ctx, w, h, state, result) {
    const p = state.plate;
    const isModal = state.mode === 'modal';
    const is3D = state.view === '3d';
    const phaseSin = isModal ? Math.sin(state.phase) : 1;

    const a = p.a, b = p.b;
    const nx = isModal ? result.modal.nx : result.static.nx;
    const ny = isModal ? result.modal.ny : result.static.ny;

    let gridW, gridStress, maxStressRef;
    const refSpan = Math.max(a, b);

    if (isModal) {
      const mode = result.modal.modes[state.selectedMode] || result.modal.modes[0];
      const amp = refSpan * 0.12 * state.display.exaggeration * phaseSin;
      gridW = mode.gridPhi.map(row => row.map(v => v * amp));
      gridStress = mode.gridStress.map(row => row.map(v => v * Math.abs(phaseSin)));
      maxStressRef = 1.0;
    } else {
      const st = result.static;
      const targetMax = refSpan * 0.12 * state.display.exaggeration;
      const autoScale = st.maxDeflAbs > 1e-12 ? targetMax / st.maxDeflAbs : 0;
      gridW = st.gridW.map(row => row.map(v => v * autoScale));
      gridStress = st.gridVM;
      maxStressRef = Math.max(1e-6, st.maxVM);
    }

    if (!is3D) {
      // ===== 2D TOP-DOWN CONTOUR STRESS HEATMAP =====
      const marginX = 110, marginY = 72;
      const availW = Math.max(160, w - marginX * 2);
      const availH = Math.max(140, h - marginY * 2);
      const scale = Math.min(availW / a, availH / b);
      const rectW = a * scale;
      const rectH = b * scale;
      const ox = (w - rectW) / 2 - 14;
      const oy = (h - rectH) / 2;

      const cellW = rectW / nx;
      const cellH = rectH / ny;

      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const avgS = 0.25 * (
            gridStress[j][i] + gridStress[j][i + 1] +
            gridStress[j + 1][i] + gridStress[j + 1][i + 1]
          ) / maxStressRef;
          ctx.fillStyle = state.display.showStress ? rgbStr(seqColorRGB(avgS)) : '#475569';
          ctx.fillRect(ox + i * cellW, oy + j * cellH, cellW + 0.6, cellH + 0.6);
        }
      }

      // Mesh gridlines
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 0.7;
      for (let i = 0; i <= nx; i++) {
        ctx.beginPath(); ctx.moveTo(ox + i * cellW, oy); ctx.lineTo(ox + i * cellW, oy + rectH); ctx.stroke();
      }
      for (let j = 0; j <= ny; j++) {
        ctx.beginPath(); ctx.moveTo(ox, oy + j * cellH); ctx.lineTo(ox + rectW, oy + j * cellH); ctx.stroke();
      }

      // Plate boundary condition border
      ctx.strokeStyle = p.bc === 'cccc' ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = p.bc === 'cccc' ? 4 : 2.5;
      ctx.strokeRect(ox, oy, rectW, rectH);

      // Point load markers + dimensions (2D Plate)
      if (state.display.showLabels) {
        const pLoads = (!isModal && Array.isArray(p.pointLoads)) ? p.pointLoads : [];
        pLoads.forEach((ld, k) => {
          if (Math.abs(ld.P) <= 1) return;
          const lx = ox + clamp(ld.xFrac, 0.05, 0.95) * rectW;
          const ly = oy + clamp(ld.yFrac, 0.05, 0.95) * rectH;
          ctx.save();
          ctx.beginPath();
          ctx.arc(lx, ly, 7, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(249, 115, 22, 0.9)';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px Consolas, monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`P${k + 1}=${U.format('force', ld.P, 1)}`, lx + 10, ly + 4);
          ctx.restore();
        });

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '12px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('a = ' + U.format('length', a), ox + rectW / 2, oy + rectH + 22);
        ctx.save();
        ctx.translate(ox - 20, oy + rectH / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('b = ' + U.format('length', b), 0, 0);
        ctx.restore();
      }
      return;
    }

    // ===== 3D DEFORMED PLATE SURFACE MESH =====
    const center = { x: a / 2, y: 0, z: b / 2 };
    const project = makeProjector(w, h, center, refSpan * 0.72);
    drawFloorGrid3D(ctx, project, center, refSpan);

    // Undeformed perimeter ghost
    if (state.display.showUndeformed) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.3;
      const c0 = project({ x: 0, y: 0, z: 0 });
      const c1 = project({ x: a, y: 0, z: 0 });
      const c2 = project({ x: a, y: 0, z: b });
      const c3 = project({ x: 0, y: 0, z: b });
      ctx.beginPath();
      ctx.moveTo(c0.sx, c0.sy); ctx.lineTo(c1.sx, c1.sy);
      ctx.lineTo(c2.sx, c2.sy); ctx.lineTo(c3.sx, c3.sy);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    const quads = [];
    for (let j = 0; j < ny; j++) {
      const z1 = (j / ny) * b;
      const z2 = ((j + 1) / ny) * b;
      for (let i = 0; i < nx; i++) {
        const x1 = (i / nx) * a;
        const x2 = ((i + 1) / nx) * a;

        const p0 = { x: x1, y: gridW[j][i], z: z1 };
        const p1 = { x: x2, y: gridW[j][i + 1], z: z1 };
        const p2 = { x: x2, y: gridW[j + 1][i + 1], z: z2 };
        const p3 = { x: x1, y: gridW[j + 1][i], z: z2 };

        const n = norm(cross(sub(p1, p0), sub(p3, p0)));
        const shade = 0.62 + 0.38 * Math.abs(dot(n, LIGHT_DIR));
        const avgS = 0.25 * (
          gridStress[j][i] + gridStress[j][i + 1] +
          gridStress[j + 1][i] + gridStress[j + 1][i + 1]
        ) / maxStressRef;
        const rgb = state.display.showStress ? seqColorRGB(avgS) : [148, 163, 184];

        const q0 = project(p0), q1 = project(p1), q2 = project(p2), q3 = project(p3);
        quads.push({
          pts: [q0, q1, q2, q3],
          depth: 0.25 * (q0.depth + q1.depth + q2.depth + q3.depth),
          fill: rgbStr(rgb, shade)
        });
      }
    }

    quads.sort((u, v) => u.depth - v.depth);
    for (let k = 0; k < quads.length; k++) {
      const q = quads[k];
      ctx.beginPath();
      ctx.moveTo(q.pts[0].sx, q.pts[0].sy);
      ctx.lineTo(q.pts[1].sx, q.pts[1].sy);
      ctx.lineTo(q.pts[2].sx, q.pts[2].sy);
      ctx.lineTo(q.pts[3].sx, q.pts[3].sy);
      ctx.closePath();
      ctx.fillStyle = q.fill;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 0.65;
      ctx.stroke();
    }

    // 3D Load arrows on plate (Static mode: UDL pressure + 1..n point loads)
    if (!isModal && state.display.showLabels) {
      if (Math.abs(p.q) > 1) {
        const dir = p.q >= 0 ? 1 : -1;
        for (let jj = 1; jj <= 3; jj++) {
          for (let ii = 1; ii <= 3; ii++) {
            const gx = (ii / 4) * a, gz = (jj / 4) * b;
            const gi = Math.round((ii / 4) * nx), gj = Math.round((jj / 4) * ny);
            const ptTip = project({ x: gx, y: gridW[gj][gi], z: gz });
            const ptTop = project({ x: gx, y: gridW[gj][gi] + refSpan * 0.12 * dir, z: gz });
            drawArrow2D(ctx, ptTop.sx, ptTop.sy, ptTip.sx, ptTip.sy, '#fbbf24', 1.5, 6);
          }
        }
      }
      const pLoads = Array.isArray(p.pointLoads) ? p.pointLoads : [];
      pLoads.forEach((ld, k) => {
        if (Math.abs(ld.P) <= 1) return;
        const xf = clamp(ld.xFrac, 0.05, 0.95);
        const yf = clamp(ld.yFrac, 0.05, 0.95);
        const gi = Math.round(xf * nx), gj = Math.round(yf * ny);
        const dir = ld.P >= 0 ? 1 : -1;
        const ptTip = project({ x: xf * a, y: gridW[gj][gi], z: yf * b });
        const ptTop = project({ x: xf * a, y: gridW[gj][gi] + refSpan * 0.22 * dir, z: yf * b });
        drawArrow2D(ctx, ptTop.sx, ptTop.sy, ptTip.sx, ptTip.sy, '#f97316', 2.6, 10);
        ctx.fillStyle = '#fdba74';
        ctx.font = 'bold 11.5px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`P${k + 1}=${U.format('force', ld.P, 1)}`, ptTop.sx, ptTop.sy - 8 * dir);
      });
    }

    drawAxesGizmo(ctx, w, h);
  }

  // ==================== TRUSS RENDERING ====================
  function renderTruss(ctx, w, h, state, result) {
    const p = state.truss;
    const isModal = state.mode === 'modal';
    const is3D = state.view === '3d';
    const phaseSin = isModal ? Math.sin(state.phase) : 1;

    const { nodes, members, supports, displacements, loads, dofPerNode } = result;
    const span = p.span;

    // Compute deformed node coordinates
    let defNodes, memberStressNorm;
    if (isModal && result.modes.length > 0) {
      const mode = result.modes[Math.min(state.selectedMode, result.modes.length - 1)];
      const amp = span * 0.08 * state.display.exaggeration * phaseSin;
      defNodes = nodes.map((nd, idx) => ({
        x: nd.x + mode.nodeModes[idx].ux * amp,
        y: nd.y + mode.nodeModes[idx].uy * amp,
        z: nd.z + mode.nodeModes[idx].uz * amp
      }));
      memberStressNorm = mode.memberRelStress.map(v => v * phaseSin);
    } else {
      const targetMax = span * 0.075 * state.display.exaggeration;
      const autoScale = result.maxDeflAbs > 1e-12 ? targetMax / result.maxDeflAbs : 0;
      defNodes = nodes.map((nd, idx) => ({
        x: nd.x + displacements[idx].ux * autoScale,
        y: nd.y + displacements[idx].uy * autoScale,
        z: nd.z + displacements[idx].uz * autoScale
      }));
      const maxS = Math.max(1e-6, result.maxAbsStress);
      memberStressNorm = members.map(m => m.stress / maxS);
    }

    if (!is3D) {
      // ===== 2D ELEVATION VIEW =====
      const padL = 90, padR = 115, padTop = 70, padBot = 82;
      const availW = Math.max(180, w - padL - padR);
      const availH = Math.max(120, h - padTop - padBot);
      const scale = Math.min(availW / span, availH / Math.max(p.height * 1.4, 0.5));
      const ox = (w - span * scale) / 2 - 12;
      const oy = h - padBot - (availH - p.height * scale) * 0.45;

      const toX = x => ox + x * scale;
      const toY = y => oy - y * scale;

      // Undeformed ghost
      if (state.display.showUndeformed) {
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.4;
        members.forEach(m => {
          const a = nodes[m.i], b = nodes[m.j];
          ctx.beginPath(); ctx.moveTo(toX(a.x), toY(a.y)); ctx.lineTo(toX(b.x), toY(b.y)); ctx.stroke();
        });
        ctx.restore();
      }

      // Deformed members colored by axial stress (red = tension, blue = compression)
      members.forEach((m, idx) => {
        const a = defNodes[m.i], b = defNodes[m.j];
        const col = state.display.showStress ? rgbStr(divColorRGB(memberStressNorm[idx])) : '#94a3b8';
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(toX(a.x), toY(a.y));
        ctx.lineTo(toX(b.x), toY(b.y));
        ctx.stroke();
        ctx.restore();
      });

      // Nodes (joints)
      defNodes.forEach(nd => {
        ctx.beginPath();
        ctx.arc(toX(nd.x), toY(nd.y), 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });

      // Supports
      supports.forEach(s => {
        const nd = nodes[s.node];
        drawSupport2D(ctx, toX(nd.x), toY(nd.y) + 4, s.fx ? 'pin' : 'roller');
      });

      // Applied loads & Reactions
      if (!isModal && state.display.showLabels) {
        for (let n = 0; n < nodes.length; n++) {
          const fy = loads[n * dofPerNode + 1];
          if (Math.abs(fy) > 1) {
            const px = toX(defNodes[n].x), py = toY(defNodes[n].y);
            drawArrow2D(ctx, px, py + 44, px, py + 7, '#f97316', 2.2, 8);
            ctx.fillStyle = '#fdba74';
            ctx.font = '11px Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.fillText(U.format('force', Math.abs(fy), 1), px, py + 56);
          }
        }
        // Span dimension
        const dimY = h - 22;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(toX(0), dimY); ctx.lineTo(toX(span), dimY);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11.5px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`Span L = ${U.format('length', span)}   |   Height H = ${U.format('length', p.height)}`, ox + span * scale / 2, dimY - 6);
      }
      return;
    }

    // ===== 3D PERSPECTIVE TRUSS VIEW =====
    const center = { x: span / 2, y: p.height * 0.45, z: 0 };
    const project = makeProjector(w, h, center, span * 0.62);
    drawFloorGrid3D(ctx, project, center, span);

    // Undeformed ghost
    if (state.display.showUndeformed) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.2;
      members.forEach(m => {
        const a = project(nodes[m.i]);
        const b = project(nodes[m.j]);
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
      });
      ctx.restore();
    }

    // Depth-sorted members
    const items = members.map((m, idx) => {
      const a = project(defNodes[m.i]);
      const b = project(defNodes[m.j]);
      return {
        a, b,
        depth: 0.5 * (a.depth + b.depth),
        color: state.display.showStress ? rgbStr(divColorRGB(memberStressNorm[idx])) : '#94a3b8'
      };
    });
    items.sort((u, v) => u.depth - v.depth);

    items.forEach(it => {
      // Dark casing for crisp 3D depth separation
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(it.a.sx, it.a.sy); ctx.lineTo(it.b.sx, it.b.sy); ctx.stroke();

      ctx.strokeStyle = it.color;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(it.a.sx, it.a.sy); ctx.lineTo(it.b.sx, it.b.sy); ctx.stroke();
    });

    // Nodes
    const projNodes = defNodes.map((nd, idx) => ({ p: project(nd), idx })).sort((a, b) => a.p.depth - b.p.depth);
    projNodes.forEach(({ p: pt }) => {
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });

    // Support symbols
    supports.forEach(s => {
      const pt = project(nodes[s.node]);
      drawSupport2D(ctx, pt.sx, pt.sy + 4, s.fx ? 'pin' : 'roller');
    });

    // Load arrows
    if (!isModal && state.display.showLabels) {
      for (let n = 0; n < nodes.length; n++) {
        const fy = loads[n * dofPerNode + 1];
        if (Math.abs(fy) > 1) {
          const p0 = project(defNodes[n]);
          const p1 = project({ x: defNodes[n].x, y: defNodes[n].y - span * 0.12, z: defNodes[n].z });
          drawArrow2D(ctx, p0.sx, p0.sy + 4, p1.sx, p1.sy, '#f97316', 2.2, 8);
        }
      }
    }

    drawAxesGizmo(ctx, w, h);
  }

  function render(canvas, state, result) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(100, Math.floor(rect.width));
    const h = Math.max(100, Math.floor(rect.height));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!result) return;
    if (state.structure === 'simply-supported' || state.structure === 'fixed-end') {
      renderBeam(ctx, w, h, state, result);
    } else if (state.structure === 'plate') {
      renderPlate(ctx, w, h, state, result);
    } else if (state.structure === 'truss') {
      renderTruss(ctx, w, h, state, result);
    }
  }

  return { camera, setPreset, render };
})();
