// The stage the island hangs in: WebGL renderer, camera, lights, a gradient sky dome and a soft
// sun with a halo. This module owns the scene and window resizing, nothing about gameplay.

import * as THREE from '../vendor/three.module.min.js';

const ZENITH = new THREE.Color('#2f96e2');
const HORIZON = new THREE.Color('#d8effc');
const SUN_DIR = new THREE.Vector3(0.62, 0.34, 0.42).normalize(); // a low, warm afternoon sun

export class Sky {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(HORIZON, 150, 560);

    this.camera = new THREE.PerspectiveCamera(72, 1, 0.1, 1800);
    this.camera.rotation.order = 'YXZ';

    this.scene.add(new THREE.HemisphereLight(0xf2fbff, 0xd8bfa0, 1.6));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.25));

    const sunlight = new THREE.DirectionalLight(0xfff6dd, 2.6);
    sunlight.position.copy(SUN_DIR).multiplyScalar(140);
    this.scene.add(sunlight);

    this.scene.add(createDome());
    this.scene.add(createSun());

    this.fitWindow();
    window.addEventListener('resize', () => this.fitWindow());
  }

  fitWindow() {
    const width = window.innerWidth;
    const height = Math.max(window.innerHeight, 1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

// A huge inside-out sphere shaded from pale horizon to deep blue overhead. Depth writing is off
// and it draws first, so it behaves as an infinitely distant backdrop.
function createDome() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: ZENITH },
      horizonColor: { value: HORIZON },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      varying vec3 vDirection;
      void main() {
        float rise = normalize(vDirection).y;
        float blend = smoothstep(-0.06, 0.7, rise);
        gl_FragColor = vec4(mix(horizonColor, topColor, blend), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(1200, 24, 16), material);
  dome.name = 'sky-dome';
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return dome;
}

// The sun: a warm disc with a soft glow painted into a canvas at load time (no image file), both
// parked far away along SUN_DIR. A sprite keeps the glow facing the camera from any angle.
function createSun() {
  const group = new THREE.Group();
  group.name = 'sun';
  const spot = SUN_DIR.clone().multiplyScalar(900);

  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(20, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff8e2, fog: false }),
  );
  disc.position.copy(spot);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: sunGlowTexture(),
      color: 0xffd88a,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.scale.set(280, 280, 1);
  glow.position.copy(spot);

  group.add(disc, glow);
  return group;
}

function sunGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
  gradient.addColorStop(0.16, 'rgba(255, 238, 176, 0.8)');
  gradient.addColorStop(0.42, 'rgba(255, 205, 112, 0.3)');
  gradient.addColorStop(1, 'rgba(255, 190, 90, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
