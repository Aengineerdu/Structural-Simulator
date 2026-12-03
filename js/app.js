// Main Application Controller, State Management, Controls & Animation Loop
(function () {
  const { Units: U, Materials, BeamSolver, PlateSolver, TrussSolver, Renderer, Diagrams } = window.StructSim;

  const state = {
    page: 'welcome',          // 'welcome' | 'simulator'
    structure: 'simply-supported', // 'simply-supported' | 'fixed-end' | 'plate' | 'truss'
    mode: 'static',           // 'static' | 'modal'
    view: '3d',               // '2d' | '3d'
    unit: 'SI',               // 'SI' | 'US'
    diagTab: 'primary',       // 'primary' | 'secondary' | 'modal'
    materialId: 'steel',
    selectedMode: 0,
    playing: true,
    animSpeed: 1.0,
    phase: 0,
    display: {
      exaggeration: 1.0,
      showUndeformed: true,
      showStress: true,
      showLabels: true
    },
    beam: {
      fixedType: 'cantilever', // 'cantilever' | 'fixed-fixed'
      sectionType: 'ibeam',    // 'rect' | 'ibeam' | 'box'
      L: 6.0,                  // m
      b: 0.15,                 // m
      h: 0.30,                 // m
      t: 0.015,                // m (flange/web or wall thickness)
      pointLoads: [
        { P: 25000, posFrac: 0.5 }
      ],
      q: 5000,                 // N/m (5 kN/m UDL)
      M0: 0,                   // N*m
      momentPosFrac: 0.5
    },
    plate: {
      bc: 'ssss',              // 'ssss' | 'cccc'
      a: 2.4,                  // m
      b: 1.8,                  // m
      t: 0.016,                // m (16 mm)
      q: 12000,                // Pa (12 kPa UDL pressure)
      pointLoads: [
        { P: 0, xFrac: 0.5, yFrac: 0.5 }
      ]
    },
    truss: {
      topology: 'space3d',     // 'pratt' | 'warren' | 'space3d'
      span: 10.0,              // m
      height: 1.8,             // m
      width: 1.6,              // m (for 3D space truss)
      bays: 5,
      memberDia: 0.08,         // m (80 mm)
      memberThick: 0.008,      // m (8 mm)
      udl: 4000,               // N/m (4 kN/m UDL along span)
      pointLoads: [
        { P: 40000, posFrac: 0.5 }
      ]
    }
  };

  let cachedResult = null;
  let lastFrameTime = performance.now();

  // DOM References
  const welcomeView = document.getElementById('welcome-view');
  const simView = document.getElementById('simulator-view');
  const mainCanvas = document.getElementById('main-canvas');
  const diagCanvas = document.getElementById('diagram-canvas');

  const configControls = document.getElementById('config-controls');
  const geomControls = document.getElementById('geometry-controls');
  const sectionPropsEl = document.getElementById('section-props');
  const matSelect = document.getElementById('material-select');
  const matPropsEl = document.getElementById('material-props-readout');
  const customMatEl = document.getElementById('custom-material-controls');
  const loadingTitleEl = document.getElementById('loading-panel-title');
  const loadingControls = document.getElementById('loading-controls');

  function getActiveMaterial() {
    return Materials[state.materialId] || Materials.steel;
  }

  // ==================== SOLVER DISPATCH ====================
  function solveCurrent() {
    const mat = getActiveMaterial();
    if (state.structure === 'simply-supported' || state.structure === 'fixed-end') {
      const bc = state.structure === 'simply-supported' ? 'simply-supported' : state.beam.fixedType;
      const params = { ...state.beam, bc };
      cachedResult = {
        static: BeamSolver.solveStatic(params, mat),
        modal: BeamSolver.solveModal(params, mat)
      };
    } else if (state.structure === 'plate') {
      cachedResult = {
        static: PlateSolver.solveStatic(state.plate, mat),
        modal: PlateSolver.solveModal(state.plate, mat)
      };
    } else if (state.structure === 'truss') {
      cachedResult = TrussSolver.solve(state.truss, mat);
    }
    updateTelemetry();
    updateSectionProps();
    updateColorbar();
    Diagrams.render(diagCanvas, state, cachedResult);
    Renderer.render(mainCanvas, state, cachedResult);
  }

  // ==================== UI BUILDERS ====================
  function makeSlider(labelText, minSI, maxSI, stepSI, valueSI, unitQty, onChange, customFormatter) {
    const group = document.createElement('div');
    group.className = 'slider-group';

    const header = document.createElement('div');
    header.className = 'slider-header';
    const lbl = document.createElement('label');
    lbl.textContent = labelText;
    const pill = document.createElement('span');
    pill.className = 'val-pill';
    pill.textContent = customFormatter ? customFormatter(valueSI) : U.format(unitQty, valueSI);
    header.appendChild(lbl);
    header.appendChild(pill);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = minSI;
    input.max = maxSI;
    input.step = stepSI;
    input.value = valueSI;
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      pill.textContent = customFormatter ? customFormatter(v) : U.format(unitQty, v);
      onChange(v);
      solveCurrent();
    });

    group.appendChild(header);
    group.appendChild(input);
    return group;
  }

  // Slider paired with a direct numeric input box (in current SI/US units) for exact load magnitudes & positions
  function makeNumericSlider(labelText, minSI, maxSI, stepSI, valueSI, unitQty, onChange, opts = {}) {
    const group = document.createElement('div');
    group.className = 'slider-group';

    const header = document.createElement('div');
    header.className = 'slider-header';
    const lbl = document.createElement('label');
    lbl.textContent = labelText;

    const numWrap = document.createElement('div');
    numWrap.className = 'num-input-wrap';

    const numInput = document.createElement('input');
    numInput.type = 'number';
    numInput.className = 'num-input-inline';
    numInput.step = 'any';

    const unitSpan = document.createElement('span');
    unitSpan.className = 'num-unit';

    const isSpanCoord = Boolean(opts.spanSI);
    const displayUnit = isSpanCoord ? U.label('length') : U.label(unitQty);
    unitSpan.textContent = displayUnit;

    const toDisplay = siVal => {
      if (isSpanCoord) return Number(U.fromSI('length', siVal * opts.spanSI).toFixed(2));
      const def = U.getDef(unitQty);
      return Number(def.fromSI(siVal).toFixed(Math.min(2, def.decimals)));
    };
    const fromDisplay = dispVal => {
      if (isSpanCoord) {
        const lenSI = U.toSI('length', dispVal);
        return Math.max(minSI, Math.min(maxSI, lenSI / opts.spanSI));
      }
      return U.toSI(unitQty, dispVal);
    };

    numInput.value = toDisplay(valueSI);
    numWrap.appendChild(numInput);
    numWrap.appendChild(unitSpan);
    header.appendChild(lbl);
    header.appendChild(numWrap);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = minSI;
    slider.max = maxSI;
    slider.step = stepSI;
    slider.value = Math.max(minSI, Math.min(maxSI, valueSI));

    slider.addEventListener('input', () => {
      const v = parseFloat(slider.value);
      numInput.value = toDisplay(v);
      onChange(v);
      solveCurrent();
    });

    numInput.addEventListener('input', () => {
      const parsed = parseFloat(numInput.value);
      if (!Number.isFinite(parsed)) return;
      const siVal = fromDisplay(parsed);
      slider.value = Math.max(minSI, Math.min(maxSI, siVal));
      onChange(siVal);
      solveCurrent();
    });

    group.appendChild(header);
    group.appendChild(slider);
    return group;
  }

  function makeSelect(labelText, options, currentVal, onChange) {
    const row = document.createElement('div');
    row.className = 'control-row';
    const lbl = document.createElement('label');
    lbl.textContent = labelText;
    const sel = document.createElement('select');
    options.forEach(opt => {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      if (opt.value === currentVal) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => {
      onChange(sel.value);
      rebuildSidebar();
      solveCurrent();
    });
    row.appendChild(lbl);
    row.appendChild(sel);
    return row;
  }

  function populateMaterials() {
    matSelect.innerHTML = '';
    Object.values(Materials).forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name;
      if (m.id === state.materialId) opt.selected = true;
      matSelect.appendChild(opt);
    });
    updateMaterialReadout();
  }

  function updateMaterialReadout() {
    const m = getActiveMaterial();
    matPropsEl.innerHTML = `
      <span>E: <strong>${U.format('modulus', m.E)}</strong></span>
      <span>&nu;: <strong>${m.nu.toFixed(2)}</strong></span>
      <span>&rho;: <strong>${U.format('density', m.rho)}</strong></span>
      <span>&sigma;<sub>y</sub>: <strong>${U.format('stress', m.yieldStrength, 0)}</strong></span>
    `;

    if (state.materialId === 'custom') {
      customMatEl.classList.remove('hidden');
      customMatEl.innerHTML = '';
      customMatEl.appendChild(makeSlider('Young\'s Modulus E', 2e9, 400e9, 1e9, m.E, 'modulus', v => { m.E = v; updateMaterialReadout(); }));
      customMatEl.appendChild(makeSlider('Poisson\'s Ratio ν', 0.1, 0.48, 0.01, m.nu, null, v => { m.nu = v; updateMaterialReadout(); }, v => v.toFixed(2)));
      customMatEl.appendChild(makeSlider('Density ρ', 400, 12000, 50, m.rho, 'density', v => { m.rho = v; updateMaterialReadout(); }));
      customMatEl.appendChild(makeSlider('Yield Strength σy', 15e6, 1200e6, 5e6, m.yieldStrength, 'stress', v => { m.yieldStrength = v; updateMaterialReadout(); }));
    } else {
      customMatEl.classList.add('hidden');
    }
  }

  function updateSectionProps() {
    if (!cachedResult) return;
    if (state.structure === 'simply-supported' || state.structure === 'fixed-end') {
      const sec = cachedResult.static.section;
      sectionPropsEl.innerHTML = `
        <span>Area A: <strong>${U.format('area', sec.A)}</strong></span>
        <span>Inertia I: <strong>${U.format('inertia', sec.I)}</strong></span>
      `;
    } else if (state.structure === 'plate') {
      const D = cachedResult.static.D;
      sectionPropsEl.innerHTML = `
        <span>Rigidity D: <strong>${(D / 1e3).toFixed(1)} kN·m</strong></span>
        <span>Aspect a/b: <strong>${(state.plate.a / state.plate.b).toFixed(2)}</strong></span>
      `;
    } else if (state.structure === 'truss') {
      sectionPropsEl.innerHTML = `
        <span>Member A: <strong>${U.format('area', cachedResult.memberArea)}</strong></span>
        <span>Members: <strong>${cachedResult.members.length}</strong></span>
      `;
    }
  }

  function rebuildSidebar() {
    configControls.innerHTML = '';
    geomControls.innerHTML = '';
    loadingControls.innerHTML = '';

    // 1. Structure-specific Configuration & Geometry
    if (state.structure === 'simply-supported' || state.structure === 'fixed-end') {
      if (state.structure === 'fixed-end') {
        configControls.appendChild(makeSelect('End Conditions', [
          { value: 'cantilever', label: 'Cantilever (Fixed–Free)' },
          { value: 'fixed-fixed', label: 'Fixed–Fixed (Both Clamped)' }
        ], state.beam.fixedType, v => { state.beam.fixedType = v; }));
      }
      configControls.appendChild(makeSelect('Cross-Section', [
        { value: 'rect', label: 'Solid Rectangular' },
        { value: 'ibeam', label: 'Wide-Flange I-Beam' },
        { value: 'box', label: 'Hollow Box Tube' }
      ], state.beam.sectionType, v => { state.beam.sectionType = v; }));

      geomControls.appendChild(makeSlider('Span Length L', 1.0, 14.0, 0.2, state.beam.L, 'length', v => { state.beam.L = v; }));
      geomControls.appendChild(makeSlider('Section Width b', 0.04, 0.50, 0.01, state.beam.b, 'smallLength', v => { state.beam.b = v; }));
      geomControls.appendChild(makeSlider('Section Height h', 0.06, 0.80, 0.01, state.beam.h, 'smallLength', v => { state.beam.h = v; }));
      if (state.beam.sectionType !== 'rect') {
        geomControls.appendChild(makeSlider('Wall / Flange Thickness t', 0.004, 0.05, 0.001, state.beam.t, 'smallLength', v => { state.beam.t = v; }));
      }
    } else if (state.structure === 'plate') {
      configControls.appendChild(makeSelect('Edge Supports', [
        { value: 'ssss', label: 'Simply Supported (SSSS)' },
        { value: 'cccc', label: 'Clamped All Edges (CCCC)' }
      ], state.plate.bc, v => { state.plate.bc = v; }));

      geomControls.appendChild(makeSlider('Plate Length a', 0.6, 6.0, 0.1, state.plate.a, 'length', v => { state.plate.a = v; }));
      geomControls.appendChild(makeSlider('Plate Width b', 0.6, 6.0, 0.1, state.plate.b, 'length', v => { state.plate.b = v; }));
      geomControls.appendChild(makeSlider('Plate Thickness t', 0.004, 0.08, 0.001, state.plate.t, 'smallLength', v => { state.plate.t = v; }));
    } else if (state.structure === 'truss') {
      configControls.appendChild(makeSelect('Truss Topology', [
        { value: 'pratt', label: '2D Pratt Truss' },
        { value: 'warren', label: '2D Warren Truss' },
        { value: 'space3d', label: '3D Space Truss' }
      ], state.truss.topology, v => {
        state.truss.topology = v;
        if (v === 'space3d' && state.view === '2d') {
          setView('3d');
        }
      }));

      geomControls.appendChild(makeSlider('Total Span L', 4.0, 24.0, 0.5, state.truss.span, 'length', v => { state.truss.span = v; }));
      geomControls.appendChild(makeSlider('Truss Height H', 0.8, 4.5, 0.1, state.truss.height, 'length', v => { state.truss.height = v; }));
      if (state.truss.topology === 'space3d') {
        geomControls.appendChild(makeSlider('3D Width W', 0.8, 4.0, 0.1, state.truss.width, 'length', v => { state.truss.width = v; }));
      }
      geomControls.appendChild(makeSlider('Number of Bays', 2, 8, 1, state.truss.bays, null, v => { state.truss.bays = v; }, v => `${Math.round(v)} bays`));
      geomControls.appendChild(makeSlider('Tube Outer Dia d', 0.03, 0.22, 0.005, state.truss.memberDia, 'smallLength', v => { state.truss.memberDia = v; }));
      geomControls.appendChild(makeSlider('Tube Wall Thickness t', 0.002, 0.03, 0.001, state.truss.memberThick, 'smallLength', v => { state.truss.memberThick = v; }));
    }

    // 2. Loading Controls (Static) OR Modal Controls (Dynamic)
    if (state.mode === 'static') {
      loadingTitleEl.textContent = 'Variable Loading (UDL + 1..n Point Loads)';

      // Helper to render the 1..n Point Loads manager
      const renderPointLoadsManager = (loadsArr, opts) => {
        const head = document.createElement('div');
        head.className = 'load-section-head';
        const title = document.createElement('span');
        title.textContent = `Point Loads (${loadsArr.length})`;
        const addBtn = document.createElement('button');
        addBtn.className = 'btn-add-load';
        addBtn.textContent = '+ Add Load';
        addBtn.addEventListener('click', () => {
          loadsArr.push(opts.createDefault(loadsArr.length));
          rebuildSidebar();
          solveCurrent();
        });
        head.appendChild(title);
        head.appendChild(addBtn);
        loadingControls.appendChild(head);

        if (loadsArr.length === 0) {
          const hint = document.createElement('div');
          hint.className = 'empty-loads-hint';
          hint.textContent = 'No point loads active. Click "+ Add Load" to place one.';
          loadingControls.appendChild(hint);
          return;
        }

        loadsArr.forEach((ld, idx) => {
          const card = document.createElement('div');
          card.className = 'point-load-card';

          const cardHead = document.createElement('div');
          cardHead.className = 'point-load-card-head';
          const tag = document.createElement('span');
          tag.className = 'point-load-tag';
          tag.textContent = `Point Load P${idx + 1}`;
          const remBtn = document.createElement('button');
          remBtn.className = 'btn-remove-load';
          remBtn.title = `Remove P${idx + 1}`;
          remBtn.textContent = '×';
          remBtn.addEventListener('click', () => {
            loadsArr.splice(idx, 1);
            rebuildSidebar();
            solveCurrent();
          });
          cardHead.appendChild(tag);
          cardHead.appendChild(remBtn);
          card.appendChild(cardHead);

          card.appendChild(makeNumericSlider('Magnitude P', opts.minP, opts.maxP, opts.stepP, ld.P, 'force', v => { ld.P = v; }));
          if (opts.is2D) {
            card.appendChild(makeNumericSlider(
              'Position x',
              0.05, 0.95, 0.05, ld.xFrac, 'length',
              v => { ld.xFrac = v; },
              { spanSI: opts.spanX }
            ));
            card.appendChild(makeNumericSlider(
              'Position y',
              0.05, 0.95, 0.05, ld.yFrac, 'length',
              v => { ld.yFrac = v; },
              { spanSI: opts.spanY }
            ));
          } else {
            card.appendChild(makeNumericSlider(
              'Location x',
              opts.minPos, opts.maxPos, 0.05, ld.posFrac, 'length',
              v => { ld.posFrac = v; },
              { spanSI: opts.spanX }
            ));
          }
          loadingControls.appendChild(card);
        });
      };

      if (state.structure === 'simply-supported' || state.structure === 'fixed-end') {
        loadingControls.appendChild(makeNumericSlider('Uniform Distributed Load w', 0, 40000, 500, state.beam.q, 'distLoad', v => { state.beam.q = v; }));
        loadingControls.appendChild(makeNumericSlider('Applied Moment M₀', -50000, 50000, 1000, state.beam.M0, 'moment', v => { state.beam.M0 = v; }));
        renderPointLoadsManager(state.beam.pointLoads, {
          minP: -100000,
          maxP: 120000,
          stepP: 1000,
          minPos: 0.05,
          maxPos: 1.0,
          spanX: state.beam.L,
          is2D: false,
          createDefault: n => ({
            P: 20000,
            posFrac: Math.min(0.95, Math.max(0.1, ((n + 1) / (n + 2))))
          })
        });
      } else if (state.structure === 'plate') {
        loadingControls.appendChild(makeNumericSlider('Uniform Pressure q (UDL)', 0, 60000, 500, state.plate.q, 'pressure', v => { state.plate.q = v; }));
        renderPointLoadsManager(state.plate.pointLoads, {
          minP: -60000,
          maxP: 80000,
          stepP: 500,
          spanX: state.plate.a,
          spanY: state.plate.b,
          is2D: true,
          createDefault: n => ({
            P: 12000,
            xFrac: [0.5, 0.25, 0.75, 0.35, 0.65][n % 5],
            yFrac: [0.5, 0.35, 0.65, 0.7, 0.3][n % 5]
          })
        });
      } else if (state.structure === 'truss') {
        loadingControls.appendChild(makeNumericSlider('Uniform Distributed Load w', 0, 25000, 500, state.truss.udl, 'distLoad', v => { state.truss.udl = v; }));
        renderPointLoadsManager(state.truss.pointLoads, {
          minP: -150000,
          maxP: 200000,
          stepP: 2000,
          minPos: 0.1,
          maxPos: 0.9,
          spanX: state.truss.span,
          is2D: false,
          createDefault: n => ({
            P: 30000,
            posFrac: Math.min(0.85, Math.max(0.15, ((n + 1) / (n + 2))))
          })
        });
      }
    } else {
      loadingTitleEl.textContent = 'Dynamic Modal Analysis';
      const grid = document.createElement('div');
      grid.className = 'mode-btn-grid';
      const labels = state.structure === 'plate'
        ? ['(1,1)', '(2,1)', '(1,2)', '(2,2)']
        : ['Mode 1', 'Mode 2', 'Mode 3', 'Mode 4'];
      labels.forEach((lbl, idx) => {
        const b = document.createElement('button');
        b.className = 'mode-choice-btn' + (state.selectedMode === idx ? ' active' : '');
        b.textContent = lbl;
        b.addEventListener('click', () => {
          state.selectedMode = idx;
          rebuildSidebar();
          updateTelemetry();
          Diagrams.render(diagCanvas, state, cachedResult);
        });
        grid.appendChild(b);
      });
      loadingControls.appendChild(grid);

      loadingControls.appendChild(makeSlider('Animation Speed', 0.2, 3.0, 0.1, state.animSpeed, null, v => { state.animSpeed = v; }, v => v.toFixed(1) + '×'));
      loadingControls.appendChild(makeSlider('Manual Phase φ', 0, Math.PI * 2, 0.05, state.phase % (Math.PI * 2), null, v => {
        state.playing = false;
        state.phase = v;
        updatePlayButton();
      }, v => `${Math.round((v * 180) / Math.PI)}°`));
    }

    updateDiagramTabLabels();
    updateHUDHeaders();
  }

  function updateDiagramTabLabels() {
    const t1 = document.getElementById('diag-tab-1');
    const t2 = document.getElementById('diag-tab-2');
    if (state.structure === 'simply-supported' || state.structure === 'fixed-end') {
      t1.textContent = 'Shear & Moment Diagrams';
      t2.textContent = 'Deflection & Section Stress';
    } else if (state.structure === 'plate') {
      t1.textContent = 'Centerline w(x) & σₓ(x)';
      t2.textContent = 'Transverse w(y) & von Mises';
    } else {
      t1.textContent = 'Member Axial Stress';
      t2.textContent = 'Bottom Chord Deflection';
    }
  }

  function updateHUDHeaders() {
    const titleEl = document.getElementById('hud-title');
    const subEl = document.getElementById('hud-sub');
    const camPresets = document.getElementById('camera-presets');
    const hintEl = document.getElementById('viewport-hint');
    const playHud = document.getElementById('playback-hud');

    const viewTag = state.view === '3d' ? '3D' : '2D';
    const modeTag = state.mode === 'static' ? 'Static Analysis' : 'Dynamic Modal Analysis';

    if (state.structure === 'simply-supported') {
      titleEl.textContent = `Simply Supported Beam (${viewTag})`;
      subEl.textContent = `Pin–Roller • ${modeTag}`;
    } else if (state.structure === 'fixed-end') {
      const bcName = state.beam.fixedType === 'cantilever' ? 'Cantilever (Fixed–Free)' : 'Fixed–Fixed (Both Clamped)';
      titleEl.textContent = `Fixed-End Beam (${viewTag})`;
      subEl.textContent = `${bcName} • ${modeTag}`;
    } else if (state.structure === 'plate') {
      const bcName = state.plate.bc === 'ssss' ? 'Simply Supported (SSSS)' : 'Clamped All Edges (CCCC)';
      titleEl.textContent = `Flat Rectangular Plate (${viewTag})`;
      subEl.textContent = `${bcName} • ${modeTag}`;
    } else {
      const topName = state.truss.topology === 'pratt' ? '2D Pratt Truss' : state.truss.topology === 'warren' ? '2D Warren Truss' : '3D Space Truss';
      titleEl.textContent = `${topName} (${viewTag})`;
      subEl.textContent = `Direct Stiffness FEA • ${modeTag}`;
    }

    camPresets.classList.toggle('hidden', state.view !== '3d');
    hintEl.textContent = state.view === '3d'
      ? 'Left-drag: Orbit • Right-drag / Shift-drag: Pan • Scroll: Zoom'
      : '2D Orthographic Engineering View • Switch to 3D for interactive orbit';
    playHud.classList.toggle('hidden', state.mode !== 'modal');
  }

  function updatePlayButton() {
    const btn = document.getElementById('btn-play-pause');
    btn.innerHTML = state.playing ? '&#10074;&#10074; Pause' : '&#9654; Play';
  }

  function updateTelemetry() {
    if (!cachedResult) return;
    const setKPI = (idx, label, val) => {
      document.getElementById(`kpi${idx}-label`).textContent = label;
      document.getElementById(`kpi${idx}-value`).textContent = val;
    };
    const sfCard = document.getElementById('kpi-sf-card');
    const reactEl = document.getElementById('reactions-summary');
    const modeBadge = document.getElementById('hud-mode-badge');

    let sf = Infinity;
    let modes = [];

    if (state.structure === 'simply-supported' || state.structure === 'fixed-end') {
      const st = cachedResult.static;
      modes = cachedResult.modal.modes;
      sf = st.safetyFactor;
      setKPI(1, 'Max Deflection |w|', U.format('deflection', st.maxDeflAbs));
      setKPI(2, 'Max Bending Stress', U.format('stress', st.maxBendStress));
      setKPI(3, 'Max Shear Stress', U.format('stress', st.maxShearStress));
      const rx = st.reactions;
      const bc = state.structure === 'simply-supported' ? 'simply-supported' : state.beam.fixedType;
      if (bc === 'simply-supported') {
        reactEl.textContent = `Reactions: Rₐ = ${U.format('force', rx.RA)} | Rᵦ = ${U.format('force', rx.RB)}`;
      } else if (bc === 'cantilever') {
        reactEl.textContent = `Root Reactions: Rₐ = ${U.format('force', rx.RA)} | Mₐ = ${U.format('moment', rx.MA)}`;
      } else {
        reactEl.textContent = `Rₐ=${U.format('force', rx.RA)} | Rᵦ=${U.format('force', rx.RB)} | Mₐ=${U.format('moment', rx.MA)}`;
      }
    } else if (state.structure === 'plate') {
      const st = cachedResult.static;
      modes = cachedResult.modal.modes;
      sf = st.safetyFactor;
      setKPI(1, 'Max Deflection |w|', U.format('deflection', st.maxDeflAbs));
      setKPI(2, 'Max von Mises Stress', U.format('stress', st.maxVM));
      setKPI(3, 'Max σₓ / σᵧ', `${U.formatNum('stress', st.maxSx, 1)} / ${U.format('stress', st.maxSy, 1)}`);
      reactEl.textContent = `Plate Rigidity D = ${(st.D / 1e3).toFixed(2)} kN·m | Thickness t = ${U.format('smallLength', st.t)}`;
    } else if (state.structure === 'truss') {
      modes = cachedResult.modes;
      sf = cachedResult.safetyFactor;
      setKPI(1, 'Max Nodal Defl |u|', U.format('deflection', cachedResult.maxDeflAbs));
      setKPI(2, 'Max Tension (+σ)', U.format('stress', cachedResult.maxTension));
      setKPI(3, 'Max Compr (−σ)', U.format('stress', Math.abs(cachedResult.maxCompression)));
      const totalRy = cachedResult.supportReactions.reduce((s, r) => s + r.Ry, 0);
      reactEl.textContent = `Nodes: ${cachedResult.nodes.length} | Members: ${cachedResult.members.length} | ΣRᵧ = ${U.format('force', totalRy)}`;
    }

    // Safety Factor card status
    sfCard.classList.remove('status-ok', 'status-warn', 'status-danger');
    if (!Number.isFinite(sf) || sf > 999) {
      setKPI(4, 'Safety Factor', '∞ (Low Stress)');
      sfCard.classList.add('status-ok');
    } else if (sf < 1.0) {
      setKPI(4, 'Safety Factor', `${sf.toFixed(2)} (YIELD!)`);
      sfCard.classList.add('status-danger');
    } else if (sf < 1.5) {
      setKPI(4, 'Safety Factor', `${sf.toFixed(2)} (Low)`);
      sfCard.classList.add('status-warn');
    } else {
      setKPI(4, 'Safety Factor', sf.toFixed(2));
      sfCard.classList.add('status-ok');
    }

    // Active / Fundamental natural frequency
    const activeMode = modes[Math.min(state.selectedMode, Math.max(0, modes.length - 1))];
    if (activeMode) {
      const fIdx = state.mode === 'modal' ? activeMode.label : 'Natural Freq f₁';
      const fVal = state.mode === 'modal' ? activeMode.freq : modes[0].freq;
      setKPI(5, fIdx, `${fVal.toFixed(2)} Hz`);
      modeBadge.textContent = `${activeMode.label} • f = ${activeMode.freq.toFixed(2)} Hz (T = ${(activeMode.period * 1000).toFixed(1)} ms)`;
    } else {
      setKPI(5, 'Natural Freq', '—');
    }
  }

  function updateColorbar() {
    if (!cachedResult) return;
    const cbTitle = document.getElementById('cb-title');
    const cbGrad = document.getElementById('cb-gradient');
    const cbMax = document.getElementById('cb-max');
    const cbMid = document.getElementById('cb-mid');
    const cbMin = document.getElementById('cb-min');

    if (state.mode === 'modal') {
      const isPlate = state.structure === 'plate';
      cbGrad.classList.toggle('diverging', !isPlate);
      cbTitle.textContent = isPlate ? 'Rel. Stress' : 'Rel. Stress';
      cbMax.textContent = isPlate ? '1.00' : '+1.0 (T)';
      cbMid.textContent = isPlate ? '0.50' : '0.0';
      cbMin.textContent = isPlate ? '0.00' : '-1.0 (C)';
      return;
    }

    const uLbl = U.label('stress');
    if (state.structure === 'plate') {
      cbGrad.classList.remove('diverging');
      const maxV = U.fromSI('stress', cachedResult.static.maxVM);
      cbTitle.textContent = `σ_vm (${uLbl})`;
      cbMax.textContent = maxV.toFixed(1);
      cbMid.textContent = (maxV * 0.5).toFixed(1);
      cbMin.textContent = '0.0';
    } else if (state.structure === 'truss') {
      cbGrad.classList.add('diverging');
      const maxV = U.fromSI('stress', cachedResult.maxAbsStress);
      cbTitle.textContent = `Axial (${uLbl})`;
      cbMax.textContent = '+' + maxV.toFixed(1);
      cbMid.textContent = '0.0';
      cbMin.textContent = '-' + maxV.toFixed(1);
    } else {
      cbGrad.classList.add('diverging');
      const maxV = U.fromSI('stress', cachedResult.static.maxBendStress);
      cbTitle.textContent = `σ_x (${uLbl})`;
      cbMax.textContent = '+' + maxV.toFixed(1);
      cbMid.textContent = '0.0';
      cbMin.textContent = '-' + maxV.toFixed(1);
    }
  }

  // ==================== NAVIGATION & CONTROLS ====================
  function showPage(page) {
    state.page = page;
    welcomeView.classList.toggle('hidden', page !== 'welcome');
    simView.classList.toggle('hidden', page !== 'simulator');
    document.getElementById('btn-welcome-toggle').textContent =
      page === 'welcome' ? 'Open Simulator' : 'Welcome & Equations';
    if (page === 'simulator') {
      rebuildSidebar();
      solveCurrent();
    }
  }

  function setStructure(struct) {
    state.structure = struct;
    state.selectedMode = 0;
    document.querySelectorAll('#structure-tabs .tab-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.structure === struct);
    });
    if (state.page !== 'simulator') {
      showPage('simulator');
    } else {
      rebuildSidebar();
      solveCurrent();
    }
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('#mode-toggle .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    if (mode === 'modal') {
      state.playing = true;
      updatePlayButton();
    }
    rebuildSidebar();
    solveCurrent();
  }

  function setView(view) {
    state.view = view;
    document.querySelectorAll('#view-toggle .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.view === view);
    });
    updateHUDHeaders();
    Renderer.render(mainCanvas, state, cachedResult);
  }

  function setUnit(unit) {
    state.unit = unit;
    U.setSystem(unit);
    document.querySelectorAll('#unit-toggle .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.unit === unit);
    });
    updateMaterialReadout();
    rebuildSidebar();
    solveCurrent();
  }

  // Bind Topbar & Welcome buttons
  document.getElementById('btn-go-welcome').addEventListener('click', () => showPage('welcome'));
  document.getElementById('btn-welcome-toggle').addEventListener('click', () => {
    showPage(state.page === 'welcome' ? 'simulator' : 'welcome');
  });
  document.getElementById('btn-launch-sim').addEventListener('click', () => {
    setMode('static');
    showPage('simulator');
  });
  document.getElementById('btn-launch-modal').addEventListener('click', () => {
    setMode('modal');
    showPage('simulator');
  });

  document.querySelectorAll('.quick-card').forEach(card => {
    card.addEventListener('click', () => {
      setView(card.dataset.view || '3d');
      setStructure(card.dataset.launch);
    });
  });

  document.querySelectorAll('#structure-tabs .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => setStructure(btn.dataset.structure));
  });
  document.querySelectorAll('#mode-toggle .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });
  document.querySelectorAll('#view-toggle .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });
  document.querySelectorAll('#unit-toggle .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => setUnit(btn.dataset.unit));
  });

  // Material select
  matSelect.addEventListener('change', () => {
    state.materialId = matSelect.value;
    updateMaterialReadout();
    solveCurrent();
  });

  // Display controls
  const exagSlider = document.getElementById('exaggeration-slider');
  const exagVal = document.getElementById('exaggeration-val');
  exagSlider.addEventListener('input', () => {
    state.display.exaggeration = parseFloat(exagSlider.value);
    exagVal.textContent = state.display.exaggeration.toFixed(1) + '×';
    Renderer.render(mainCanvas, state, cachedResult);
  });
  document.getElementById('chk-undeformed').addEventListener('change', e => {
    state.display.showUndeformed = e.target.checked;
    Renderer.render(mainCanvas, state, cachedResult);
  });
  document.getElementById('chk-stress-colors').addEventListener('change', e => {
    state.display.showStress = e.target.checked;
    Renderer.render(mainCanvas, state, cachedResult);
  });
  document.getElementById('chk-labels').addEventListener('change', e => {
    state.display.showLabels = e.target.checked;
    Renderer.render(mainCanvas, state, cachedResult);
  });

  // Diagram tabs
  document.querySelectorAll('#diagram-tabs .diag-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.diagTab = btn.dataset.diag;
      document.querySelectorAll('#diagram-tabs .diag-tab').forEach(b => b.classList.toggle('active', b === btn));
      Diagrams.render(diagCanvas, state, cachedResult);
    });
  });

  // Camera presets
  document.querySelectorAll('#camera-presets button').forEach(btn => {
    btn.addEventListener('click', () => {
      Renderer.setPreset(btn.dataset.cam);
      Renderer.render(mainCanvas, state, cachedResult);
    });
  });

  // Play / Pause dynamic oscillation
  document.getElementById('btn-play-pause').addEventListener('click', () => {
    state.playing = !state.playing;
    updatePlayButton();
  });

  // ==================== 3D ORBIT / PAN / ZOOM INTERACTION ====================
  let dragMode = null;
  let lastMouse = { x: 0, y: 0 };

  mainCanvas.addEventListener('contextmenu', e => e.preventDefault());
  mainCanvas.addEventListener('mousedown', e => {
    if (state.view !== '3d') return;
    dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
    lastMouse = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('mouseup', () => { dragMode = null; });
  window.addEventListener('mousemove', e => {
    if (!dragMode || state.view !== '3d') return;
    const dx = e.clientX - lastMouse.x;
    const dy = e.clientY - lastMouse.y;
    lastMouse = { x: e.clientX, y: e.clientY };

    if (dragMode === 'orbit') {
      Renderer.camera.yaw += dx * 0.008;
      Renderer.camera.pitch = Math.max(-1.45, Math.min(1.52, Renderer.camera.pitch + dy * 0.008));
    } else {
      Renderer.camera.panX += dx;
      Renderer.camera.panY += dy;
    }
    Renderer.render(mainCanvas, state, cachedResult);
  });
  mainCanvas.addEventListener('wheel', e => {
    if (state.view !== '3d') return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.09 : 0.92;
    Renderer.camera.zoom = Math.max(0.45, Math.min(2.8, Renderer.camera.zoom * factor));
    Renderer.render(mainCanvas, state, cachedResult);
  }, { passive: false });

  // Resize handling
  window.addEventListener('resize', () => {
    if (state.page === 'simulator') {
      Renderer.render(mainCanvas, state, cachedResult);
      Diagrams.render(diagCanvas, state, cachedResult);
    }
  });

  // ==================== ANIMATION LOOP ====================
  function animate(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    if (state.page === 'simulator' && state.mode === 'modal' && state.playing) {
      state.phase = (state.phase + dt * 3.8 * state.animSpeed) % (Math.PI * 2);
      Renderer.render(mainCanvas, state, cachedResult);
    }
    requestAnimationFrame(animate);
  }

  // Initialize
  populateMaterials();
  rebuildSidebar();
  requestAnimationFrame(animate);
})();
