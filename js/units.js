// Unit system conversion & formatting utilities (internal storage is always SI: m, N, Pa, kg/m³)
window.StructSim = window.StructSim || {};

window.StructSim.Units = (function () {
  const FT_PER_M = 3.280839895;
  const IN_PER_M = 39.37007874;
  const LBF_PER_N = 0.2248089431;
  const KIP_PER_KN = 0.2248089431;
  const PSI_PER_PA = 0.0001450377377;
  const KSI_PER_MPA = 0.1450377377;
  const LBF_FT3_PER_KGM3 = 0.06242796058;

  const systems = {
    SI: {
      name: 'SI',
      length: { label: 'm', fromSI: v => v, toSI: v => v, decimals: 2 },
      smallLength: { label: 'mm', fromSI: v => v * 1000, toSI: v => v / 1000, decimals: 1 },
      deflection: { label: 'mm', fromSI: v => v * 1000, toSI: v => v / 1000, decimals: 3 },
      area: { label: 'cm²', fromSI: v => v * 1e4, toSI: v => v / 1e4, decimals: 2 },
      inertia: { label: 'cm⁴', fromSI: v => v * 1e8, toSI: v => v / 1e8, decimals: 1 },
      force: { label: 'kN', fromSI: v => v / 1000, toSI: v => v * 1000, decimals: 2 },
      distLoad: { label: 'kN/m', fromSI: v => v / 1000, toSI: v => v * 1000, decimals: 2 },
      moment: { label: 'kN·m', fromSI: v => v / 1000, toSI: v => v * 1000, decimals: 2 },
      pressure: { label: 'kPa', fromSI: v => v / 1000, toSI: v => v * 1000, decimals: 2 },
      stress: { label: 'MPa', fromSI: v => v / 1e6, toSI: v => v * 1e6, decimals: 2 },
      modulus: { label: 'GPa', fromSI: v => v / 1e9, toSI: v => v * 1e9, decimals: 1 },
      density: { label: 'kg/m³', fromSI: v => v, toSI: v => v, decimals: 0 },
      freq: { label: 'Hz', fromSI: v => v, toSI: v => v, decimals: 2 }
    },
    US: {
      name: 'US',
      length: { label: 'ft', fromSI: v => v * FT_PER_M, toSI: v => v / FT_PER_M, decimals: 2 },
      smallLength: { label: 'in', fromSI: v => v * IN_PER_M, toSI: v => v / IN_PER_M, decimals: 2 },
      deflection: { label: 'in', fromSI: v => v * IN_PER_M, toSI: v => v / IN_PER_M, decimals: 4 },
      area: { label: 'in²', fromSI: v => v * IN_PER_M * IN_PER_M, toSI: v => v / (IN_PER_M * IN_PER_M), decimals: 2 },
      inertia: { label: 'in⁴', fromSI: v => v * Math.pow(IN_PER_M, 4), toSI: v => v / Math.pow(IN_PER_M, 4), decimals: 1 },
      force: { label: 'kip', fromSI: v => (v / 1000) * KIP_PER_KN, toSI: v => (v / KIP_PER_KN) * 1000, decimals: 2 },
      distLoad: { label: 'kip/ft', fromSI: v => ((v / 1000) * KIP_PER_KN) / FT_PER_M, toSI: v => (v * FT_PER_M / KIP_PER_KN) * 1000, decimals: 2 },
      moment: { label: 'kip·ft', fromSI: v => (v / 1000) * KIP_PER_KN * FT_PER_M, toSI: v => (v / (KIP_PER_KN * FT_PER_M)) * 1000, decimals: 2 },
      pressure: { label: 'psi', fromSI: v => v * PSI_PER_PA, toSI: v => v / PSI_PER_PA, decimals: 2 },
      stress: { label: 'ksi', fromSI: v => (v / 1e6) * KSI_PER_MPA, toSI: v => (v / KSI_PER_MPA) * 1e6, decimals: 2 },
      modulus: { label: 'ksi', fromSI: v => (v / 1e6) * KSI_PER_MPA, toSI: v => (v / KSI_PER_MPA) * 1e6, decimals: 0 },
      density: { label: 'lb/ft³', fromSI: v => v * LBF_FT3_PER_KGM3, toSI: v => v / LBF_FT3_PER_KGM3, decimals: 1 },
      freq: { label: 'Hz', fromSI: v => v, toSI: v => v, decimals: 2 }
    }
  };

  let current = 'SI';

  function setSystem(sys) {
    if (systems[sys]) current = sys;
  }

  function getSystem() {
    return current;
  }

  function getDef(quantity) {
    return systems[current][quantity];
  }

  function fromSI(quantity, val) {
    return systems[current][quantity].fromSI(val);
  }

  function toSI(quantity, val) {
    return systems[current][quantity].toSI(val);
  }

  function label(quantity) {
    return systems[current][quantity].label;
  }

  function format(quantity, valSI, extraDecimals) {
    const def = systems[current][quantity];
    const v = def.fromSI(valSI);
    const dec = extraDecimals !== undefined ? extraDecimals : def.decimals;
    if (!Number.isFinite(v)) return '—';
    const abs = Math.abs(v);
    if (abs > 0 && abs < Math.pow(10, -dec) && abs < 1e-2) {
      return v.toExponential(2) + ' ' + def.label;
    }
    return v.toFixed(dec) + ' ' + def.label;
  }

  function formatNum(quantity, valSI, extraDecimals) {
    const def = systems[current][quantity];
    const v = def.fromSI(valSI);
    const dec = extraDecimals !== undefined ? extraDecimals : def.decimals;
    if (!Number.isFinite(v)) return '—';
    return v.toFixed(dec);
  }

  return { setSystem, getSystem, getDef, fromSI, toSI, label, format, formatNum };
})();
