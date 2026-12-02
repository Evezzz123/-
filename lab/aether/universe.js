const canvas = document.querySelector("#universe");
const particleCountLabel = document.querySelector("#particle-count");
const formNumber = document.querySelector("#form-number");
const formButtons = [...document.querySelectorAll(".form-button")];
const energyReadout = document.querySelector("#energy-readout");
const fpsReadout = document.querySelector("#fps-readout");
const zoomReadout = document.querySelector("#zoom-readout");
const soundButton = document.querySelector("#sound-button");
const soundLabel = document.querySelector("#sound-label");
const viewButton = document.querySelector("#view-button");
const saveButton = document.querySelector("#save-button");
const immersiveButton = document.querySelector("#immersive-button");
const modeStatus = document.querySelector("#mode-status");
const cursor = document.querySelector("#ambient-cursor");
const isPreview = new URLSearchParams(window.location.search).get("preview") === "1";

if (isPreview) {
  document.body.classList.add("preview-mode");
}

const gl = canvas.getContext("webgl", {
  alpha: false,
  antialias: false,
  preserveDrawingBuffer: true,
});

if (!gl) {
  document.body.innerHTML =
    '<main style="display:grid;place-items:center;min-height:100vh;background:#020303;color:#f5f4ec;font-family:sans-serif"><p>当前浏览器不支持 WebGL。</p></main>';
  throw new Error("WebGL is not available.");
}

const prefersMobile = window.matchMedia("(max-width: 760px)").matches;
const particleCount = prefersMobile ? 72000 : 120000;
particleCountLabel.textContent = particleCount.toLocaleString("en-US");

const backgroundProgram = createProgram(
  gl,
  vertexShaderSource(),
  backgroundFragmentShaderSource(),
);
const particleProgram = createProgram(
  gl,
  particleVertexShaderSource(),
  particleFragmentShaderSource(),
);
if (!backgroundProgram || !particleProgram) {
  throw new Error("Unable to compile one or more shaders.");
}

const fullscreenBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, fullscreenBuffer);
gl.bufferData(
  gl.ARRAY_BUFFER,
  new Float32Array([-1, -1, 3, -1, -1, 3]),
  gl.STATIC_DRAW,
);

const seeds = new Float32Array(particleCount * 4);
for (let index = 0; index < seeds.length; index += 1) {
  seeds[index] = Math.random();
}

const particleBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);

const state = {
  targetForm: 0,
  currentForm: 0,
  pointerX: 0.5,
  pointerY: 0.5,
  smoothX: 0.5,
  smoothY: 0.5,
  pulse: 0,
  warp: 0,
  orbitYaw: 0,
  orbitPitch: 0,
  targetYaw: 0,
  targetPitch: 0,
  zoom: 1,
  targetZoom: 1,
  dragging: false,
  lastPointerX: 0,
  lastPointerY: 0,
  dragDistance: 0,
  soundOn: false,
  audio: null,
  analyser: null,
  audioLevel: 0,
  lastFrame: performance.now(),
  lastFpsUpdate: performance.now(),
  frames: 0,
};

const uniforms = {
  background: {
    resolution: gl.getUniformLocation(backgroundProgram, "u_resolution"),
    time: gl.getUniformLocation(backgroundProgram, "u_time"),
    pointer: gl.getUniformLocation(backgroundProgram, "u_pointer"),
    form: gl.getUniformLocation(backgroundProgram, "u_form"),
    pulse: gl.getUniformLocation(backgroundProgram, "u_pulse"),
  },
  particles: {
    resolution: gl.getUniformLocation(particleProgram, "u_resolution"),
    time: gl.getUniformLocation(particleProgram, "u_time"),
    pointer: gl.getUniformLocation(particleProgram, "u_pointer"),
    form: gl.getUniformLocation(particleProgram, "u_form"),
    pulse: gl.getUniformLocation(particleProgram, "u_pulse"),
    orbit: gl.getUniformLocation(particleProgram, "u_orbit"),
    zoom: gl.getUniformLocation(particleProgram, "u_zoom"),
    pixelRatio: gl.getUniformLocation(particleProgram, "u_pixelRatio"),
    layer: gl.getUniformLocation(particleProgram, "u_layer"),
    audio: gl.getUniformLocation(particleProgram, "u_audio"),
  },
};

