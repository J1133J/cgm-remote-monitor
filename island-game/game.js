// Island Adventure - 3D Third Person Game
// A small boy explores a beautiful island

(function() {
    'use strict';

    // ─── SCENE SETUP ─────────────────────────────────────────────────────────────
    const canvas = document.getElementById('gameCanvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x87CEEB, 0.018);
    scene.background = new THREE.Color(0x87CEEB);

    const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);

    // ─── LIGHTING ─────────────────────────────────────────────────────────────────
    const ambientLight = new THREE.AmbientLight(0xfff5e0, 0.6);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xffeaa0, 1.4);
    sunLight.position.set(50, 80, 30);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 300;
    sunLight.shadow.camera.left = -80;
    sunLight.shadow.camera.right = 80;
    sunLight.shadow.camera.top = 80;
    sunLight.shadow.camera.bottom = -80;
    sunLight.shadow.bias = -0.001;
    scene.add(sunLight);

    const hemiLight = new THREE.HemisphereLight(0x87CEEB, 0x4a7c59, 0.4);
    scene.add(hemiLight);

    // ─── AUDIO ────────────────────────────────────────────────────────────────────
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    let audioCtx = null;
    let musicStarted = false;

    function startMusic() {
        if (musicStarted) return;
        musicStarted = true;
        audioCtx = new AudioCtx();

        const masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.18;
        masterGain.connect(audioCtx.destination);

        // Reverb
        function createReverb(duration, decay) {
            const convolver = audioCtx.createConvolver();
            const rate = audioCtx.sampleRate;
            const length = rate * duration;
            const impulse = audioCtx.createBuffer(2, length, rate);
            for (let ch = 0; ch < 2; ch++) {
                const data = impulse.getChannelData(ch);
                for (let i = 0; i < length; i++) {
                    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
                }
            }
            convolver.buffer = impulse;
            return convolver;
        }

        const reverb = createReverb(4, 2);
        reverb.connect(masterGain);
        const reverbGain = audioCtx.createGain();
        reverbGain.gain.value = 0.6;
        reverbGain.connect(reverb);
        const dryGain = audioCtx.createGain();
        dryGain.gain.value = 0.4;
        dryGain.connect(masterGain);

        // Pentatonic scale notes (Hz) - C major pentatonic
        const pentatonic = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.26, 783.99];

        function playNote(freq, startTime, duration, vol = 0.15) {
            const osc = audioCtx.createOscillator();
            const gainNode = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(vol, startTime + 0.1);
            gainNode.gain.linearRampToValueAtTime(vol * 0.6, startTime + duration * 0.5);
            gainNode.gain.linearRampToValueAtTime(0, startTime + duration);
            osc.connect(gainNode);
            gainNode.connect(dryGain);
            gainNode.connect(reverbGain);
            osc.start(startTime);
            osc.stop(startTime + duration + 0.1);
        }

        function playBass(freq, startTime, duration) {
            const osc = audioCtx.createOscillator();
            const gainNode = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq / 2;
            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(0.08, startTime + 0.2);
            gainNode.gain.linearRampToValueAtTime(0.04, startTime + duration * 0.7);
            gainNode.gain.linearRampToValueAtTime(0, startTime + duration);
            osc.connect(gainNode);
            gainNode.connect(dryGain);
            osc.start(startTime);
            osc.stop(startTime + duration + 0.1);
        }

        // Gentle pad chord
        function playPad(freqs, startTime, duration) {
            freqs.forEach(f => {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = 'sine';
                osc.frequency.value = f;
                gain.gain.setValueAtTime(0, startTime);
                gain.gain.linearRampToValueAtTime(0.04, startTime + 1.5);
                gain.gain.linearRampToValueAtTime(0.03, startTime + duration - 1.5);
                gain.gain.linearRampToValueAtTime(0, startTime + duration);
                osc.connect(gain);
                gain.connect(reverbGain);
                osc.start(startTime);
                osc.stop(startTime + duration + 0.1);
            });
        }

        // Melody pattern - slow, meditative
        const melodyPattern = [
            [0, 1.8], [2, 1.8], [4, 2.0], [6.5, 1.5],
            [8, 1.8], [10, 1.8], [12, 3.0],
            [16, 1.8], [18, 2.0], [20.5, 1.5], [22, 1.8],
            [24, 2.0], [26.5, 1.5], [28, 4.0]
        ];
        const melodyNotes = [4, 5, 6, 5, 4, 3, 2, 4, 5, 7, 6, 5, 4, 3];
        const bassPattern = [0, 8, 16, 24];
        const bassNotes = [261.63, 293.66, 261.63, 220.00];
        const padChords = [
            [261.63, 329.63, 392.00],
            [293.66, 369.99, 440.00],
            [261.63, 329.63, 392.00],
            [220.00, 277.18, 329.63]
        ];
        const loopDuration = 32;

        function scheduleLoop(loopStart) {
            melodyPattern.forEach((p, i) => {
                const note = pentatonic[melodyNotes[i % melodyNotes.length]];
                playNote(note, loopStart + p[0], p[1], 0.12);
            });
            bassPattern.forEach((t, i) => {
                playBass(bassNotes[i], loopStart + t, 7.5);
            });
            padChords.forEach((chord, i) => {
                playPad(chord, loopStart + i * 8, 8.5);
            });
            // Schedule next loop
            setTimeout(() => scheduleLoop(audioCtx.currentTime + 0.1), (loopDuration - 2) * 1000);
        }

        scheduleLoop(audioCtx.currentTime + 0.5);

        // Ocean ambient sound
        function createOceanSound() {
            const bufferSize = 4096;
            const noiseNode = audioCtx.createScriptProcessor(bufferSize, 1, 1);
            let phase = 0;
            noiseNode.onaudioprocess = (e) => {
                const out = e.outputBuffer.getChannelData(0);
                for (let i = 0; i < bufferSize; i++) {
                    phase += 0.0001;
                    out[i] = (Math.random() * 2 - 1) * 0.3 * (0.5 + 0.5 * Math.sin(phase));
                }
            };
            const oceanFilter = audioCtx.createBiquadFilter();
            oceanFilter.type = 'lowpass';
            oceanFilter.frequency.value = 400;
            const oceanGain = audioCtx.createGain();
            oceanGain.gain.value = 0.06;
            noiseNode.connect(oceanFilter);
            oceanFilter.connect(oceanGain);
            oceanGain.connect(masterGain);
        }
        createOceanSound();
    }

    document.addEventListener('keydown', () => startMusic(), { once: true });
    document.addEventListener('click', () => startMusic(), { once: true });

    // ─── ISLAND TERRAIN ───────────────────────────────────────────────────────────
    function noise(x, z) {
        // Simple pseudo-noise
        const s = Math.sin(x * 0.3 + z * 0.17) * 2.1
            + Math.sin(x * 0.11 - z * 0.29) * 3.4
            + Math.sin(x * 0.07 + z * 0.05) * 5.0
            + Math.sin(x * 0.5 + z * 0.43) * 0.8;
        return s;
    }

    function islandHeight(x, z) {
        const dist = Math.sqrt(x * x + z * z);
        const islandRadius = 38;
        const falloff = Math.max(0, 1 - (dist / islandRadius) * (dist / islandRadius));
        const n = noise(x, z);
        const base = falloff * falloff * 8.0 + n * falloff * 1.5;
        return Math.max(-0.3, base);
    }

    // Create terrain mesh
    const terrainSize = 100;
    const terrainSegments = 80;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegments, terrainSegments);
    terrainGeo.rotateX(-Math.PI / 2);

    const positions = terrainGeo.attributes.position;
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const z = positions.getZ(i);
        positions.setY(i, islandHeight(x, z));
    }
    terrainGeo.computeVertexNormals();

    // Vertex colors for terrain
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
        const y = positions.getY(i);
        const x = positions.getX(i);
        const z = positions.getZ(i);
        const dist = Math.sqrt(x * x + z * z);
        let r, g, b;
        if (y < 0.2) { r = 0.94; g = 0.87; b = 0.62; } // sand
        else if (y < 1.5) { r = 0.35; g = 0.65; b = 0.28; } // light grass
        else if (y < 4.0) { r = 0.25; g = 0.55; b = 0.20; } // grass
        else if (y < 6.5) { r = 0.40; g = 0.55; b = 0.30; } // highland grass
        else { r = 0.60; g = 0.55; b = 0.45; } // rocky peak
        colors[i * 3] = r;
        colors[i * 3 + 1] = g;
        colors[i * 3 + 2] = b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);

    // ─── OCEAN ────────────────────────────────────────────────────────────────────
    const oceanGeo = new THREE.PlaneGeometry(400, 400, 60, 60);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshPhongMaterial({
        color: 0x1a7abf, specular: 0x88ccff, shininess: 80,
        transparent: true, opacity: 0.85
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = 0.05;
    scene.add(ocean);

    // ─── PALM TREES ───────────────────────────────────────────────────────────────
    function createPalmTree(x, z) {
        const group = new THREE.Group();
        const h = islandHeight(x, z);
        if (h < 0.5) return null;

        // Trunk
        const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 4.5, 7);
        const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8B6914 });
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 2.25;
        trunk.rotation.z = (Math.random() - 0.5) * 0.3;
        trunk.castShadow = true;
        group.add(trunk);

        // Leaves
        const leafMat = new THREE.MeshLambertMaterial({ color: 0x2d8a1f, side: THREE.DoubleSide });
        for (let i = 0; i < 7; i++) {
            const leafGeo = new THREE.ConeGeometry(0.15, 2.2, 4);
            const leaf = new THREE.Mesh(leafGeo, leafMat);
            const angle = (i / 7) * Math.PI * 2;
            leaf.position.set(Math.cos(angle) * 0.5, 4.8, Math.sin(angle) * 0.5);
            leaf.rotation.z = Math.PI / 2.5;
            leaf.rotation.y = angle;
            leaf.castShadow = true;
            group.add(leaf);
        }
        // Top crown
        const crownGeo = new THREE.SphereGeometry(0.9, 7, 5);
        const crown = new THREE.Mesh(crownGeo, leafMat);
        crown.position.y = 4.9;
        crown.scale.y = 0.5;
        crown.castShadow = true;
        group.add(crown);

        // Coconuts
        const coconutMat = new THREE.MeshLambertMaterial({ color: 0x5c3a1e });
        for (let c = 0; c < 3; c++) {
            const cGeo = new THREE.SphereGeometry(0.12, 6, 5);
            const coconut = new THREE.Mesh(cGeo, coconutMat);
            const ca = (c / 3) * Math.PI * 2;
            coconut.position.set(Math.cos(ca) * 0.3, 4.5, Math.sin(ca) * 0.3);
            group.add(coconut);
        }

        group.position.set(x, h, z);
        return group;
    }

    // Place palm trees
    const treePositions = [
        [8, 5], [-10, 8], [12, -7], [-6, -12], [15, 3],
        [-14, -5], [5, 14], [-3, 16], [18, -10], [-18, 6],
        [10, 18], [-12, 14], [20, 8], [-20, -8], [3, -18],
        [7, -15], [-15, -15], [16, 14], [-8, 20], [22, 2]
    ];
    treePositions.forEach(([x, z]) => {
        const tree = createPalmTree(x, z);
        if (tree) scene.add(tree);
    });

    // ─── ROCKS ────────────────────────────────────────────────────────────────────
    function createRock(x, z, scale = 1) {
        const h = islandHeight(x, z);
        if (h < 0.2) return null;
        const geo = new THREE.DodecahedronGeometry(0.4 * scale, 0);
        const mat = new THREE.MeshLambertMaterial({ color: 0x888888 });
        const rock = new THREE.Mesh(geo, mat);
        rock.position.set(x, h + 0.3 * scale, z);
        rock.rotation.set(Math.random(), Math.random(), Math.random());
        rock.castShadow = true;
        rock.receiveShadow = true;
        return rock;
    }

    const rockPositions = [
        [3, 8, 1.2], [-7, 5, 0.8], [14, 12, 1.5], [-15, -10, 1.0],
        [20, 5, 0.7], [-20, 15, 1.3], [8, 20, 0.9], [-5, -18, 1.1],
        [1, 6, 0.6], [-2, 9, 0.5], [17, -3, 1.0], [-17, 3, 0.8]
    ];
    rockPositions.forEach(([x, z, s]) => {
        const r = createRock(x, z, s);
        if (r) scene.add(r);
    });

    // ─── FLOWERS ──────────────────────────────────────────────────────────────────
    function createFlower(x, z, color) {
        const h = islandHeight(x, z);
        if (h < 0.5 || h > 5) return null;
        const group = new THREE.Group();

        const stemGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.35, 4);
        const stemMat = new THREE.MeshLambertMaterial({ color: 0x3a7c2a });
        const stem = new THREE.Mesh(stemGeo, stemMat);
        stem.position.y = 0.175;
        group.add(stem);

        const petalMat = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
        for (let p = 0; p < 5; p++) {
            const pGeo = new THREE.SphereGeometry(0.07, 5, 4);
            const petal = new THREE.Mesh(pGeo, petalMat);
            const angle = (p / 5) * Math.PI * 2;
            petal.position.set(Math.cos(angle) * 0.12, 0.36, Math.sin(angle) * 0.12);
            petal.scale.y = 0.4;
            group.add(petal);
        }
        const centerGeo = new THREE.SphereGeometry(0.07, 6, 5);
        const centerMat = new THREE.MeshLambertMaterial({ color: 0xffd700 });
        const center = new THREE.Mesh(centerGeo, centerMat);
        center.position.y = 0.37;
        group.add(center);

        group.position.set(x, h, z);
        group.rotation.y = Math.random() * Math.PI * 2;
        return group;
    }

    const flowerColors = [0xff6b9d, 0xff9e3d, 0xff4444, 0xcc44ff, 0x44aaff];
    for (let i = 0; i < 60; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * 28 + 3;
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        const color = flowerColors[Math.floor(Math.random() * flowerColors.length)];
        const f = createFlower(x, z, color);
        if (f) scene.add(f);
    }

    // ─── GRASS TUFTS ──────────────────────────────────────────────────────────────
    function createGrassTuft(x, z) {
        const h = islandHeight(x, z);
        if (h < 0.5) return null;
        const group = new THREE.Group();
        const mat = new THREE.MeshLambertMaterial({ color: 0x4a9e35, side: THREE.DoubleSide });
        for (let b = 0; b < 5; b++) {
            const geo = new THREE.ConeGeometry(0.04, 0.3 + Math.random() * 0.2, 3);
            const blade = new THREE.Mesh(geo, mat);
            blade.position.set((Math.random() - 0.5) * 0.3, 0.15, (Math.random() - 0.5) * 0.3);
            blade.rotation.z = (Math.random() - 0.5) * 0.4;
            blade.rotation.y = Math.random() * Math.PI;
            group.add(blade);
        }
        group.position.set(x, h, z);
        return group;
    }

    for (let i = 0; i < 120; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * 32 + 2;
        const g = createGrassTuft(Math.cos(angle) * dist, Math.sin(angle) * dist);
        if (g) scene.add(g);
    }

    // ─── CLOUDS ───────────────────────────────────────────────────────────────────
    const clouds = [];
    function createCloud(x, y, z) {
        const group = new THREE.Group();
        const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
        const sizes = [[0,0,0,1.2], [-1.2,0.3,0,0.9], [1.2,0.2,0,0.9], [0,0.4,0,0.8], [-0.5,-0.2,0.5,0.7]];
        sizes.forEach(([cx, cy, cz, r]) => {
            const geo = new THREE.SphereGeometry(r, 7, 5);
            const sphere = new THREE.Mesh(geo, mat);
            sphere.position.set(cx, cy, cz);
            group.add(sphere);
        });
        group.position.set(x, y, z);
        group.userData.speed = 0.008 + Math.random() * 0.005;
        clouds.push(group);
        return group;
    }

    const cloudData = [
        [20, 30, -10], [-15, 35, 20], [30, 28, 15], [-25, 32, -20],
        [5, 40, 30], [-30, 36, 5], [40, 29, -25], [-40, 33, 10]
    ];
    cloudData.forEach(([x, y, z]) => scene.add(createCloud(x, y, z)));

    // ─── BUTTERFLIES ──────────────────────────────────────────────────────────────
    const butterflies = [];
    function createButterfly() {
        const group = new THREE.Group();
        const colors = [0xff9e3d, 0xff6b9d, 0x44ccff, 0xffff44];
        const c = colors[Math.floor(Math.random() * colors.length)];
        const mat = new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
        [-1, 1].forEach(side => {
            const wingGeo = new THREE.BufferGeometry();
            const verts = new Float32Array([
                0, 0, 0,
                side * 0.4, 0.2, 0,
                side * 0.35, -0.15, 0
            ]);
            wingGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
            wingGeo.setIndex([0, 1, 2]);
            wingGeo.computeVertexNormals();
            const wing = new THREE.Mesh(wingGeo, mat);
            group.add(wing);
        });
        const angle = Math.random() * Math.PI * 2;
        const r = 5 + Math.random() * 15;
        group.position.set(Math.cos(angle) * r, 2 + Math.random() * 2, Math.sin(angle) * r);
        const h = islandHeight(group.position.x, group.position.z);
        if (h > 0.5) group.position.y = h + 1.5 + Math.random();
        group.userData = {
            angle, speed: 0.005 + Math.random() * 0.005,
            radius: r, centerX: 0, centerZ: 0,
            flapSpeed: 0.15 + Math.random() * 0.1,
            bobSpeed: 0.02 + Math.random() * 0.01
        };
        butterflies.push(group);
        return group;
    }
    for (let i = 0; i < 8; i++) scene.add(createButterfly());

    // ─── BOY CHARACTER ────────────────────────────────────────────────────────────
    const boyGroup = new THREE.Group();

    function createBoyMesh() {
        const skinColor = 0xFFCC99;
        const shirtColor = 0x4488FF;
        const pantsColor = 0x3355AA;
        const shoeColor = 0x442200;
        const hairColor = 0x331100;

        const skinMat = new THREE.MeshLambertMaterial({ color: skinColor });
        const shirtMat = new THREE.MeshLambertMaterial({ color: shirtColor });
        const pantsMat = new THREE.MeshLambertMaterial({ color: pantsColor });
        const shoeMat = new THREE.MeshLambertMaterial({ color: shoeColor });
        const hairMat = new THREE.MeshLambertMaterial({ color: hairColor });

        const body = new THREE.Group();

        // Torso
        const torsoGeo = new THREE.BoxGeometry(0.36, 0.42, 0.22);
        const torso = new THREE.Mesh(torsoGeo, shirtMat);
        torso.position.y = 0.61;
        torso.castShadow = true;
        body.add(torso);

        // Head
        const headGeo = new THREE.SphereGeometry(0.18, 10, 8);
        const head = new THREE.Mesh(headGeo, skinMat);
        head.position.y = 1.04;
        head.castShadow = true;
        body.add(head);

        // Hair
        const hairGeo = new THREE.SphereGeometry(0.19, 10, 6);
        const hair = new THREE.Mesh(hairGeo, hairMat);
        hair.position.y = 1.11;
        hair.scale.y = 0.55;
        body.add(hair);

        // Eyes
        const eyeMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
        [-0.07, 0.07].forEach(ex => {
            const eyeGeo = new THREE.SphereGeometry(0.03, 6, 5);
            const eye = new THREE.Mesh(eyeGeo, eyeMat);
            eye.position.set(ex, 1.06, 0.155);
            body.add(eye);
        });

        // Mouth (smile)
        const mouthMat = new THREE.MeshLambertMaterial({ color: 0xcc4444 });
        const mouthGeo = new THREE.TorusGeometry(0.04, 0.01, 4, 8, Math.PI);
        const mouth = new THREE.Mesh(mouthGeo, mouthMat);
        mouth.position.set(0, 0.97, 0.155);
        mouth.rotation.z = Math.PI;
        body.add(mouth);

        // Arms
        const armGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.28, 6);
        const lArm = new THREE.Mesh(armGeo, skinMat);
        lArm.position.set(-0.24, 0.62, 0);
        lArm.castShadow = true;
        body.userData.lArm = lArm;
        body.add(lArm);

        const rArm = new THREE.Mesh(armGeo, skinMat);
        rArm.position.set(0.24, 0.62, 0);
        rArm.castShadow = true;
        body.userData.rArm = rArm;
        body.add(rArm);

        // Legs
        const legGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.32, 6);
        const lLeg = new THREE.Mesh(legGeo, pantsMat);
        lLeg.position.set(-0.10, 0.26, 0);
        lLeg.castShadow = true;
        body.userData.lLeg = lLeg;
        body.add(lLeg);

        const rLeg = new THREE.Mesh(legGeo, pantsMat);
        rLeg.position.set(0.10, 0.26, 0);
        rLeg.castShadow = true;
        body.userData.rLeg = rLeg;
        body.add(rLeg);

        // Shoes
        const shoeGeo = new THREE.BoxGeometry(0.11, 0.07, 0.17);
        const lShoe = new THREE.Mesh(shoeGeo, shoeMat);
        lShoe.position.set(-0.10, 0.05, 0.03);
        body.add(lShoe);
        const rShoe = new THREE.Mesh(shoeGeo, shoeMat);
        rShoe.position.set(0.10, 0.05, 0.03);
        body.add(rShoe);

        return body;
    }

    const boyMesh = createBoyMesh();
    boyGroup.add(boyMesh);
    boyGroup.position.set(0, 5, 5);
    scene.add(boyGroup);

    // ─── INPUT ────────────────────────────────────────────────────────────────────
    const keys = {};
    document.addEventListener('keydown', e => { keys[e.code] = true; });
    document.addEventListener('keyup', e => { keys[e.code] = false; });

    // ─── PLAYER STATE ─────────────────────────────────────────────────────────────
    const player = {
        velocity: new THREE.Vector3(),
        onGround: false,
        facingAngle: 0,
        isSliding: false,
        slideTimer: 0,
        slideDirection: new THREE.Vector3()
    };

    // ─── CAMERA STATE ─────────────────────────────────────────────────────────────
    const camState = {
        distance: 6,
        height: 2.8,
        angle: 0,
        targetAngle: 0
    };

    // ─── ANIMATION STATE ──────────────────────────────────────────────────────────
    const anim = { t: 0, walkCycle: 0, jumpT: 0 };

    // ─── RAYCASTER FOR GROUND ─────────────────────────────────────────────────────
    const raycaster = new THREE.Raycaster();

    function getGroundHeight(x, z) {
        raycaster.set(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0));
        const hits = raycaster.intersectObject(terrain);
        if (hits.length > 0) return hits[0].point.y;
        return islandHeight(x, z);
    }

    // ─── MAIN LOOP ────────────────────────────────────────────────────────────────
    let lastTime = 0;
    const clock = new THREE.Clock();

    function animate(timestamp) {
        requestAnimationFrame(animate);
        const dt = Math.min(clock.getDelta(), 0.05);
        anim.t += dt;

        // ── INPUT PROCESSING ──
        const isRunning = keys['ShiftLeft'] || keys['ShiftRight'];
        const isJumping = keys['Space'];
        const moveSpeed = isRunning ? 5.5 : 2.5;

        let moveX = 0, moveZ = 0;
        if (keys['ArrowUp'] || keys['KeyW']) moveZ = -1;
        if (keys['ArrowDown'] || keys['KeyS']) moveZ = 1;
        if (keys['ArrowLeft'] || keys['KeyA']) moveX = -1;
        if (keys['ArrowRight'] || keys['KeyD']) moveX = 1;

        const isMoving = moveX !== 0 || moveZ !== 0;

        // Camera-relative movement
        const camDir = new THREE.Vector3(-Math.sin(camState.angle), 0, -Math.cos(camState.angle));
        const camRight = new THREE.Vector3(Math.cos(camState.angle), 0, -Math.sin(camState.angle));

        const moveDir = new THREE.Vector3();
        moveDir.addScaledVector(camDir, -moveZ);
        moveDir.addScaledVector(camRight, moveX);
        if (moveDir.lengthSq() > 0) moveDir.normalize();

        // Slide mechanic (hold shift + directional while on ground)
        if (isRunning && isMoving && player.onGround && !player.isSliding && keys['ArrowDown']) {
            player.isSliding = true;
            player.slideTimer = 1.2;
            player.slideDirection.copy(moveDir);
        }

        if (player.isSliding) {
            player.slideTimer -= dt;
            if (player.slideTimer <= 0) player.isSliding = false;
        }

        // Horizontal velocity
        if (player.isSliding) {
            player.velocity.x = player.slideDirection.x * 8;
            player.velocity.z = player.slideDirection.z * 8;
        } else if (isMoving) {
            player.velocity.x = moveDir.x * moveSpeed;
            player.velocity.z = moveDir.z * moveSpeed;
            player.facingAngle = Math.atan2(moveDir.x, moveDir.z);
        } else {
            player.velocity.x *= 0.8;
            player.velocity.z *= 0.8;
        }

        // Jump
        if (isJumping && player.onGround) {
            player.velocity.y = 6.5;
            player.onGround = false;
            anim.jumpT = anim.t;
        }

        // Gravity
        player.velocity.y -= 18 * dt;

        // Move player
        boyGroup.position.x += player.velocity.x * dt;
        boyGroup.position.z += player.velocity.z * dt;
        boyGroup.position.y += player.velocity.y * dt;

        // Clamp to island
        const distFromCenter = Math.sqrt(boyGroup.position.x ** 2 + boyGroup.position.z ** 2);
        if (distFromCenter > 42) {
            boyGroup.position.x *= 42 / distFromCenter;
            boyGroup.position.z *= 42 / distFromCenter;
            player.velocity.x = 0;
            player.velocity.z = 0;
        }

        // Ground collision
        const gh = getGroundHeight(boyGroup.position.x, boyGroup.position.z);
        if (boyGroup.position.y <= gh) {
            boyGroup.position.y = gh;
            player.velocity.y = Math.max(0, player.velocity.y);
            player.onGround = true;
        } else if (boyGroup.position.y > gh + 0.05) {
            player.onGround = false;
        }

        // Face direction of movement
        if (isMoving && !player.isSliding) {
            const targetRot = player.facingAngle;
            const diff = targetRot - boyGroup.rotation.y;
            const wrapped = ((diff + Math.PI) % (Math.PI * 2)) - Math.PI;
            boyGroup.rotation.y += wrapped * 0.18;
        }

        // ── ANIMATION ──
        const walkSpeed = isRunning ? 8 : 5;
        if (isMoving && player.onGround) anim.walkCycle += dt * walkSpeed;

        const limbs = boyMesh.userData;
        if (player.isSliding) {
            // Slide pose
            boyMesh.rotation.x = 0.4;
            if (limbs.lLeg) { limbs.lLeg.rotation.x = 0.5; }
            if (limbs.rLeg) { limbs.rLeg.rotation.x = 0.5; }
            if (limbs.lArm) { limbs.lArm.rotation.x = -0.3; }
            if (limbs.rArm) { limbs.rArm.rotation.x = -0.3; }
        } else {
            boyMesh.rotation.x = 0;
            const swingAmt = isMoving ? (isRunning ? 0.7 : 0.4) : 0;
            const legSwing = Math.sin(anim.walkCycle) * swingAmt;
            const armSwing = Math.sin(anim.walkCycle) * swingAmt * 0.8;
            if (limbs.lLeg) limbs.lLeg.rotation.x = legSwing;
            if (limbs.rLeg) limbs.rLeg.rotation.x = -legSwing;
            if (limbs.lArm) limbs.lArm.rotation.x = -armSwing;
            if (limbs.rArm) limbs.rArm.rotation.x = armSwing;
        }

        // Bob while walking
        if (isMoving && player.onGround) {
            boyMesh.position.y = Math.abs(Math.sin(anim.walkCycle)) * 0.05;
        } else {
            boyMesh.position.y = 0;
        }

        // ── CAMERA ──
        // Auto-rotate camera slightly when moving
        if (isMoving) {
            camState.angle = THREE.MathUtils.lerp(camState.angle, player.facingAngle + Math.PI, 0.02);
        }
        const camX = boyGroup.position.x + Math.sin(camState.angle) * camState.distance;
        const camZ = boyGroup.position.z + Math.cos(camState.angle) * camState.distance;
        const camY = boyGroup.position.y + camState.height + 1;
        camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 0.08);
        camera.lookAt(boyGroup.position.x, boyGroup.position.y + 0.9, boyGroup.position.z);

        // ── CLOUDS ──
        clouds.forEach(cloud => {
            cloud.position.x += cloud.userData.speed;
            if (cloud.position.x > 80) cloud.position.x = -80;
        });

        // ── BUTTERFLIES ──
        butterflies.forEach(b => {
            b.userData.angle += b.userData.speed;
            b.position.x = b.userData.centerX + Math.cos(b.userData.angle) * b.userData.radius;
            b.position.z = b.userData.centerZ + Math.sin(b.userData.angle) * b.userData.radius;
            const bh = getGroundHeight(b.position.x, b.position.z);
            b.position.y = bh + 1.2 + Math.sin(anim.t * b.userData.bobSpeed * 30) * 0.3;
            // Flap wings
            b.children.forEach((wing, i) => {
                wing.rotation.y = Math.sin(anim.t * b.userData.flapSpeed * 30) * (i === 0 ? 0.8 : -0.8);
            });
            b.rotation.y = b.userData.angle + Math.PI / 2;
        });

        // ── OCEAN WAVES ──
        const oceanPos = ocean.geometry.attributes.position;
        for (let i = 0; i < oceanPos.count; i++) {
            const ox = oceanPos.getX(i);
            const oz = oceanPos.getZ(i);
            oceanPos.setY(i, Math.sin(ox * 0.15 + anim.t * 0.5) * 0.08 + Math.cos(oz * 0.12 + anim.t * 0.4) * 0.06);
        }
        oceanPos.needsUpdate = true;

        renderer.render(scene, camera);
    }

    // ─── RESIZE ───────────────────────────────────────────────────────────────────
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // ─── START ────────────────────────────────────────────────────────────────────
    // Place boy on terrain
    const startH = getGroundHeight(0, 5);
    boyGroup.position.y = startH + 0.1;

    // Hide loading
    document.getElementById('loading').style.display = 'none';

    requestAnimationFrame(animate);

})();
