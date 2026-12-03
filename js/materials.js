// Engineering material presets (stored internally in SI: E in Pa, rho in kg/m³, yield in Pa)
window.StructSim = window.StructSim || {};

window.StructSim.Materials = {
  steel: {
    id: 'steel',
    name: 'Structural Steel (A36)',
    E: 200e9,
    nu: 0.30,
    rho: 7850,
    yieldStrength: 250e6,
    color: '#94a3b8',
    notes: 'High stiffness & ductility; standard structural framing steel.'
  },
  aluminum: {
    id: 'aluminum',
    name: 'Aluminum (6061-T6)',
    E: 68.9e9,
    nu: 0.33,
    rho: 2700,
    yieldStrength: 276e6,
    color: '#cbd5e1',
    notes: 'Lightweight aerospace/structural alloy; ~1/3 stiffness of steel.'
  },
  titanium: {
    id: 'titanium',
    name: 'Titanium (Ti-6Al-4V)',
    E: 114e9,
    nu: 0.34,
    rho: 4430,
    yieldStrength: 880e6,
    color: '#a1a1aa',
    notes: 'High strength-to-weight ratio; corrosion-resistant alloy.'
  },
  concrete: {
    id: 'concrete',
    name: 'Concrete (Normal Weight)',
    E: 30e9,
    nu: 0.20,
    rho: 2400,
    yieldStrength: 30e6,
    color: '#9ca3af',
    notes: 'Linear-elastic approximation (compressive strength shown; weak in tension).'
  },
  timber: {
    id: 'timber',
    name: 'Timber (Douglas Fir)',
    E: 12.5e9,
    nu: 0.35,
    rho: 530,
    yieldStrength: 40e6,
    color: '#c29b6c',
    notes: 'Isotropic approximation along grain; lightweight natural composite.'
  },
  acrylic: {
    id: 'acrylic',
    name: 'Acrylic (PMMA)',
    E: 3.2e9,
    nu: 0.37,
    rho: 1180,
    yieldStrength: 65e6,
    color: '#bae6fd',
    notes: 'Low-stiffness polymer; ideal for visualizing large elastic deflections.'
  },
  custom: {
    id: 'custom',
    name: 'Custom Material',
    E: 100e9,
    nu: 0.30,
    rho: 5000,
    yieldStrength: 200e6,
    color: '#a5b4fc',
    notes: 'User-defined isotropic linear-elastic material properties.'
  }
};