const formColors = [
  ["#baff45", "186, 255, 69"],
  ["#62e8ff", "98, 232, 255"],
  ["#ff7b48", "255, 123, 72"],
];

const sceneAudio = [
  {
    filter: 520,
  },
  {
    filter: 780,
  },
  {
    filter: 410,
  },
];

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 1.8);
  const width = Math.floor(window.innerWidth * ratio);
  const height = Math.floor(window.innerHeight * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
}

function setForm(index) {
  state.targetForm = index;
  formNumber.textContent = String(index + 1).padStart(2, "0");
  formButtons.forEach((button, buttonIndex) => {
    button.classList.toggle("is-active", buttonIndex === index);
  });
  const [color, rgb] = formColors[index];
  document.documentElement.style.setProperty("--accent", color);
  document.documentElement.style.setProperty("--accent-rgb", rgb);

  if (state.audio?.filter) {
    state.audio.filter.frequency.linearRampToValueAtTime(
      sceneAudio[index].filter,
      state.audio.context.currentTime + 0.8,
    );
  }
}

function updatePointer(event) {
  state.pointerX = event.clientX / window.innerWidth;
  state.pointerY = 1 - event.clientY / window.innerHeight;
  cursor.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
}

function handlePointerDown(event) {
  state.dragging = true;
  state.lastPointerX = event.clientX;
  state.lastPointerY = event.clientY;
  state.dragDistance = 0;
  canvas.setPointerCapture(event.pointerId);
  document.body.classList.add("is-dragging");
  updatePointer(event);
}

function handlePointerMove(event) {
  updatePointer(event);
  if (!state.dragging) return;

  const deltaX = event.clientX - state.lastPointerX;
  const deltaY = event.clientY - state.lastPointerY;
  state.lastPointerX = event.clientX;
  state.lastPointerY = event.clientY;
  state.dragDistance += Math.hypot(deltaX, deltaY);
  state.targetYaw += deltaX * 0.009;
  state.targetPitch = Math.max(
    -Math.PI / 2 + 0.04,
    Math.min(Math.PI / 2 - 0.04, state.targetPitch - deltaY * 0.008),
  );
}

function handlePointerUp(event) {
  if (!state.dragging) return;
  if (state.dragDistance < 7) triggerPulse(event);
  state.dragging = false;
  document.body.classList.remove("is-dragging");
  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
}

function triggerPulse(event) {
  state.pulse = 1;
  if (event) updatePointer(event);
  document.body.classList.add("is-pressed");
  window.setTimeout(() => document.body.classList.remove("is-pressed"), 220);
}

function resetView() {
  state.orbitYaw = 0;
  state.orbitPitch = 0;
  state.targetYaw = 0;
  state.targetPitch = 0;
  state.zoom = 1;
  state.targetZoom = 1;
  state.pulse = 0.32;
  zoomReadout.textContent = "1.00×";
}

async function toggleSound() {
  if (!state.audio) {
    state.audio = createAmbientAudio();
    state.analyser = state.audio.analyser;
  }

  if (state.audio.context.state === "suspended") {
    await state.audio.context.resume();
  }

  state.soundOn = !state.soundOn;
  state.audio.master.gain.cancelScheduledValues(state.audio.context.currentTime);
  state.audio.master.gain.linearRampToValueAtTime(
    state.soundOn ? 0.045 : 0.0001,
    state.audio.context.currentTime + 0.7,
  );
  soundButton.classList.toggle("is-playing", state.soundOn);
  soundLabel.textContent = state.soundOn ? "关闭声音" : "开启声音";
}

function createAmbientAudio() {
  const context = new AudioContext();
  const master = context.createGain();
  const filter = context.createBiquadFilter();
  const analyser = context.createAnalyser();

  master.gain.value = 0.0001;
  filter.type = "lowpass";
  filter.frequency.value = 520;
  filter.Q.value = 2.4;
  analyser.fftSize = 128;

  master.connect(filter);
  filter.connect(analyser);
  analyser.connect(context.destination);

  [55, 82.41, 110].forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = index === 1 ? "triangle" : "sine";
    oscillator.frequency.value = frequency;
    oscillator.detune.value = index % 2 === 0 ? -7 : 7;
    gain.gain.value = index === 1 ? 0.28 : 0.42;
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start();
  });

  const noiseBuffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
  const noise = noiseBuffer.getChannelData(0);
  for (let index = 0; index < noise.length; index += 1) {
    noise[index] = (Math.random() * 2 - 1) * 0.035;
  }
  const noiseSource = context.createBufferSource();
  const noiseGain = context.createGain();
  noiseSource.buffer = noiseBuffer;
  noiseSource.loop = true;
  noiseGain.gain.value = 0.16;
  noiseSource.connect(noiseGain);
  noiseGain.connect(master);
  noiseSource.start();

  return { context, master, filter, analyser };
}

