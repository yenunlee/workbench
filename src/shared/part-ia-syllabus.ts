export type PartIAPaperCode = '1P1' | '1P2' | '1P3' | '1P4';

export type SyllabusTopic = {
  id: string;
  code: string;
  title: string;
};

export type SyllabusTopicGroup = {
  title?: string;
  topics: SyllabusTopic[];
};

export type SyllabusSection = {
  id: string;
  title: string;
  part?: string;
  note?: string;
  groups: SyllabusTopicGroup[];
};

export type SyllabusModule = {
  id: string;
  paper: PartIAPaperCode;
  title: string;
  shortTitle: string;
  sourceUrl: string;
  sections: SyllabusSection[];
};

export type QuestionDatabaseTopicPreset = {
  id: string;
  paper: PartIAPaperCode;
  label: string;
  topicIds: string[];
  topicCodes: string[];
};

const generatedTopics = (prefix: string, titles: string[]): SyllabusTopic[] => titles.map((title, index) => {
  const code = `${prefix}-${String(index + 1).padStart(2, '0')}`;
  return { id: code, code, title };
});

const codedTopics = (scope: string, values: Array<[string, string]>): SyllabusTopic[] => values.map(([code, title]) => ({
  id: `${scope}-${code}`,
  code,
  title,
}));

const group = (topics: SyllabusTopic[], title?: string): SyllabusTopicGroup => ({ title, topics });

