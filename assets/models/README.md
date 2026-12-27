# 3D Models & Character Assets

All three base rigged Mixamo humanoid GLBs are sourced from the official Three.js repository (`examples/models/gltf/`, MIT repository) and combined with custom procedural cyberfunk headgear, hairstyles, outerwear, pauldrons, wings, scarves, and secondary-motion attachments in `js/characterLoader.js`:

- **`Michelle.glb`**: Base rig for **NEXUS**, **KIRA**, **AKIRA**, and **NOVA** (using TPose-calibrated skeletal locomotion retargeted from `Soldier.glb`).
- **`Soldier.glb`**: Base rig for **ZERO** and **GHOST** (tactical armored & hooded stealth builds).
- **`Xbot.glb`**: Base rig for **VEX**, **RYDER**, **PHANTOM**, and **CYBER-X** (aerodynamic racing, nitro, exoskeleton, and prestige cybernetic builds).

If any GLB load fails offline, `js/characterLoader.js` falls back cleanly to a procedural articulated runner.