function updateAudioLevel() {
  if (!state.analyser || !state.soundOn) {
    state.audioLevel *= 0.92;
    return;
  }
  const data = new Uint8Array(state.analyser.fftSize);
  state.analyser.getByteTimeDomainData(data);
  let total = 0;
  data.forEach((value) => {
    const normalized = (value - 128) / 128;
    total += normalized * normalized;
  });
  state.audioLevel = Math.sqrt(total / data.length) * 5;
}

function saveFrame() {
  render(performance.now());
  canvas.toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `aether-${Date.now()}.png`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, "image/png");
}

function setImmersive(enabled) {
  document.body.classList.toggle("immersive-mode", enabled);
  modeStatus.textContent = enabled ? "沉浸模式，按 Escape 退出。" : "";
}

function toggleImmersive() {
  setImmersive(!document.body.classList.contains("immersive-mode"));
}

function render(now) {
  resize();
  const delta = Math.min(now - state.lastFrame, 50);
  state.lastFrame = now;
  const time = now * 0.001;
  const easing = 1 - Math.pow(0.78, delta / 16.67);

  state.currentForm += (state.targetForm - state.currentForm) * easing * 0.24;
  state.smoothX += (state.pointerX - state.smoothX) * easing * 0.5;
  state.smoothY += (state.pointerY - state.smoothY) * easing * 0.5;
  state.orbitYaw += (state.targetYaw - state.orbitYaw) * easing * 0.45;
  state.orbitPitch += (state.targetPitch - state.orbitPitch) * easing * 0.45;
  state.zoom += (state.targetZoom - state.zoom) * easing * 0.38;
  state.pulse *= Math.pow(0.92, delta / 16.67);
  state.warp *= Math.pow(0.96, delta / 16.67);
  updateAudioLevel();

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.useProgram(backgroundProgram);
  bindFullscreenQuad(backgroundProgram);
  gl.uniform2f(uniforms.background.resolution, canvas.width, canvas.height);
  gl.uniform1f(uniforms.background.time, time);
  gl.uniform2f(uniforms.background.pointer, state.smoothX, state.smoothY);
  gl.uniform1f(uniforms.background.form, state.currentForm);
  gl.uniform1f(uniforms.background.pulse, state.pulse);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  gl.useProgram(particleProgram);

  const position = gl.getAttribLocation(particleProgram, "a_seed");
  gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 4, gl.FLOAT, false, 0, 0);

  gl.uniform2f(uniforms.particles.resolution, canvas.width, canvas.height);
  gl.uniform1f(uniforms.particles.time, time);
  gl.uniform2f(uniforms.particles.pointer, state.smoothX, state.smoothY);
  gl.uniform1f(uniforms.particles.form, state.currentForm);
  gl.uniform1f(uniforms.particles.pulse, state.pulse + state.warp);
  gl.uniform2f(uniforms.particles.orbit, state.orbitYaw, state.orbitPitch);
  gl.uniform1f(uniforms.particles.zoom, state.zoom);
  gl.uniform1f(
    uniforms.particles.pixelRatio,
    Math.min(window.devicePixelRatio || 1, 1.8),
  );
  gl.uniform1f(uniforms.particles.audio, state.audioLevel);

  gl.uniform1f(uniforms.particles.layer, 0);
  gl.drawArrays(gl.POINTS, 0, particleCount);
  gl.uniform1f(uniforms.particles.layer, 1);
  gl.drawArrays(gl.POINTS, 0, particleCount);

  state.frames += 1;
  if (now - state.lastFpsUpdate > 650) {
    const fps = Math.round((state.frames * 1000) / (now - state.lastFpsUpdate));
    fpsReadout.textContent = `${fps} FPS`;
    energyReadout.textContent = (
      0.74 +
      Math.sin(time * 1.7) * 0.09 +
      state.pulse * 0.16
    ).toFixed(2);
    zoomReadout.textContent = `${state.zoom.toFixed(2)}×`;
    state.frames = 0;
    state.lastFpsUpdate = now;
  }

  requestAnimationFrame(render);
}

