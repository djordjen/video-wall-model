# Bridge Simulator – Video Wall Layout Tool

An interactive 3D web application for designing and evaluating video-wall monitor layouts on a ship's navigation bridge. Built for **MOL Training Center (Europe) LLC** as part of the Small Bridge Upgrade project.

The tool lets naval architects, bridge designers, and equipment integrators configure curved multi-monitor arrays in a realistic bridge environment — complete with consoles, room geometry, ocean environment, and detailed ergonomic analysis — all running in the browser with no installation required.

<img width="3839" height="1876" alt="image" src="https://github.com/user-attachments/assets/ff80f69c-9803-475a-b8bd-90a9dca93649" />

## Live Demo

The application is deployed as a static site and can be accessed directly via a web browser. For local development, see [Running Locally](#running-locally).

## Features

### 3D Monitor Layout
- **Configurable curved monitor arrays** — 3 to 11 monitors arranged on a circular arc facing inward toward the operator
- **Multiple monitor models** — select from a library of real-world professional display panels (Sharp, Samsung, etc.) with accurate physical dimensions
- **Portrait and landscape orientation** — toggle orientation per layout
- **Adjustable arc radius** — control the viewing distance from operator to monitor front face (80–800 cm)
- **Elevation control** — set the height from floor to bottom of monitors (0–200 cm)
- **Central monitor distance** — independently position a forward-facing conning display
- **Layout positioning** — shift the entire array left/right, forward/back, and rotate ±90° within the room

### Console & Room Model
- **Navigation consoles** — FBX models of central conning and side ECDIS/RADAR consoles, loaded from 3D assets
- **Room model** — accurate bridge room geometry imported from a SketchUp model (walls, windows, ceiling, deck)
- **Garage door** — animated west-wall garage door that opens/closes interactively
- **Light switch** — toggle room lighting for day/night bridge simulation
- **Collision detection** — real-time warning when the monitor array intersects consoles or room walls

### Display Stand Options
- **Custom steel frame** — parametric 4-post RHS steel frame with calculated weight estimate
- **Mobile cart stands** — two alternative cart options (Peerless SR560M-style with curved legs, and 3-leg straight cart with casters)
- **Wood frame** — plywood box-cabinet sections per engineering drawings, with weight estimate based on plywood density
- **Stand weight estimation** — steel frames use real steel density (7,850 kg/m³) and hollow RHS section properties; wood frames use plywood density

### Ergonomic Analysis
- **Layout ergonomic analysis dialog** — evaluates the configuration against maritime bridge design guidelines
- **Per-console breakdown** — checks viewing angles, distances, and pixel density for each operator station (Conning, RADAR port/starboard, ECDIS port/starboard)
- **Arc span check** — validates whether the monitor array provides adequate panoramic coverage (target ≥175°)
- **Viewing distance assessment** — ensures operators are within recommended ranges
- **Elevation ergonomics** — checks monitor height relative to seated/standing eye level (1.65 m reference)
- **Pixels-per-degree (PPD) indicators** — evaluates text readability at the operator's viewing distance

### Visualization Overlays
- **Dimension lines** — real-time measurement labels for chord width, sagitta (arc depth), monitor height, total height, and layout depth
- **Wall dimension lines** — clearance distances from the monitor array to room walls
- **Viewing angle indicators** — per-console angular measurements showing how each operator sees the monitors
- **FOV cones** — visual field-of-view cones rendered from each operator position
- **SOLAS egress paths** — visualize required emergency egress routes per SOLAS regulations
- **Visibility heatmap** — color-coded floor map showing how many monitors are visible from each point in the room
- **Adjustable grid** — floor grid with configurable cell size (keyboard shortcuts `[` and `]`)

### Camera Modes
- **Orbit** — free orbit around the scene, with damping
- **Walk** — WASD + mouse-look navigation through the bridge
- **Top View** — orthographic overhead camera that auto-fits the room

### Environment
- **Ocean simulation** — animated water surface with reflections (Three.js Water shader + normal map)
- **Dynamic sky** — procedural sky with adjustable sun elevation, azimuth, and exposure
- **Clouds** — adjustable coverage, density, and elevation
- **Bloom post-processing** — optional glow effect with configurable strength and radius
- **Simple display mode** — disables ocean animation and switches to on-demand rendering for low-spec PCs, significantly reducing GPU usage

### Export & Sharing
- **PDF report** — generates a print-ready report with viewport screenshots (perspective + top view), configuration summary, and full ergonomic analysis
- **3D model export** — export the current layout as:
  - **GLB** (glTF Binary) — for SketchUp, Blender, AutoCAD 2024+, Revit
  - **OBJ** (Wavefront) — maximum compatibility with legacy CAD tools
  - **DAE** (COLLADA) — native SketchUp import format with materials
- **Shareable URL** — encodes the full configuration in URL parameters for one-click sharing
- **Layout presets** — save and load named configurations

### Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `1` `2` `3` | Camera: Orbit / Walk / Top |
| `+` `-` | Add / remove monitors |
| `R` | Reset layout position |
| `[` `]` | Decrease / increase grid size |
| `D` | Toggle dimension lines |
| `C` | Toggle collision detection |
| `V` | Toggle viewing angles |
| `O` | Toggle FOV cones |
| `G` | Toggle egress paths |
| `M` | Toggle visibility heatmap |
| `F` | Toggle display stands |
| `P` | Toggle side panel |
| `E` | Export PDF report |
| `X` | Export 3D model |
| `?` | Keyboard shortcuts help |

## Technology

- **[Three.js](https://threejs.org/)** — WebGL 3D rendering (r152+, ES module build)
- **Vanilla JavaScript** — no framework, modular ES module architecture
- **CSS** — custom UI with responsive side panel
- **Python** — minimal dev server with no-cache headers (`serve_nocache.py`)

No build step, no bundler, no `node_modules`. The application loads directly from static files via ES module imports and an import map.

## Project Structure

```
├── video-wall-model.html    # Main HTML entry point
├── video-wall-model.css     # All application styles
├── video-wall-model.js      # Entry point: imports modules, wires state, runs render loop
├── js/                      # Application modules
│   ├── state.js             # Centralized reactive state (AppState with change events)
│   ├── scene-setup.js       # Three.js scene, renderer, cameras, lighting
│   ├── monitors.js          # Monitor arc layout geometry
│   ├── frames.js            # Steel frame & cart stand generation
│   ├── room.js              # Room model loader, garage door, lights
│   ├── cameras.js           # Orbit, walk, and top-view cameras
│   ├── ocean.js             # Animated ocean water surface
│   ├── dimensions.js        # Dimension line overlays (CSS2D labels)
│   ├── collision.js         # Collision detection (OBB-based)
│   ├── analysis.js          # Ergonomic analysis engine
│   ├── viewing-angles.js    # Per-console viewing angle indicators
│   ├── fov-cones.js         # Field-of-view cone visualization
│   ├── egress.js            # SOLAS egress path visualization
│   ├── heatmap.js           # Monitor visibility heatmap
│   ├── report.js            # PDF report generation
│   ├── export3d.js          # GLB/OBJ/DAE 3D export
│   ├── transitions.js       # Smooth parameter animation (tweening)
│   ├── shortcuts.js         # Keyboard shortcut handling
│   ├── ui.js                # UI wiring, monitor model DB, presets, share dialog
│   └── constants.js         # Physical constants (steel density, frame dimensions, etc.)
├── jsm/                     # Three.js addon modules (vendored from Three.js examples)
│   ├── controls/            # OrbitControls
│   ├── curves/              # NURBS utilities
│   ├── exporters/           # GLTF, OBJ, COLLADA exporters
│   ├── libs/                # fflate compression
│   ├── loaders/             # FBX loader
│   ├── math/                # OBB (oriented bounding box)
│   ├── objects/             # Water, Sky shaders
│   ├── renderers/           # CSS2DRenderer for labels
│   └── utils/               # Texture utilities
├── three.module.js          # Three.js core library (ES module build)
├── waternormals.jpg         # Water surface normal map texture
├── *.fbx                    # 3D console models (NavSim consoles, room model)
├── serve_nocache.py         # Development HTTP server (Python, no-cache headers)
└── upload-to-vps.bat        # Deployment script (rclone to VPS)
```

## Running Locally

1. **Start the development server:**

   ```bash
   python serve_nocache.py
   ```

   This starts a threaded HTTP server on port 3400 with aggressive no-cache headers.

2. **Open in browser:**

   ```
   http://localhost:3400
   ```

   The server redirects `/` to `video-wall-model.html` automatically.

   Alternatively, use any static HTTP server — the application is fully static with no server-side logic.

## Browser Requirements

- Modern browser with **WebGL 2** support (Chrome, Firefox, Edge, Safari 15+)
- ES module support (all modern browsers)
- Recommended: dedicated GPU for smooth ocean animation (or use Simple Display mode for integrated graphics)

## License

Proprietary — MOL Training Center (Europe) LLC. All rights reserved.