export const partIaSyllabus: SyllabusModule[] = [
  {
    id: '1p1-mechanical-vibrations',
    paper: '1P1',
    title: 'Mechanical Vibrations',
    shortTitle: 'Vibrations',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p1%3A-mechanical-vibrations',
    sections: [
      {
        id: 'mv-intro',
        title: 'Introductory material',
        groups: [group(codedTopics('1P1-MV', [
          ['a', 'Masses, rigid bodies, rotors, springs and dashpots; electrical tuned-circuit analogies'],
          ['b', 'Differential equations for linear mechanical systems'],
        ]))],
      },
      {
        id: 'mv-first-order',
        title: 'First-order systems',
        groups: [group(codedTopics('1P1-MV', [
          ['d', 'Response to step, ramp and impulse inputs'],
          ['e', 'Response to harmonic excitation'],
          ['f', 'Complex exponential notation for harmonic response'],
        ]))],
      },
      {
        id: 'mv-second-order',
        title: 'Second-order systems',
        groups: [group(codedTopics('1P1-MV', [
          ['h', 'Step and impulse response; free vibration and damped simple harmonic motion'],
          ['i', 'Response to harmonic excitation'],
          ['j', 'Damping factor, logarithmic decrement and loss factor'],
        ]))],
      },
      {
        id: 'mv-multi-dof',
        title: 'Systems with two or more degrees of freedom',
        groups: [group(codedTopics('1P1-MV', [
          ['l', 'Degrees of freedom'],
          ['m', 'Matrix equations of motion; mass and stiffness matrices'],
          ['n', 'Natural frequencies and mode shapes'],
          ['o', 'Eigenvalues and eigenvectors'],
          ['p', 'Free vibration and modal superposition'],
          ['q', 'Harmonic excitation'],
          ['r', 'Vibration isolation and absorption'],
        ]))],
      },
    ],
  },
  {
    id: '1p1-mechanics',
    paper: '1P1',
    title: 'Mechanics',
    shortTitle: 'Mechanics',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p1%3A-mechanics',
    sections: [
      {
        id: 'mechanics-introduction',
        title: 'Introduction',
        groups: [group(codedTopics('1P1-MEC', [
          ['I1', "Newton's laws of motion"],
          ['I2', 'Units'],
          ['I3', 'Forces'],
          ['I4', 'Free-body diagrams'],
          ['I5', 'Frames of reference'],
        ]))],
      },
      {
        id: 'mechanics-particle-kinematics',
        title: 'Kinematics of particles',
        groups: [group(codedTopics('1P1-MEC', [
          ['KP1', 'Cartesian coordinates'],
          ['KP2', 'Polar coordinates'],
          ['KP3', 'Intrinsic coordinates'],
          ['KP4', 'Differentiation of a unit vector'],
          ['KP5', 'Velocity and acceleration in different coordinate systems'],
          ['KP6', 'Numerical differentiation'],
          ['KP7', 'Relative position, velocity and acceleration'],
        ]))],
      },
      {
        id: 'mechanics-particle-dynamics',
        title: 'Dynamics of particles',
        groups: [group(codedTopics('1P1-MEC', [
          ['DP1', "Newton's laws applied to particles"],
          ['DP2', "D'Alembert force for a particle"],
          ['DP3', 'Equations of motion'],
          ['DP4', 'Numerical solution methods'],
          ['DP5', 'Conservation of energy'],
          ['DP6', 'Potential energy, equilibrium and stability'],
          ['DP7', 'Linear momentum'],
          ['DP8', 'Variable-mass systems'],
          ['DP9', 'Angular momentum'],
          ['DP10', 'Satellite motion in circular and elliptical orbits'],
        ]))],
      },
      {
        id: 'mechanics-rigid-kinematics',
        title: 'Kinematics of rigid bodies',
        groups: [group(codedTopics('1P1-MEC', [
          ['KRB1', 'Relative motion'],
          ['KRB2', 'Angular velocity as a vector'],
          ['KRB3', 'Rotating reference frames'],
          ['KRB4', 'Instantaneous centres for planar motion'],
        ]))],
      },
      {
        id: 'mechanics-rigid-dynamics',
        title: 'Dynamics of rigid bodies',
        groups: [group(codedTopics('1P1-MEC', [
          ['DRB1', 'Centre of mass of a rigid body'],
          ['DRB2', 'Moment of inertia of a planar rigid body'],
          ['DRB3', 'Rigid-body dynamics about a fixed axis'],
          ['DRB4', "D'Alembert forces and moments for planar rigid-body motion"],
          ['DRB5', 'Linear and angular momentum in planar rigid-body motion'],
          ['DRB6', 'Kinetic energy of translating and rotating planar bodies'],
          ['DRB7', 'Impact problems in plane motion'],
        ]))],
      },
    ],
  },
  {
    id: '1p1-thermofluid-mechanics',
    paper: '1P1',
    title: 'Thermofluid Mechanics',
    shortTitle: 'Thermofluids',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p1%3A-thermofluid-mechanics',
    sections: [
      {
        id: 'tf-introduction',
        part: 'Part I · Fluid mechanics',
        title: 'Introduction to thermofluid mechanics',
        groups: [group(generatedTopics('TF-IN', [
          'Significance of fluid mechanics and thermodynamics',
          'Definition and behaviour of fluids',
          'Forces in fluids',
          'Fluid-dynamics terminology',
        ]))],
      },
      {
        id: 'tf-fluid-statics',
        part: 'Part I · Fluid mechanics',
        title: 'Fluid statics (hydrostatics)',
        groups: [group(generatedTopics('TF-FS', [
          'Basic hydrostatic equations',
          'Pressure variation with depth',
          'Manometers and barometers',
          'Forces on submerged bodies',
          "Buoyancy and Archimedes' principle",
        ]))],
      },
      {
        id: 'tf-control-volume',
        part: 'Part I · Fluid mechanics',
        title: 'Control-volume approach',
        groups: [group(generatedTopics('TF-CV', [
          'Systems and control volumes',
          'Conservation of mass in control volumes',
        ]))],
      },
      {
        id: 'tf-momentum',
        part: 'Part I · Fluid mechanics',
        title: 'Steady momentum equation',
        groups: [group(generatedTopics('TF-SM', [
          "Newton's second law for control volumes",
          'Steady momentum equation in two dimensions',
        ]))],
      },
      {
        id: 'tf-bernoulli',
        part: 'Part I · Fluid mechanics',
        title: "Bernoulli's equation",
        groups: [group(generatedTopics('TF-BE', [
          "Derivation of Bernoulli's equation",
          'Venturi, discharge and flow-measurement applications',
          'Open-channel flows',
        ]))],
      },
      {
        id: 'tf-curved-streamlines',
        part: 'Part I · Fluid mechanics',
        title: 'Curved streamlines',
        groups: [group(generatedTopics('TF-CS', [
          'Coandă effect',
          'Magnus effect',
          'Circulation and lift',
        ]))],
      },
      {
        id: 'tf-fundamentals',
        part: 'Part II · Thermodynamics',
        title: 'Introduction and fundamental concepts',
        groups: [group(generatedTopics('TF-TH', [
          'Scope of thermodynamics',
          'Classical and molecular thermodynamics',
          'Thermodynamic systems, properties and state',
          'Thermodynamic equilibrium and the two-property rule',
        ]))],
      },
      {
        id: 'tf-first-law',
        part: 'Part II · Thermodynamics',
        title: 'First law of thermodynamics',
        groups: [group(generatedTopics('TF-FL', [
          'Work, heat and energy',
          'First law for a closed system',
          'Cyclic and adiabatic processes',
        ]))],
      },
      {
        id: 'tf-property-relations',
        part: 'Part II · Thermodynamics',
        title: 'Property relations and ideal gases',
        groups: [group(generatedTopics('TF-PR', [
          'Pure substances and phases',
          'Enthalpy and specific heat capacities',
          'Perfect and semi-perfect ideal-gas relations',
        ]))],
      },
      {
        id: 'tf-perfect-gas-processes',
        part: 'Part II · Thermodynamics',
        title: 'First-law applications to perfect gases',
        groups: [group(generatedTopics('TF-PG', [
          'Isobaric, isochoric and isothermal processes',
          'Adiabatic compression and expansion',
          'Polytropic processes',
        ]))],
      },
      {
        id: 'tf-second-law',
        part: 'Part II · Thermodynamics',
        title: 'Second law of thermodynamics',
        groups: [group(generatedTopics('TF-SL', [
          'Reversible and irreversible processes',
          'Kelvin–Planck and Clausius statements',
          'Heat engines, refrigerators and heat pumps',
          'Cycle efficiency and coefficient of performance',
          'Carnot cycle',
        ]))],
      },
      {
        id: 'tf-temperature',
        part: 'Part II · Thermodynamics',
        title: 'Temperature',
        groups: [group(generatedTopics('TF-TE', [
          'Zeroth law of thermodynamics',
          'Empirical and perfect-gas temperature scales',
          'Thermodynamic temperature and its measurement',
        ]))],
      },
      {
        id: 'tf-entropy',
        part: 'Part II · Thermodynamics',
        title: 'Entropy',
        groups: [group(generatedTopics('TF-EN', [
          'First- and second-law revision',
          'Clausius inequality',
          'Definition of entropy',
          'Entropy changes in reversible and irreversible processes',
        ]))],
      },
      {
        id: 'tf-entropy-applications',
        part: 'Part II · Thermodynamics',
        title: 'Application and interpretation of entropy',
        groups: [group(generatedTopics('TF-EA', [
          'Tds equations and entropy of a perfect gas',
          'Maximum entropy of isolated systems',
          'Molecular interpretation of entropy',
        ]))],
      },
      {
        id: 'tf-engines',
        part: 'Part II · Thermodynamics',
        title: 'Reciprocating internal-combustion engines',
        groups: [group(generatedTopics('TF-IC', [
          'Spark-ignition and compression-ignition engines',
          'Air-standard Otto and Diesel cycles',
          'Practical engine considerations',
        ]))],
      },
      {
        id: 'tf-flow-processes',
        part: 'Part II · Thermodynamics',
        title: 'Control volumes and steady-flow processes',
        groups: [
          group(generatedTopics('TF-FC', [
            'Mass conservation revisited',
            'First law for control volumes',
          ]), 'Control-volume analysis'),
          group(generatedTopics('TF-SF', [
            'Steady-flow energy equation',
            'Throttling, compressors and turbines',
          ]), 'Steady-flow processes'),
        ],
      },
      {
        id: 'tf-flow-second-law',
        part: 'Part II · Thermodynamics',
        title: 'Second law for control volumes',
        groups: [group(generatedTopics('TF-SC', [
          'Entropy changes in flow processes',
          'Steady reversible and irreversible flow',
          'Isentropic flow',
        ]))],
      },
      {
        id: 'tf-gas-turbines',
        part: 'Part II · Thermodynamics',
        title: 'Gas turbines and jet engines',
        groups: [group(generatedTopics('TF-GT', [
          'Air-standard Joule cycle',
          'Jet-engine analysis',
        ]))],
      },
    ],
  },
  {
    id: '1p2-structures',
    paper: '1P2',
    title: 'Structures',
    shortTitle: 'Structures',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p2%3A-structures',
    sections: [
      {
        id: 'structures-external-forces',
        title: 'External forces',
        groups: [
          group(generatedTopics('ST-EQ', ['Forces as vectors', 'Moments as vectors', 'Couples', 'Resultants', 'Equilibrium', 'Accuracy in structural mechanics']), 'Point forces, moments and couples'),
          group(generatedTopics('ST-DL', ['Forms of distributed load', 'Contact forces without friction', 'Contact forces with friction', 'Distributed friction']), 'Distributed loads and friction'),
          group(generatedTopics('ST-SU', ['Pin joints', 'Roller supports', 'Built-in or encastré supports', 'Catalogue of support options', 'Free-body diagrams']), 'Supports and free-body diagrams'),
        ],
      },
      {
        id: 'structures-internal-forces',
        title: 'Internal forces',
        groups: [
          group(generatedTopics('ST-TR', ['Method of joints', 'Method of sections', 'Simplifications for planar pin-jointed trusses', 'Superposition', 'Symmetry']), 'Pin-jointed trusses'),
          group(generatedTopics('ST-BM', ['Beams with transverse loading', 'Free-body diagrams with shear forces and bending moments', 'Arches']), 'Shear forces and bending moments'),
          group(generatedTopics('ST-PS', ['Two-dimensional plane stress in thin-walled shells', 'Thin-walled shells with uniform stress']), 'Stress'),
        ],
      },
      {
        id: 'structures-deflection',
        title: 'Deflection and structural design',
        groups: [
          group(generatedTopics('ST-CA', ['Cables under concentrated loads', 'Cables under distributed loads']), 'Cables and compatibility'),
          group(generatedTopics('ST-PF', ['Statically determinate frames', "Strains, Hooke's law and bar extensions", 'Internal states of stress']), 'Pin-jointed frame deflection'),
          group(generatedTopics('ST-DD', ['Drawing displacement diagrams', 'Using displacement diagrams for real structures', 'Interpreting displacement diagrams']), 'Displacement diagrams'),
          group(generatedTopics('ST-VW', ['Real work', 'Virtual-work derivation for pin-jointed frames', 'Virtual work for extensions and nodal displacements', 'Virtual work for forces and bar tensions']), 'Virtual work'),
          group(generatedTopics('ST-SD', ['Iterative design', 'Structural optimisation']), 'Structural design'),
        ],
      },
      {
        id: 'structures-beam-equilibrium',
        title: 'Equilibrium of beams',
        groups: [group(generatedTopics('ST-BE', [
          'Hypotheses and sign conventions',
          'Distortion produced by internal forces',
          'Free-body calculation of moment, shear and thrust',
          'Differential relationships between load, shear and moment',
          'Bending-moment diagrams',
          'Statical indeterminacy',
          'Beam case study',
        ]))],
      },
      {
        id: 'structures-beam-deflection',
        title: 'Deflection of straight elastic beams',
        groups: [group(generatedTopics('ST-BD', [
          'Curvature and integration of curvature for deflection',
          'Elastic-beam deflection by integration',
          'Superposition of deflection coefficients',
        ]))],
      },
      {
        id: 'structures-beam-stress',
        title: 'Stresses in elastic beams',
        groups: [group(generatedTopics('ST-BS', [
          'Basic geometric concepts',
          'Bending of rectangular beams',
          'Non-rectangular sections, centroids and second moments of area',
          'Use of section tables',
          'Combined bending moment and axial force',
          'Composite and reinforced-concrete beam stresses',
          'Shear stresses in beams',
        ]))],
      },
      {
        id: 'structures-buckling',
        title: 'Buckling of columns',
        groups: [group(generatedTopics('ST-BC', [
          'Buckling examples and hypotheses',
          'Euler columns, end conditions and effective length',
          'Critical stress',
          'Geometric imperfections',
          'Column design',
        ]))],
      },
    ],
  },
  {
    id: '1p2-materials',
    paper: '1P2',
    title: 'Materials',
    shortTitle: 'Materials',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p2%3A-materials',
    sections: [
      {
        id: 'materials-mechanics',
        title: 'Solid mechanics and stress analysis',
        groups: [group(generatedTopics('MA-SM', [
          'Elasticity and plasticity in design and manufacture',
          "Young's modulus, yield and tensile strength, ductility and hardness",
          'Material-property data and charts',
          "Hooke's law and three-dimensional stress–strain relations",
          'Nominal and true stress and strain',
          'Constrained deformation and thermal stress',
        ]))],
      },
      {
        id: 'materials-microstructure',
        title: 'Microstructural origin and control of properties',
        groups: [group(generatedTopics('MA-MI', [
          'Microstructure, crystallography and the physical basis of density',
          'Atomic bonding and the physical basis of elastic modulus',
          'Elastic properties of foams and composites',
          'Ideal strength, dislocations and polymer failure',
          'Strengthening mechanisms in metals',
          'Microstructural length scales',
        ]))],
      },
      {
        id: 'materials-failure',
        title: 'Fracture, fatigue, friction and wear',
        groups: [group(generatedTopics('MA-FF', [
          'Toughness, fracture toughness and fatigue fracture',
          'Brittle, ductile and fatigue micromechanisms in metals',
          'Fracture and fatigue analysis in design',
          'Weibull statistics for ceramic fracture',
          'Micromechanisms of friction and wear',
        ]))],
      },
      {
        id: 'materials-design',
        title: 'Materials in design',
        groups: [group(generatedTopics('MA-DE', [
          'Environmental impact and life-cycle analysis',
          'Stiffness- and strength-limited material selection',
          'Shape effects and multiple design constraints',
          'Manufacturing-process selection and batch cost estimation',
        ]))],
      },
    ],
  },
  {
    id: '1p3-electromagnetics',
    paper: '1P3',
    title: 'Physical Principles of Electronics and Electromagnetics',
    shortTitle: 'Electromagnetics',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p3%3A-physical-principles-of-electronics-and-electromagnetics',
    sections: [
      {
        id: 'em-electrostatics',
        part: 'Part I · Physical principles of electronics',
        title: 'Charge, electric fields and capacitance',
        groups: [group(generatedTopics('EM-ES', [
          'Charge and charge accumulation',
          "Coulomb's law and empirical electric-field derivation",
          'Electric fields of point, line and surface charges',
          'Dielectrics, polarisation charge and breakdown',
          'Electric flux density for simple geometries',
          "Scalar Gauss's law and flux conservation",
          'Electrostatic potential and voltage',
          'Capacitance of parallel-plate and coaxial geometries',
          'AC capacitance and capacitive reactance',
        ]))],
      },
      {
        id: 'em-current-magnetism',
        part: 'Part I · Physical principles of electronics',
        title: 'Current, magnetic fields and inductance',
        groups: [group(generatedTopics('EM-MG', [
          "Charge flow, Ohm's law and current",
          'Current density',
          'Resistance and resistivity',
          'Forces between current-carrying wires',
          'Magnetic flux density',
          'Biot–Savart law',
          'Fields around wires, loops and solenoids',
          "Scalar Ampère's law",
          'Magnetic flux and flux linkage',
          "Faraday's law of electromagnetic induction",
          'Self and mutual inductance',
          'AC inductance and inductive reactance',
        ]))],
      },
      {
        id: 'em-vector-electrostatics',
        part: 'Part II · Electromagnetics',
        title: 'Electrostatic systems',
        groups: [group(generatedTopics('EM-VE', [
          'Symmetry and the method of images',
          "Vector electric field and Gauss's law",
          'Energy storage in capacitors and electric fields',
          'Virtual-work force estimates at constant voltage',
        ]))],
      },
      {
        id: 'em-magnetic-materials',
        part: 'Part II · Electromagnetics',
        title: 'Magnetic systems and materials',
        groups: [group(generatedTopics('EM-MM', [
          'Purpose of magnetic materials',
          'Magnetic field strength and relative permeability',
          "Magnetomotive force and vector Ampère's law",
          'Non-linearity, saturation, magnetisation and hysteresis',
          'Permanent magnets',
          'Energy and forces in magnetic circuits',
          'Magnetic energy as the integral of H dB',
          'Forces between electromagnetic and permanent-magnet materials',
        ]))],
      },
    ],
  },
  {
    id: '1p3-digital',
    paper: '1P3',
    title: 'Digital Circuits and Information Processing',
    shortTitle: 'Digital circuits',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p3%3A-digital-circuits-and-information-processing',
    sections: [
      {
        id: 'digital-combinational',
        title: 'Digital fundamentals and combinational logic',
        groups: [group(generatedTopics('DG-CL', [
          'Logic gates and logic-circuit families',
          'NMOS and CMOS inverter and logic-gate circuits',
          'Boolean algebra, combinational logic and Karnaugh minimisation',
          'Gate delay, timing diagrams and hazards',
          'Introduction to VHDL',
        ]))],
      },
      {
        id: 'digital-sequential',
        title: 'Sequential logic and applications',
        groups: [group(generatedTopics('DG-SL', [
          "Number codes, hexadecimal, BCD, ASCII and two's complement",
          'RS and JK flip-flops, latches and counters',
          'Synchronous and asynchronous circuits, counters and shift registers',
          'Serial communication',
          'State diagrams and sequencer design',
          'Weighted-resistor and R–2R digital-to-analogue conversion',
          'Schmitt-trigger inputs',
          'Arithmetic logic circuits',
        ]))],
      },
      {
        id: 'digital-microprocessors',
        title: 'Introduction to microprocessors',
        groups: [group(generatedTopics('DG-MP', [
          'Simple microprocessor architecture',
          'RAM, ROM, address decoding and control signals',
          'PIC program development and registers',
          'PIC12F629/675 instruction set and addressing modes',
          'Machine code, assembly and higher-level languages',
        ]))],
      },
    ],
  },
  {
    id: '1p3-circuits-devices',
    paper: '1P3',
    title: 'Analysis of Circuits and Devices',
    shortTitle: 'Circuits & devices',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p3%3A-analysis-of-circuits-and-devices',
    sections: [
      {
        id: 'circuits-network-analysis',
        title: 'Circuit-analysis methods',
        groups: [group(generatedTopics('CD-NA', [
          'Mesh and nodal analysis',
          "Thévenin's and Norton's theorems",
          'Superposition',
        ]))],
      },
      {
        id: 'circuits-ac',
        title: 'Alternating-current circuits',
        groups: [group(generatedTopics('CD-AC', [
          'Impedance and complex-analysis techniques',
          'RLC circuits and resonance',
          'Power in resistive loads and RMS quantities',
        ]))],
      },
      {
        id: 'circuits-devices',
        title: 'Electronic devices and amplifiers',
        groups: [group(generatedTopics('CD-ED', [
          'Diode DC characteristics',
          'MOSFET DC characteristics',
          'Operating points, load lines and common-source graphical analysis',
          'Amplifiers, decibels, mid-band gain, bandwidth and coupling',
          'Linearised MOSFET model',
          'Common-source amplifier',
          'Ideal operational amplifiers in inverting and non-inverting configurations',
        ]))],
      },
      {
        id: 'circuits-power',
        title: 'AC power flow and transformers',
        groups: [
          group(generatedTopics('CD-PW', ['Real, reactive and apparent power', 'Power factor and correction', 'Solving AC circuits using real and reactive power']), 'AC power flow'),
          group(generatedTopics('CD-TR', ['Single-phase transformer operation', 'Transformer equivalent circuits']), 'Transformers'),
        ],
      },
    ],
  },
  {
    id: '1p4-mathematics',
    paper: '1P4',
    title: 'Mathematics',
    shortTitle: 'Mathematics',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p4%3A-mathematics',
    sections: [
      {
        id: 'math-vectors',
        part: 'Michaelmas term',
        title: 'Vectors',
        groups: [group(generatedTopics('MT-VE', [
          'Scalar and vector products',
          'Moment-of-force and angular-velocity vectors',
          'Scalar and vector triple products',
          'Applications of vector products',
          'Vector geometry and equations of lines and planes',
          'Determinants of 3×3 matrices',
        ]))],
      },
      {
        id: 'math-functions',
        part: 'Michaelmas term',
        title: 'Functions and complex numbers',
        groups: [group(generatedTopics('MT-FC', [
          'Hyperbolic functions',
          "Taylor's theorem and standard expansions",
          "Series, approximation, limits and L'Hôpital's rule",
          'Asymptotic behaviour for small and large arguments',
          'Complex arithmetic and Argand diagrams',
          "De Moivre's theorem and complex exponentials",
        ]))],
      },
      {
        id: 'math-ode',
        part: 'Michaelmas term',
        title: 'Ordinary differential equations',
        groups: [group(generatedTopics('MT-OD', [
          'First-order linear equations, integrating factors and separation',
          'Second-order ODEs, complementary functions and particular integrals',
          'Linear difference equations',
          'Introduction to partial derivatives',
        ]))],
      },
      {
        id: 'math-matrices',
        part: 'Michaelmas term',
        title: 'Matrices',
        groups: [group(generatedTopics('MT-MA', [
          'Matrices as linear transformations; range and null space',
          'Inverse of a 3×3 matrix',
          'Orthogonal coordinate changes and rotation matrices',
          'Symmetric, antisymmetric and orthogonal matrices',
          'Eigenvalues and eigenvectors of symmetric matrices',
          'Orthogonality and eigenvector expansion',
          'Matrix applications to small vibrations',
        ]))],
      },
      {
        id: 'math-linear-systems',
        part: 'Lent term',
        title: 'Steps, impulses and linear-system response',
        groups: [group(generatedTopics('MT-LS', [
          'Step and impulse functions and ODE system response',
          'Convolution for response to a general input',
        ]))],
      },
      {
        id: 'math-fourier',
        part: 'Lent term',
        title: 'Fourier series',
        groups: [group(generatedTopics('MT-FS', [
          'Sine and cosine series; range, symmetry and convergence',
          'Complex Fourier series and filtering interpretations',
        ]))],
      },
      {
        id: 'math-probability',
        part: 'Easter vacation',
        title: 'Probability',
        groups: [group(generatedTopics('MT-PR', [
          'Probability and conditional probability',
          'Permutations and combinations',
          'Mean, variance and standard deviation',
          'Discrete and continuous distributions',
          'Normal distribution and experimental errors',
        ]))],
      },
      {
        id: 'math-multivariable',
        part: 'Easter term',
        title: 'Functions of several variables',
        groups: [group(generatedTopics('MT-MV', [
          'Differentiation of multivariable functions',
          'Chain rule and implicit differentiation',
          'Gradient definition',
          'Stationary values and unconstrained extrema',
          'Taylor expansion of functions of two variables',
        ]))],
      },
      {
        id: 'math-laplace',
        part: 'Easter term',
        title: 'Laplace transforms',
        groups: [group(generatedTopics('MT-LT', [
          'Basic properties of Laplace transforms',
          'Solving initial-value ODEs with Laplace transforms',
        ]))],
      },
    ],
  },
  {
    id: '1p4-computing',
    paper: '1P4',
    title: 'Computing',
    shortTitle: 'Computing',
    sourceUrl: 'https://teaching.eng.cam.ac.uk/syllabus/part-ia/1p4%3A-computing',
    sections: [
      {
        id: 'computing-michaelmas',
        part: 'Michaelmas term',
        title: 'Python and computational foundations',
        groups: [group(generatedTopics('CP-MT', [
          'Jupyter and LaTeX for mathematical presentation',
          'Variables and assignment',
          'If, for and while control statements',
          'Types and floating-point arithmetic',
          'Functions',
          'Libraries',
          'Numerical computation and array processing',
          'Data plotting',
          'Code testing and error handling',
          'Algorithms',
          'Complexity',
          'Data structures',
          'Object-oriented design',
        ]))],
      },
      {
        id: 'computing-lent',
        part: 'Lent term',
        title: 'Collaborative software engineering',
        groups: [group(generatedTopics('CP-LT', [
          'Abstraction and modularisation',
          'Structured programming with functions',
          'Use of data structures',
          'Library functions and exception handling',
          'Programs split across multiple source files',
          'Git version control',
        ]))],
      },
    ],
  },
];