function bindFullscreenQuad(program) {
  const position = gl.getAttribLocation(program, "a_position");
  gl.bindBuffer(gl.ARRAY_BUFFER, fullscreenBuffer);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
}

function createProgram(context, vertexSource, fragmentSource) {
  const vertex = createShader(context, context.VERTEX_SHADER, vertexSource);
  const fragment = createShader(context, context.FRAGMENT_SHADER, fragmentSource);
  if (!vertex || !fragment) return null;

  const program = context.createProgram();
  context.attachShader(program, vertex);
  context.attachShader(program, fragment);
  context.linkProgram(program);

  if (!context.getProgramParameter(program, context.LINK_STATUS)) {
    console.error(context.getProgramInfoLog(program));
    return null;
  }

  return program;
}

function createShader(context, type, source) {
  const shader = context.createShader(type);
  context.shaderSource(shader, source);
  context.compileShader(shader);
  if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
    console.error(context.getShaderInfoLog(shader));
    return null;
  }
  return shader;
}

canvas.addEventListener("pointermove", handlePointerMove);
canvas.addEventListener("pointerdown", handlePointerDown);
canvas.addEventListener("pointerup", handlePointerUp);
canvas.addEventListener("pointercancel", handlePointerUp);
canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    state.targetZoom = Math.max(
      0.55,
      Math.min(3.2, state.targetZoom * Math.exp(-event.deltaY * 0.0012)),
    );
  },
  { passive: false },
);

formButtons.forEach((button) => {
  button.addEventListener("click", () => setForm(Number(button.dataset.form)));
});

soundButton?.addEventListener("click", toggleSound);
viewButton?.addEventListener("click", resetView);
saveButton?.addEventListener("click", saveFrame);
immersiveButton?.addEventListener("click", toggleImmersive);

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === "f") setForm((state.targetForm + 1) % 3);
  if (key === "s") toggleSound();
  if (key === "i") toggleImmersive();
  if (key === "0") resetView();
  if (event.key === "Escape" && document.body.classList.contains("immersive-mode")) {
    event.preventDefault();
    setImmersive(false);
  }
});
window.addEventListener("resize", resize);

setForm(0);
requestAnimationFrame(render);

function vertexShaderSource() {
  return `
  attribute vec2 a_position;

  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;
}

function backgroundFragmentShaderSource() {
  return `
  precision highp float;

  uniform vec2 u_resolution;
  uniform vec2 u_pointer;
  uniform float u_time;
  uniform float u_form;
  uniform float u_pulse;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int index = 0; index < 5; index++) {
      value += amplitude * noise(p);
      p = p * 2.03 + 18.2;
      amplitude *= 0.5;
    }
    return value;
  }

  vec3 formColor(float shift) {
    vec3 acid = vec3(0.34, 1.0, 0.60);
    vec3 ice = vec3(0.22, 0.62, 1.0);
    vec3 fire = vec3(1.0, 0.33, 0.12);
    float betweenA = smoothstep(0.0, 1.0, clamp(u_form, 0.0, 1.0));
    float betweenB = smoothstep(1.0, 2.0, clamp(u_form, 1.0, 2.0));
    return mix(mix(acid, ice, betweenA), fire, betweenB) * shift;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution.xy;
    vec2 centered = uv - 0.5;
    centered.x *= u_resolution.x / u_resolution.y;

    float t = u_time * 0.025;
    float cloudA = fbm(centered * 2.2 + vec2(t, -t * 0.7));
    float cloudB = fbm(centered * 4.7 + vec2(-t * 0.6, t * 0.9) + cloudA);

    vec3 color = vec3(0.002, 0.006, 0.007);
    color += formColor(0.05 + cloudB * 0.16) * smoothstep(0.34, 0.86, cloudA);
    color += formColor(0.12) * exp(-length(centered - vec2(0.42, 0.04)) * 2.8);
    color += formColor(0.035) * exp(-length(centered + vec2(0.52, 0.36)) * 3.8);

    float beam = exp(-abs(centered.y + 0.15) * 18.0);
    color += formColor(0.12) * beam * smoothstep(0.1, 1.0, cloudB);

    float ringRadius = length(centered * vec2(1.0, 1.12));
    float ring = exp(-abs(ringRadius - 0.47) * 92.0);
    float ringBreakup = 0.35 + 0.65 * smoothstep(-0.2, 0.8, sin(atan(centered.y, centered.x) * 3.0 - u_time * 0.08));
    color += formColor(0.09) * ring * ringBreakup;

    vec2 pointer = u_pointer - 0.5;
    pointer.x *= u_resolution.x / u_resolution.y;
    color += formColor(0.045) * exp(-length(centered - pointer) * 12.0) * (1.0 + u_pulse);

    vec2 starGrid = floor(gl_FragCoord.xy / 3.0);
    float star = step(0.9985, hash21(starGrid));
    float twinkle = 0.45 + 0.55 * sin(u_time * 2.0 + hash21(starGrid) * 20.0);
    color += vec3(0.75, 0.9, 0.88) * star * twinkle * 0.55;

    float vignette = 1.0 - smoothstep(0.32, 1.05, length(uv - 0.5));
    color *= 0.32 + 0.68 * vignette;
    color += (hash21(gl_FragCoord.xy + u_time) - 0.5) * 0.012;

    gl_FragColor = vec4(pow(max(color, 0.0), vec3(0.88)), 1.0);
  }
