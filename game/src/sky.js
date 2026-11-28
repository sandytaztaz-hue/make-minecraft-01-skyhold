// The stage: renderer, camera, lights, a gradient sky dome and a soft sun. Owns nothing about
// the game itself beyond the scene the world is drawn into.

import * as THREE from '../vendor/three.module.min.js';

const SKY_TOP = new THREE.Color('#3f93d8');
const SKY_HORIZON = new THREE.Color('#d6ecfa');
const SUN_DIRECTION = new THREE.Vector3(0.52, 0.6, 0.32).normalize();

export class Sky {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(SKY_HORIZON, 150, 560);

    this.camera = new THREE.PerspectiveCamera(72, 1, 0.1, 1800);
    this.camera.rotation.order = 'YXZ';

    this.scene.add(new THREE.HemisphereLight(0xe8f6ff, 0xa8b6a0, 1.5));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.25));

    const sunLight = new THREE.DirectionalLight(0xfff6dd, 2.6);
    sunLight.position.copy(SUN_DIRECTION).multiplyScalar(140);
    this.scene.add(sunLight);

    this.scene.add(buildSkyDome());
    this.scene.add(buildSun());

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

function buildSkyDome() {
  const geometry = new THREE.SphereGeometry(1200, 24, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: SKY_TOP },
      horizonColor: { value: SKY_HORIZON },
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
        float height = normalize(vDirection).y;
        float blend = smoothstep(-0.06, 0.7, height);
        gl_FragColor = vec4(mix(horizonColor, topColor, blend), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.name = 'sky-dome';
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return dome;
}

// A warm disc and a wide, faint halo in the sun's direction.
function buildSun() {
  const group = new THREE.Group();
  group.name = 'sun';
  const position = SUN_DIRECTION.clone().multiplyScalar(950);

  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(26, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xfffdf2, fog: false }),
  );
  disc.position.copy(position);
  group.add(disc);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(70, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xfff4c9,
      transparent: true,
      opacity: 0.18,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.position.copy(position);
  group.add(halo);
  return group;
}