export const syllabusModulesForPaper = (paper: PartIAPaperCode) => partIaSyllabus.filter((module) => module.paper === paper);

export const syllabusTopicsForModule = (module: SyllabusModule) => module.sections.flatMap((section) => section.groups.flatMap((topicGroup) => topicGroup.topics));

export const syllabusTopicsForPaper = (paper: PartIAPaperCode) => syllabusModulesForPaper(paper).flatMap(syllabusTopicsForModule);

export const syllabusTopicLookup = new Map(partIaSyllabus.flatMap((module) => syllabusTopicsForModule(module).map((topic) => [topic.id, {
  ...topic,
  moduleId: module.id,
  moduleTitle: module.title,
  paper: module.paper,
}] as const)));

const topicPreset = (
  id: string,
  paper: PartIAPaperCode,
  label: string,
  sections: SyllabusSection[],
): QuestionDatabaseTopicPreset => {
  const topics = sections.flatMap((section) => section.groups.flatMap((topicGroup) => topicGroup.topics));
  return { id, paper, label, topicIds: topics.map((topic) => topic.id), topicCodes: topics.map((topic) => topic.code) };
};

export const questionDatabaseTopicPresets: QuestionDatabaseTopicPreset[] = partIaSyllabus.flatMap((module) => {
  if (module.id === '1p1-thermofluid-mechanics') {
    return [
      topicPreset('1p1-fluid-mechanics', module.paper, 'Fluid Mechanics', module.sections.filter((section) => section.part?.includes('Fluid mechanics'))),
      topicPreset('1p1-thermodynamics', module.paper, 'Thermodynamics', module.sections.filter((section) => section.part?.includes('Thermodynamics'))),
    ];
  }
  if (module.id === '1p3-electromagnetics') {
    return [
      topicPreset('1p3-physical-electronics', module.paper, 'Physical Principles of Electronics', module.sections.filter((section) => section.part?.includes('Physical principles of electronics'))),
      topicPreset('1p3-electromagnetics', module.paper, 'Electromagnetics', module.sections.filter((section) => section.part?.includes('Electromagnetics'))),
    ];
  }
  if (module.id === '1p4-mathematics') {
    return module.sections.map((section) => topicPreset(`1p4-${section.id}`, module.paper, section.title, [section]));
  }
  return [topicPreset(module.id, module.paper, module.title, module.sections)];
});