`;
}

function particleVertexShaderSource() {
  return `
  precision highp float;

  attribute vec4 a_seed;

  uniform vec2 u_resolution;
  uniform vec2 u_pointer;
  uniform float u_time;
  uniform float u_form;
  uniform float u_pulse;
  uniform vec2 u_orbit;
  uniform float u_zoom;
  uniform float u_pixelRatio;
  uniform float u_layer;
  uniform float u_audio;

  varying vec3 v_color;
  varying float v_alpha;

  mat2 rotate2d(float angle) {
    float s = sin(angle);
    float c = cos(angle);
    return mat2(c, -s, s, c);
  }

  vec3 paletteA(float value) {
    return mix(
      vec3(0.42, 1.0, 0.2),
      vec3(0.52, 0.76, 1.0),
      0.22 + 0.55 * value
    );
  }

  vec3 paletteB(float value) {
    return mix(
      vec3(0.12, 0.75, 1.0),
      vec3(0.86, 1.0, 0.72),
      0.16 + 0.62 * value
    );
  }

  vec3 paletteC(float value) {
    return mix(
      vec3(1.0, 0.18, 0.04),
      vec3(1.0, 0.82, 0.36),
      0.12 + 0.64 * value
    );
  }

  void main() {
    float time = u_time;
    float radial = pow(a_seed.x, 0.68);
    float arm = floor(a_seed.y * 3.0);
    float angle = arm * 2.0944 + radial * 6.4 + time * (0.075 + radial * 0.035);
    angle += (a_seed.z - 0.5) * 0.55;

    vec3 galaxyCore = vec3(
      cos(angle) * radial * 4.35,
      (a_seed.w - 0.5) * (0.12 + 1.3 * exp(-radial * 2.3)),
      sin(angle) * radial * 4.35
    );

    float haloAngle = a_seed.y * 6.28318 + time * 0.03;
    float haloRadius = mix(3.3, 6.8, pow(a_seed.z, 0.72));
    vec3 halo = vec3(
      cos(haloAngle) * haloRadius,
      (a_seed.x - 0.5) * haloRadius * 0.42,
      sin(haloAngle) * haloRadius
    );

    float satelliteAngle = a_seed.x * 6.28318 + time * 0.09;
    float satelliteRadius = 3.65 + (a_seed.y - 0.5) * 0.25;
    satelliteRadius += sin(satelliteAngle * 3.0) * 0.2;
    vec3 satellite = vec3(
      cos(satelliteAngle) * satelliteRadius,
      (a_seed.z - 0.5) * 0.18,
      sin(satelliteAngle) * satelliteRadius
    );

    float haloMask = smoothstep(0.78, 0.8, a_seed.w) * (1.0 - smoothstep(0.89, 0.91, a_seed.w));
    float satelliteMask = smoothstep(0.91, 0.92, a_seed.w);
    vec3 galaxy = mix(galaxyCore, halo, haloMask);
    galaxy = mix(galaxy, satellite, satelliteMask);
    galaxy.yz = rotate2d(1.5) * galaxy.yz;

    float depth = (a_seed.w - 0.5) * 11.0;
    float radius = 0.72 + pow(a_seed.y, 0.72) * 2.65;
    radius += sin(depth * 0.8 + time * 1.1) * 0.15;
    float vortexAngle = a_seed.x * 6.28318 + time * (0.3 + radial * 0.24) + depth * 0.31;
    float filament = pow(0.5 + 0.5 * cos(vortexAngle * 5.0 + depth * 2.2), 12.0);
    radius += filament * 0.22;
    vec3 vortex = vec3(
      cos(vortexAngle) * radius,
      sin(vortexAngle) * radius,
      depth
    );
    vortex.xy = rotate2d(-0.18) * vortex.xy;

    float terrainX = (a_seed.x - 0.5) * 10.5;
    float terrainZ = (a_seed.y - 0.5) * 8.5;
    float terrainY =
      sin(terrainX * 1.25 + time * 0.55) * 0.42 +
      cos(terrainZ * 1.6 - time * 0.44) * 0.34 +
      sin((terrainX + terrainZ) * 2.3 + time * 0.35) * 0.14;
    terrainY += smoothstep(0.91, 0.92, a_seed.z) * (0.2 + a_seed.w * 1.25);
    vec3 terrain = vec3(terrainX, terrainY - 0.65 + (a_seed.z - 0.5) * 0.1, terrainZ);
    terrain.yz = rotate2d(1.5) * terrain.yz;

    float toVortex = smoothstep(0.0, 1.0, clamp(u_form, 0.0, 1.0));
    float toTerrain = smoothstep(1.0, 2.0, clamp(u_form, 1.0, 2.0));
    vec3 position = mix(mix(galaxy, vortex, toVortex), terrain, toTerrain);

    float pulseWave = sin(length(position) * 3.5 - time * 5.0) * 0.07 * u_pulse;
    position *= 1.0 + u_pulse * 0.08;
    position += normalize(position + 0.001) * pulseWave;
    position.xz = rotate2d(u_orbit.x) * position.xz;
    position.yz = rotate2d(u_orbit.y) * position.yz;

    float cameraDistance = mix(7.1, 8.2, toVortex);
    position.z -= cameraDistance;

    float visibleDepth = max(0.18, -position.z);
    float focal = 1.9 * u_zoom;
    float aspect = u_resolution.x / u_resolution.y;
    vec2 ndc = vec2(position.x * focal / aspect, position.y * focal) / visibleDepth;

    float distanceFade = smoothstep(15.0, 3.0, visibleDepth);
    float pointCore = mix(5.8, 1.35, u_layer);
    float perspectiveSize = mix(1.4, 3.0, 1.0 / max(visibleDepth, 0.8));
    float pointSize = u_pixelRatio * pointCore * perspectiveSize * (0.55 + a_seed.z * 0.9);
    pointSize *= 1.0 + u_audio * 0.25;

    gl_PointSize = clamp(pointSize, 0.15, u_layer > 0.5 ? 3.4 : 15.0);
    gl_Position = vec4(ndc * visibleDepth, 0.0, visibleDepth);

    float colorSeed = fract(a_seed.x * 7.13 + a_seed.y * 3.71 + time * 0.03);
    vec3 color = mix(paletteA(colorSeed), paletteB(colorSeed), toVortex);
    color = mix(color, paletteC(colorSeed), toTerrain);
    color += vec3(1.0, 0.94, 0.82) * pow(max(0.0, 1.0 - radial * 3.4), 7.0) * 1.4;
    color += vec3(0.34, 0.72, 0.88) * haloMask * 0.64;
    color += vec3(1.0, 0.34, 0.08) * satelliteMask * 0.95;
    color += paletteB(colorSeed) * filament * 0.7 * toVortex;
    color += vec3(1.0, 0.45, 0.16) * smoothstep(0.97, 0.99, a_seed.z) * 0.8;

    v_color = color;
    v_alpha = distanceFade * mix(0.07, 0.92, u_layer);
    v_alpha *= 1.0 + sin(time * 1.4 + a_seed.w * 12.0) * 0.12;
  }
`;
}

function particleFragmentShaderSource() {
  return `
  precision highp float;

  varying vec3 v_color;
  varying float v_alpha;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered);
    if (distanceToCenter > 0.5) discard;

    float shape = pow(1.0 - distanceToCenter * 2.0, 1.7);
    gl_FragColor = vec4(v_color * shape, shape * v_alpha);
  }
`;
}
