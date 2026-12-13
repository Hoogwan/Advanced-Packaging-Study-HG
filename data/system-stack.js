// System Stack — one application traced from the building down to a single transistor.
// Each level is drawn in 3D by js/system-view.js or in 2D by js/system-2d.js / js/system-2d-compute.js
// (schematic, not to scale between levels). Text is kept generic: no vendor-specific layouts.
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
        id: 'datacenter', short: 'Data center',
        name: 'Data center hall',
        scale: 'tens of metres',
        lede: 'Rows of racks, a coolant loop and a power busway. Every rack here is doing the same thing: multiplying matrices for a neural network — at the bottom, just multiply-and-add, repeated trillions of times a second. Go down level by level to see one of them.',
        points: [
          ['Rack rows', 'Thousands of accelerators work as one machine; the network between racks matters as much as the chips.'],
          ['Coolant loop', 'Supply and return lines carry liquid to the racks; AI racks are dense enough that air alone struggles.'],
          ['Coolant distribution units', 'Separate the facility water from the loop that runs through the racks.'],
          ['Power busway', 'Feeds each rack from overhead.']
        ],
        next: 'Click the highlighted rack to go inside.'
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
        id: 'tray', short: 'Tray', name: 'Compute tray', scale: '1U high, rack-wide', mode: '2d', view2d: 'tray',
        lede: 'One 1U tray holds two Grace Blackwell Superchip boards: each has one Grace CPU and two Blackwell GPUs, linked by NVLink-C2C. Network cards and storage sit at the front; NVLink connectors, power and coolant at the back.',
        points: [
          ['2 Grace CPUs + 4 Blackwell GPUs', 'Two superchip boards, each 1 CPU + 2 GPUs.'],
          ['Cold plates', 'Liquid from the rack manifold flows through plates on every CPU and GPU.'],
          ['Front: ConnectX NICs, BlueField-3, E1.S NVMe', 'The GPU network, management/storage network and local storage.'],
          ['Rear: NVLink connectors', 'Wire the GPUs to the NVLink switch trays.']
        ],
        next: 'Click the pulsing GPU to open its package.'
      },
      {
        id: 'package', short: 'Package', name: 'GPU package', scale: 'several centimetres', mode: '2d', view2d: 'package', explorer: 'cowos',
        lede: 'Two reticle-sized compute dies and eight HBM3E stacks on a CoWoS-L interposer — an RDL interposer with silicon bridges under the die edges. Press play to watch data move through it.',
        points: [
          ['Compute dies ×2', 'Joined by a 10 TB/s die-to-die link so they act as one GPU.'],
          ['HBM3E stacks ×8', 'Four per die; 8 DRAM dies on a base die, joined by TSVs.'],
          ['Silicon bridges', 'Carry the densest connections: die-to-die and die-to-HBM.'],
          ['Substrate and balls', 'Connect the package to the board.']
        ],
        next: 'Click the dies or HBM to look inside a compute die.'
      },
      {
        id: 'die', short: 'Die', name: 'GPU die', build: 'die', scale: '≈ 815 mm² (V100)', mode: '2d', view2d: 'die', wide: true,
        lede: 'Inside a compute die: dozens of identical streaming multiprocessors (SMs) around a shared L2 cache. Shown with Volta V100, the GPU NVIDIA documented in the most detail, from the die down to the tensor core.',
        points: [],
        next: 'Press play, or click the red SM to open it.'
      },
      {
        id: 'sm', name: 'SM', build: 'unit', scale: 'one of 80 SMs', mode: '2d', view2d: 'sm', wide: true,
        lede: 'One streaming multiprocessor: four processing blocks, each with its scheduler, registers, ordinary cores and two tensor cores.',
        points: [],
        next: 'Press play, or click the red tensor core.'
      },
      {
        id: 'tensorcore', short: 'Tensor core', name: 'Tensor core', build: 'unit', scale: '8 per SM', mode: '2d', view2d: 'tensorcore', wide: true,
        lede: 'A tensor core multiplies two 4×4 matrices and adds a third — 64 multiplies and 64 adds — in one clock.',
        points: [],
        next: 'Press play, or click a square on the floor.'
      },
      {
        id: 'multiplier', name: 'Multiplier', build: 'unit', scale: 'thousands of gates', mode: '2d', view2d: 'multiplier', wide: true,
        lede: 'What one small cube does: a multiplier made of AND gates and adders. A 4-bit version you can play with.',
        points: [],
        next: 'Press play, or click the bits.'
      },
      {
        id: 'gate', short: 'Gate', name: 'Logic gate', build: 'transistor', scale: '6 transistors', mode: '2d', view2d: 'gate', wide: true,
        lede: 'One AND gate of the multiplier, built from six transistors.',
        points: [],
        next: 'Press play, or flip A and B.'
      },
      {
        id: 'adventure', short: 'Electrons', name: 'Electron’s adventure', build: 'package', scale: 'from millimetres down to nanometres', mode: '2d', view2d: 'adventure',
        lede: 'Now ride along with real electrons. Follow one bit of a model weight from an HBM cell, down a TSV, across the interposer, down the wiring of the compute die into a transistor — and the result back into memory.',
        points: [],
        next: 'Press play, or pick a chapter.'
      }
    ],
    sources: [
      ['Vaswani et al., “Attention Is All You Need” (2017)', 'https://arxiv.org/abs/1706.03762'],
      ['Branch Education (YouTube channel) — the data-center-to-transistor zoom and the multiplier / tensor-core story that inspired this page', 'https://www.youtube.com/channel/UCdp4_l1vPmpN-gDbUwhaRUQ'],
      ['GB200 compute tray: 2 Grace CPUs + 4 Blackwell GPUs, cold plates, NVLink at the rear (NVIDIA DGX GB200 user guide)', 'https://docs.nvidia.com/dgx/dgxgb200-user-guide/hardware.html'],
      ['Tray networking and storage at the front (NVIDIA DGX SuperPOD GB200 reference)', 'https://docs.nvidia.com/dgx-superpod/reference-architecture-scalable-infrastructure-gb200/latest/dgx-superpod-components.html'],
      ['Grace uses LPDDR5X memory (NVIDIA)', 'https://www.nvidia.com/en-gb/data-center/grace-cpu-superchip/'],
      ['Blackwell: two reticle-limited dies, 10 TB/s NV-HBI, eight HBM3E stacks (The Register)', 'https://www.theregister.com/on-prem/2024/03/18/nvidia-turns-up-the-ai-heat-with-1200w-blackwell-gpus/1215461?td=rt-9b'],
      ['Four HBM3E stacks per die, 1024-bit interface each (Yahoo Tech)', 'https://www.yahoo.com/tech/nvidia-next-gen-ai-gpu-203759267.html'],
      ['GB100 uses CoWoS-L (bridges) rather than a monolithic silicon interposer (TechInsights)', 'https://www.techinsights.com/ja/node/59718'],
      ['Tensor cores, D = A × B + C; 8 per SM in 4 processing blocks; 64 FMA per clock (Cornell Virtual Workshop, Tesla V100)', 'https://cvw.cac.cornell.edu/gpu-architecture/gpu-example-tesla-v100/tensor_cores'],
      ['GV100: 6 GPCs, 84 SMs (80 in Tesla V100), 42 TPCs, eight 512-bit memory controllers; per SM 64 FP32 / 64 INT32 / 32 FP64 cores, 8 tensor cores (NVIDIA, Inside Volta)', 'https://developer.nvidia.com/blog/?p=7832'],
      ['V100: 815 mm², 21 billion transistors; per SM 256 KB register file, 128 KB L1/shared memory (NVIDIA, OLCF Volta workshop slides)', 'https://www.olcf.ornl.gov/wp-content/uploads/2018/12/summit_workshop_Volta-Architecture.pdf'],
      ['Volta sub-cores each feed two 4×4×4 tensor cores; 84 SMs designed for yield (Tom’s Hardware, Hot Chips 2017)', 'https://www.tomshardware.com/news/nvidia-volta-gv100-gpu-ai,35297.html'],
      ['One tensor core = 64 FMA per clock, 1,024 FLOPs per clock per SM (AnandTech)', 'https://www.anandtech.com/show/11367'],
      ['Tesla V100 SXM2: 125 tensor TFLOPS, 640 tensor cores (NVIDIA datasheet)', 'https://images.nvidia.com/content/technologies/volta/pdf/tesla-volta-v100-datasheet.pdf'],
      ['CMOS gates are naturally inverting; AND and OR need a second stage (MIT 6.004)', 'https://ocw.mit.edu/courses/6-004-computation-structures-spring-2017/c2958c72ffb2e19faa54b5fc933ada27_3YjMdixww4c.pdf'],
      ['CMOS NAND = two parallel p-types + two series n-types; AND = NAND followed by an inverter (Oxford, Digital Systems lecture 18)', 'https://spivey.oriel.ox.ac.uk/digisys-x/Lecture_18'],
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
        next: 'Click the highlighted drive unit.'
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
        next: 'Click the middle power module.'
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
        next: 'Click a SiC die.'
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
        next: 'Toggle the gate, then follow Step 4.', gate: true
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
        next: 'Click the highlighted elbow joint.'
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
        next: 'Click the driver board.'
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
        next: 'Click the microcontroller.'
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
        next: 'Click the CPU core.'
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
        next: 'Toggle the gate, then follow Step 5.', gate: true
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
        next: 'Click the exposed avionics box.'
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
        next: 'Click the SRAM array.'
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
        next: 'Watch the strike, then follow Steps 2 and 3.'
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