const mathematicsTopicEvidence: Array<[string, RegExp]> = [
  ['Vectors', /(?:\\mathbf\{|\bvector(?:s|ial)?\b|scalar product|vector product|cross product|dot product|triple product|equation of (?:a )?(?:line|plane))/i],
  ['Functions and complex numbers', /(?:\bcomplex (?:number|variable|plane)|argand|de moivre|taylor(?:'s)? (?:series|theorem|expansion)|l['’]?h[oô]pital|hyperbolic|asymptot|\blimit\b)/i],
  ['Ordinary differential equations', /(?:ordinary differential|difference equation|integrating factor|complementary function|particular integral|general solution|first[- ]order|second[- ]order)/i],
  ['Matrices', /(?:\\begin\{(?:b|p|v)?matrix\}|\bmatri(?:x|ces)\b|eigenvalue|eigenvector|null space|linear transformation|orthogonal transformation)/i],
  ['Steps, impulses and linear-system response', /(?:\blinear system\b|step response|impulse response|convolution|unit step|unit impulse)/i],
  ['Fourier series', /(?:fourier|sine series|cosine series|fourier coefficient)/i],
  ['Probability', /(?:\bprobability\b|conditional probability|random variable|standard deviation|\bvariance\b|normal distribution|permutation|combination)/i],
  ['Functions of several variables', /(?:partial derivative|\\partial|\bgradient\b|\\nabla|stationary (?:point|value)|unconstrained extrem|multivariable|function(?:s)? of (?:two|several) variables|implicit differentiation|chain rule|contours? of constant)/i],
  ['Laplace transforms', /(?:laplace transform|inverse laplace)/i],
];

/**
 * Select the single 1P4 syllabus section that a question is fundamentally
 * assessing. Evidence from later-taught sections wins over prerequisite
 * techniques: for example, a gradient question remains Functions of several
 * variables even when it also uses vectors.
 */
export function dominantPartIa1P4Topic(
  text: string,
  syllabusCodes: string[],
  storedTopics: string[] = [],
): string | null {
  const paperPresets = questionDatabaseTopicPresets.filter((preset) => preset.paper === '1P4');
  const normalizedStoredTopics = storedTopics.map((topic) => topic.trim().toLowerCase());

  // A single detailed stored topic represents an explicit user edit and must
  // remain authoritative. Broad legacy labels are intentionally excluded.
  if (storedTopics.length === 1) {
    const explicitPreset = paperPresets.find((preset) => (
      preset.label.toLowerCase() === normalizedStoredTopics[0]
    ));
    if (explicitPreset) return explicitPreset.label;
  }

  const codeSet = new Set(syllabusCodes);
  if (syllabusCodes.some((code) => code.startsWith('CP-'))) return 'Computing';

  const evidencedTopics = new Set<string>();
  for (const preset of paperPresets) {
    if (preset.label === 'Computing') continue;
    const acceptedCodes = new Set([...preset.topicIds, ...preset.topicCodes]);
    if (syllabusCodes.some((code) => acceptedCodes.has(code))) evidencedTopics.add(preset.label);
  }
  for (const [label, pattern] of mathematicsTopicEvidence) {
    if (pattern.test(text)) evidencedTopics.add(label);
  }

  // Presets follow teaching order, so searching backwards implements the
  // requested latest-essential-topic precedence without exposing every
  // prerequisite as an additional category.
  const mathematicsPresets = paperPresets.filter((preset) => preset.label !== 'Computing');
  return [...mathematicsPresets].reverse().find((preset) => evidencedTopics.has(preset.label))?.label
    ?? (codeSet.size ? null : 'Mathematics');
}

export const partIaSyllabusTopicCount = partIaSyllabus.reduce((count, module) => count + syllabusTopicsForModule(module).length, 0);
