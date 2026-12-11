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
    follow: 'From a word in a Transformer to electrons in a transistor',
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
        step: 5,
        gate: true
      }
    ],
    sources: [
      ['Vaswani et al., “Attention Is All You Need” (2017)', 'https://arxiv.org/abs/1706.03762'],
      ['Tensor cores, D = A × B + C (Cornell Virtual Workshop, Tesla V100)', 'https://cvw.cac.cornell.edu/gpu-architecture/gpu-example-tesla-v100/tensor_cores'],
      ['HBM3E: 1024-bit interface per stack (Siemens EDA blog)', 'https://blogs.sw.siemens.com/semiconductor-packaging/2026/04/24/hbm3e-hbm4-ic-design-guide/'],
      ['JEDEC HBM4: 2,048-bit interface (All About Circuits)', 'https://www.allaboutcircuits.com/news/jedec-officially-releases-hbm4-memory-standard'],
      ['DRAM precharge, charge sharing, sensing and restore (HiRA, arXiv 2209.10198)', 'https://arxiv.org/abs/2209.10198'],
      ['Reticle limit, 858 mm² (Semiconductor Engineering)', 'https://semiengineering.com/are-larger-reticle-sizes-on-the-horizon'],
      ['TSMC N2: first GAA nanosheet node (TechSpot)', 'https://www.techspot.com/news/110755-tsmc-2nm-n2-process-officially-enters-volume-production.html']
    ]
  },

  automotive: {
    name: 'Electric vehicle',
    tagline: 'Turning battery energy into motion',
    follow: 'From battery DC to electrons in a silicon-carbide transistor',
    levels: [
      {
        id: 'vehicle', name: 'Electric vehicle', scale: 'a few metres',
        lede: 'The battery under the floor stores energy as DC; the motor needs three-phase AC. The traction inverter between them decides how much of that energy reaches the wheels.',
        points: [
          ['Battery pack', 'Many cells under the floor, delivering a high DC voltage.'],
          ['Drive unit', 'Motor, gearbox and traction inverter, often in one housing at the axle.'],
          ['Traction inverter', 'Converts the battery’s DC into the three-phase AC the motor runs on.'],
          ['Wheels', 'Usually driven through a fixed reduction gear.']
        ],
        next: 'Click the highlighted drive unit.', step: 1
      },
      {
        id: 'drive', name: 'Drive unit', scale: 'tens of centimetres',
        lede: 'With the inverter lid lifted: three power modules switch the battery voltage onto the three motor phases, a capacitor smooths the DC input and a control board decides when each switch turns on.',
        points: [
          ['Power modules', 'One per phase here; each holds the switching transistors.'],
          ['DC-link capacitor', 'Keeps the battery voltage steady while the switches chop it.'],
          ['Control and gate-driver board', 'Computes the switching pattern and drives the transistor gates.'],
          ['Busbars and coolant', 'Thick copper carries the phase currents to the motor; liquid carries the heat away.']
        ],
        next: 'Click the middle power module.', step: 2
      },
      {
        id: 'module', name: 'Power module', scale: 'about ten centimetres',
        lede: 'Silicon-carbide dies sit on a ceramic substrate with copper on both sides, wired with bond wires and mounted on a cooled baseplate.',
        points: [
          ['SiC MOSFET dies', 'Several in parallel per switch to share the current.'],
          ['Ceramic substrate', 'Insulates the high voltage from the cooler while letting heat through.'],
          ['Bond wires and terminals', 'Carry the current from the top of each die to the busbars.'],
          ['Baseplate', 'Spreads heat into the coolant.']
        ],
        next: 'Click a SiC die.', step: 3
      },
      {
        id: 'sicdie', name: 'SiC MOSFET die', scale: 'a few millimetres',
        lede: 'A power die is one transistor made of many identical cells in parallel. Source and gate are on top; the drain is the whole back side, so current flows straight through the die.',
        points: [
          ['Source metal', 'Covers most of the top; the bond wires land here.'],
          ['Gate pad and runners', 'Spread the gate signal to every cell.'],
          ['Transistor cells', 'Repeated stripes; together they carry the full current.'],
          ['Drain', 'The back of the die, soldered to the substrate.']
        ],
        next: 'Click a row of cells to cut through one.'
      },
      {
        id: 'trench', name: 'Trench MOSFET cell', scale: 'a few micrometres',
        lede: 'A vertical transistor: the gate sits in a trench, the channel forms along the trench wall, and electrons travel down through the thick drift layer to the drain on the back.',
        points: [
          ['Trench gate', 'Insulated by oxide; its voltage opens or closes the channel.'],
          ['Channel', 'Forms vertically in the p-body, right along the trench wall.'],
          ['Drift layer', 'Holds off the high voltage when the switch is off; SiC’s stronger breakdown field lets it be thinner.'],
          ['Drain', 'Collects the electrons on the back side.']
        ],
        next: 'Toggle the gate, then follow Step 4.', step: 4, gate: true
      }
    ],
    sources: [
      ['Traction inverter converts battery DC to three-phase AC (DigiKey)', 'https://www.digikey.at/en/articles/how-to-design-in-sic-mosfets-to-improve-ev-traction-inverter-efficiency'],
      ['Bandgap: Si 1.1 eV, SiC 3.3 eV; breakdown field ~10× (DigiKey)', 'https://www.digikey.com/en/articles/use-sic-and-gan-power-components-ev-design-requirements'],
      ['Higher breakdown field → thinner device → lower on-resistance; vertical trench channel (DigiKey)', 'https://www.digikey.com/en/articles/how-to-reduce-losses-in-high-power-applications'],
      ['Model 3 (2018): first in-house inverter with SiC MOSFETs (IDTechEx)', 'https://www.advancedbatteriesresearch.com/articles/23080/teslas-innovative-power-electronics-the-silicon-carbide-inverter'],
      ['800 V systems and SiC (STMicroelectronics)', 'https://newsroom.st.com/media-center/press-item.html/p4416.html']
    ]
  },

  robotics: {
    name: 'Robot',
    tagline: 'Precise motion from many small motors',
    follow: 'From a joint command to electrons in the motor driver',
    levels: [
      {
        id: 'arm', name: 'Robot arm', scale: 'about a metre',
        lede: 'Every joint is its own small machine: a motor, a gearbox, a position sensor and a driver board. A humanoid robot multiplies this by dozens of joints that must all react in real time.',
        points: [
          ['Joints', 'Each one is an actuator that turns current into torque.'],
          ['Links', 'Rigid segments between the joints.'],
          ['Gripper', 'The tool at the end.'],
          ['Controller', 'Plans the motion and sends each joint its target.']
        ],
        next: 'Click the highlighted elbow joint.', step: 1
      },
      {
        id: 'actuator', name: 'Joint actuator', scale: 'about ten centimetres',
        lede: 'Pulled apart along its axis: the motor turns fast with little torque, the gear reducer trades speed for torque, the encoder reads the angle and the driver board decides the current.',
        points: [
          ['Motor', 'Coils on the stator, magnets on the rotor.'],
          ['Gear reducer', 'Many motor turns become one slow, strong turn of the output.'],
          ['Encoder', 'Measures the rotor angle so the driver knows where it is.'],
          ['Driver board', 'Reads the encoder and the phase currents, then switches the power transistors.']
        ],
        next: 'Click the driver board.', step: 2
      },
      {
        id: 'driver', name: 'Motor-driver board', scale: 'a few centimetres',
        lede: 'A small round board behind the motor: a microcontroller runs the control loops, a gate driver turns its signals into gate voltages, and six power transistors form three half-bridges for the three motor phases.',
        points: [
          ['Microcontroller (MCU)', 'Runs the current, speed and position loops.'],
          ['Gate driver', 'Converts logic signals into the gate drive the power transistors need.'],
          ['Six power transistors', 'Three half-bridges, one per motor phase — silicon MOSFETs or GaN FETs.'],
          ['Current-sense resistors', 'Tell the MCU how much current flows in each phase.']
        ],
        next: 'Click the microcontroller.', step: 4
      },
      {
        id: 'mcu', name: 'Microcontroller die', scale: 'a few millimetres',
        lede: 'A whole small computer on one die: a CPU core, memory, and the peripherals that make motor control fast — PWM timers and analog-to-digital converters.',
        points: [
          ['CPU core', 'Computes the control law every cycle.'],
          ['Flash and SRAM', 'Hold the program and its working data.'],
          ['PWM timers', 'Produce the precisely timed switching signals.'],
          ['ADCs', 'Turn the measured currents into numbers.']
        ],
        next: 'Click the CPU core.', step: 3
      },
      {
        id: 'logic', name: 'Logic transistor', scale: 'tens to hundreds of nanometres',
        lede: 'The CPU core is built from logic transistors, drawn here as a simple planar MOSFET: a gate over a thin oxide, with source and drain on either side.',
        points: [
          ['Gate', 'Its voltage opens or closes the channel.'],
          ['Gate oxide', 'A thin insulator between gate and silicon.'],
          ['Source and drain', 'Where electrons enter and leave.'],
          ['Contacts', 'Connect the transistor to the wiring above.']
        ],
        next: 'Toggle the gate, then follow Step 5.', step: 5, gate: true
      }
    ],
    sources: [
      ['Joint servo drive: encoder, phase currents, FOC, transistor bridge (Humanoid Guide)', 'https://humanoid.guide/?p=18306'],
      ['Control-loop layers; about 40 servo motors in a humanoid; GaN vs MOSFET drives (Texas Instruments)', 'https://ti.com/document-viewer/lit/html/snoaab3'],
      ['MCU controls three half-bridges for a three-phase motor (Electronic Design)', 'https://www.electronicdesign.com/technologies/power/video/55360272/electronic-design-ti-pushes-gan-power-devices-to-drive-motor-joints-in-humanoid-robots'],
      ['Example joint driver: MCU, gate driver, six MOSFETs, shunts, magnetic encoder (Circuit Digest)', 'https://circuitdigest.com/news/robot-dog-gets-12-homemade-actuators-each-with-a-custom-foc-driver-and-3d-printed-gearbox']
    ]
  },

  aerospace: {
    name: 'Satellite',
    tagline: 'Computing where radiation never stops',
    follow: 'From a cosmic ray to a flipped bit — and how it is caught',
    levels: [
      {
        id: 'satellite', name: 'Satellite', scale: 'a few metres',
        lede: 'Solar arrays, an antenna, a radiator, and a body wrapped in insulation. Inside, the avionics must keep computing correctly while energetic particles pass through them.',
        points: [
          ['Solar arrays', 'Power the spacecraft.'],
          ['Antenna', 'Links to the ground.'],
          ['Radiator', 'Rejects heat into space.'],
          ['Avionics', 'The flight computer and its electronics, inside the body.']
        ],
        next: 'Click the exposed avionics box.', step: 1
      },
      {
        id: 'avionics', name: 'Avionics box', scale: 'tens of centimetres',
        lede: 'A card cage: separate boards for power, processing, memory and input/output plug into a common backplane.',
        points: [
          ['Processor board', 'Runs the flight software.'],
          ['Memory board', 'Protected with error detection and correction (EDAC).'],
          ['Power board', 'Converts the bus power for the electronics.'],
          ['I/O boards', 'Talk to sensors, thrusters and the radio.']
        ],
        next: 'Click the raised processor board.'
      },
      {
        id: 'board', name: 'Processor board', scale: 'about ten centimetres',
        lede: 'A radiation-tolerant processor in a ceramic package, with memory and a programmable logic device beside it.',
        points: [
          ['Processor', 'Designed or screened to tolerate radiation.'],
          ['Memory chips', 'Their contents are checked and corrected continuously.'],
          ['FPGA', 'Programmable logic, often protected by redundancy.'],
          ['Connectors', 'To the backplane.']
        ],
        next: 'Click the processor.'
      },
      {
        id: 'procdie', name: 'Processor die', scale: 'about a centimetre',
        lede: 'Cores, caches and memory controllers. SRAM is generally the circuit most sensitive to upsets, so the large arrays are guarded by error-correcting codes.',
        points: [
          ['Cores', 'Execute the flight software.'],
          ['SRAM caches', 'Dense arrays of storage cells — the most sensitive area.'],
          ['Memory controller with EDAC', 'Corrects bit errors on the fly.'],
          ['I/O', 'Links to the rest of the board.']
        ],
        next: 'Click the SRAM array.', step: 4
      },
      {
        id: 'sram', name: 'Storage node under a particle strike', scale: 'around a micrometre',
        lede: 'A heavy ion crosses the silicon and leaves a dense trail of electron–hole pairs. The charge collected at a transistor’s drain can be enough to flip the bit stored there.',
        points: [
          ['Ion track', 'The particle loses energy by freeing electrons along its path.'],
          ['Electrons and holes', 'Separate in the junction’s electric field; the electrons are collected at the drain.'],
          ['Storage node', 'If the collected charge is large enough, its voltage flips.'],
          ['Transistors', 'The same as on Earth — what changes is the environment.']
        ],
        next: 'Watch the strike, then follow Steps 2 and 3.', step: 2
      }
    ],
    sources: [
      ['Space radiation: trapped belts, galactic cosmic rays, solar particle events (NASA)', 'https://ntrs.nasa.gov/api/citations/20130000281/downloads/20130000281.pdf'],
      ['Heavy-ion strike: electron–hole pairs, current pulse, SRAM upset (US patent 9236354)', 'https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9236354'],
      ['SRAMs are generally the most sensitive circuits to SEUs (OSTI report 1238670)', 'https://www.osti.gov/pages/servlets/purl/1238670'],
      ['Single event upset defined (NASA)', 'https://ntrs.nasa.gov/api/citations/19890014178/downloads/19890014178.pdf'],
      ['TMR, majority voting and scrubbing (US patent 12608257)', 'https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12608257'],
      ['Total ionizing dose: oxide-trapped charge and threshold shift (NASA, Xapsos 2023)', 'https://ntrs.nasa.gov/api/citations/20230001467/downloads/20230001467-Xapsos-2023-IEEE-Paper-LWS.pdf'],
      ['TID in MOS oxides (IEEE TechNav)', 'https://technav.ieee.org/topic/total-ionizing-dose/']
    ]
  }
};

window.SYSTEM_STACK_ORDER = ['ai', 'automotive', 'robotics', 'aerospace'];
