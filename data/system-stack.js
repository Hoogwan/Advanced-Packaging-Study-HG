// System Stack — one application traced from the building down to a single transistor.
// Each level is drawn in 3D by js/system-view.js (procedural geometry, schematic, not to scale
// between levels). Text is kept generic: no vendor-specific layouts.
//
//   id       route segment (#/system/<app>/<id>)
//   scale    order of magnitude only
//   step     which "Follow one calculation" step this level connects to (1-5)
window.SYSTEM_STACK = {
  ai: {
    name: 'AI data center',
    tagline: 'Training and serving large language models',
    levels: [
      {
        id: 'datacenter',
        name: 'Data center hall',
        scale: 'tens of metres',
        lede: 'Rows of racks, a coolant loop and a power busway. Every rack here is doing the same thing: multiplying matrices for a neural network.',
        points: [
          ['Rack rows', 'Thousands of accelerators work as one machine; the network between racks matters as much as the chips.'],
          ['Coolant loop', 'Supply and return lines carry liquid to the racks; AI racks are dense enough that air alone struggles.'],
          ['Coolant distribution units', 'Separate the facility water from the loop that runs through the racks.'],
          ['Power busway', 'Feeds each rack from overhead.']
        ],
        next: 'Click the highlighted rack to go inside.',
        step: 1
      },
      {
        id: 'rack',
        name: 'Rack',
        scale: '≈ 2 m tall',
        lede: 'A rack stacks compute trays, network switch trays and power shelves, with a coolant manifold running down the back.',
        points: [
          ['Compute trays', 'Each tray carries accelerators (GPUs), CPUs and network ports.'],
          ['Switch trays', 'Connect the GPUs in different trays so the rack behaves like one large accelerator.'],
          ['Power shelves', 'Convert facility power to the voltages the trays use.'],
          ['Coolant manifold', 'Vertical supply and return pipes with a quick-connect hose to every tray.']
        ],
        next: 'Click the highlighted compute tray.'
      },
      {
        id: 'tray',
        name: 'Compute tray',
        scale: 'under a metre',
        lede: 'A board with accelerators and CPUs, each under a cold plate. One cold plate is lifted so you can see the package below.',
        points: [
          ['Accelerators', 'The GPU packages: compute die and HBM memory on one interposer.'],
          ['Cold plates', 'Liquid runs through a metal plate pressed onto each package.'],
          ['CPUs and their memory', 'Run the operating system and feed work to the GPUs.'],
          ['Network ports', 'Electrical or optical links to the switches.']
        ],
        next: 'Click the uncovered GPU package.'
      },
      {
        id: 'package',
        name: 'Package',
        scale: 'several centimetres',
        lede: 'The compute die sits beside stacks of HBM on a silicon interposer, all on an organic package substrate. This is where advanced packaging lives.',
        points: [
          ['Compute die', 'Does the arithmetic.'],
          ['HBM stacks', 'DRAM dies stacked on a base die and joined by through-silicon vias; they hold the model weights.'],
          ['Silicon interposer', 'Fine wiring between the HBM and the compute die, thousands of lanes wide.'],
          ['Package substrate', 'Fans the connections out to the board through solder balls.']
        ],
        next: 'Click the compute die — or follow the data out of HBM in Step 3.',
        explorer: 'cowos',
        step: 3
      },
      {
        id: 'die',
        name: 'Compute die',
        scale: 'up to ≈ 26 × 33 mm (one reticle field)',
        lede: 'Seen from above, most of the die is a grid of identical compute units. Cache sits in the middle; the memory interfaces line the edges facing the HBM.',
        points: [
          ['Compute units', 'Repeated many times; each one runs its own share of the work.'],
          ['Shared L2 cache', 'On-chip memory that keeps recently used data close.'],
          ['HBM interfaces', 'The physical layer that talks to the HBM stacks across the interposer.'],
          ['I/O', 'Links to other chips and to the host CPU.']
        ],
        next: 'Click a compute unit.'
      },
      {
        id: 'unit',
        name: 'Compute unit',
        scale: 'around a millimetre (order of magnitude)',
        lede: 'Inside one compute unit: tensor cores for matrix math, vector units, a large register file, local memory and the schedulers that keep them busy.',
        points: [
          ['Tensor cores', 'Hardware for small matrix multiply-accumulates, D = A × B + C.'],
          ['Register file', 'The fastest storage, right next to the arithmetic.'],
          ['L1 / shared memory', 'A scratchpad shared by the threads running on this unit.'],
          ['Schedulers', 'Pick which group of threads issues the next instruction.']
        ],
        next: 'Click a tensor core to see what it is built from.',
        step: 2
      },
      {
        id: 'transistor',
        name: 'Transistor',
        scale: 'tens of nanometres',
        lede: 'At the 2 nm class, the transistor is a gate-all-around device: the gate wraps completely around a stack of horizontal silicon nanosheets. Turn the gate on and electrons flow from source to drain.',
        points: [
          ['Gate', 'Its voltage decides whether the channel conducts.'],
          ['Nanosheet channels', 'Stacked horizontal sheets of silicon; the gate surrounds each one for tight control.'],
          ['Source and drain', 'Where electrons enter and leave.'],
          ['Contacts and first metal layers', 'Wire the transistor into gates, adders and multipliers.']
        ],
        next: 'Toggle the gate, then follow Step 5.',
        step: 5
      }
    ]
  }
};

// Applications that will get their own stack later.
window.SYSTEM_STACK_NEXT = ['Robotics', 'Aerospace', 'Automotive'];

// Sources for the facts stated on the System Stack page.
window.SYSTEM_STACK_SOURCES = [
  ['Vaswani et al., “Attention Is All You Need” (2017)', 'https://arxiv.org/abs/1706.03762'],
  ['Tensor cores, D = A × B + C (Cornell Virtual Workshop, Tesla V100)', 'https://cvw.cac.cornell.edu/gpu-architecture/gpu-example-tesla-v100/tensor_cores'],
  ['HBM3E: 1024-bit interface per stack (Siemens EDA blog)', 'https://blogs.sw.siemens.com/semiconductor-packaging/2026/04/24/hbm3e-hbm4-ic-design-guide/'],
  ['JEDEC HBM4: 2,048-bit interface (All About Circuits)', 'https://www.allaboutcircuits.com/news/jedec-officially-releases-hbm4-memory-standard'],
  ['DRAM precharge, charge sharing, sensing and restore (HiRA, arXiv 2209.10198)', 'https://arxiv.org/abs/2209.10198'],
  ['Reticle limit, 858 mm² (Semiconductor Engineering)', 'https://semiengineering.com/are-larger-reticle-sizes-on-the-horizon'],
  ['TSMC N2: first GAA nanosheet node (TechSpot)', 'https://www.techspot.com/news/110755-tsmc-2nm-n2-process-officially-enters-volume-production.html']
];
