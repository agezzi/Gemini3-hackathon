import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DemoProfileId,
  GazeSensorSource,
  GazeStateType,
  LiveTelemetrySnapshot,
  SimulationStageId,
  TrackingMode,
  XREnvironmentMode,
} from '../../services/xr/xrTypes';
import {
  ActiveDistractorCircle,
  GazeTrackingEngine,
} from '../../services/xr/gazeEngine';
import {
  INVESTOR_DEMO_PROFILES,
  STAGE_DEFINITIONS,
  SyntheticGazeController,
} from '../../services/xr/investorDemoProfiles';
import { xrSoundEngine } from '../../services/xr/xrSoundEngine';

export interface WebXRSimulationHandle {
  enterXR: (preferredEnv?: XREnvironmentMode) => Promise<void>;
  exitXR: () => Promise<void>;
  recenterRig: () => void;
}

interface WebXRSimulationCanvasProps {
  stageId: SimulationStageId;
  isStageRunning: boolean;
  isPaused: boolean;
  stageElapsedMs: number;
  stageDurationMs: number;
  trackingMode: TrackingMode;
  environmentMode: XREnvironmentMode;
  demoProfileId: DemoProfileId;
  reducedMotion: boolean;
  playbackSpeed: number;
  liveTelemetry: LiveTelemetrySnapshot;
  cptFeedback: { text: string; tone: 'hit' | 'lure' | 'neutral' } | null;
  gazeEngine: GazeTrackingEngine;
  onGazeStateChange?: (state: GazeStateType) => void;
  onGazeSensorChange?: (source: GazeSensorSource) => void;
  onPulseTriggered?: (type: 'single' | 'double') => void;
  onSyntheticCPTResponse?: (
    outcome: 'correct_hit' | 'false_alarm',
    reactionMs?: number
  ) => void;
  onBeginStageFromVR?: () => void;
  onTriggerCPTFromVR?: () => void;
  onFinishStage5FromVR?: () => void;
  onXRSessionChange?: (isPresenting: boolean, actualMode: 'vr' | 'ar' | null) => void;
  onXRError?: (message: string) => void;
}

// Reusable math objects (zero allocations in animation loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _dirToD = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _camQuat = new THREE.Quaternion();
const _gazeOrigin = new THREE.Vector3();
const _eyeRayOrigin = new THREE.Vector3();
const _eyeRayQuat = new THREE.Quaternion();
const _eyeRayDir = new THREE.Vector3();
const _dummyMatrix = new THREE.Matrix4();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _gazePlane = new THREE.Plane();
const _planeHit = new THREE.Vector3();
const _distractorWorldPool = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
];

const RIG_DISTANCE_M = 2.25;
const TARGET_CAPTURE_ANGLE_RAD = THREE.MathUtils.degToRad(7.2);
const DISTRACTOR_CAPTURE_ANGLE_RAD = THREE.MathUtils.degToRad(6.2);

function createGlowTexture(innerHex: string, midRgba: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    4,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.28, midRgba);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createObsidianDomeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#030407');
  grad.addColorStop(0.42, '#0B101B');
  grad.addColorStop(0.54, '#07090E');
  grad.addColorStop(1, '#020305');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle calibration latitude lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  [128, 200, 256, 312, 384].forEach((y) => {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export const WebXRSimulationCanvas = forwardRef<
  WebXRSimulationHandle,
  WebXRSimulationCanvasProps
>(
  (
    {
      stageId,
      isStageRunning,
      isPaused,
      stageElapsedMs,
      stageDurationMs,
      trackingMode,
      environmentMode,
      demoProfileId,
      reducedMotion,
      playbackSpeed,
      liveTelemetry,
      cptFeedback,
      gazeEngine,
      onGazeStateChange,
      onPulseTriggered,
      onSyntheticCPTResponse,
      onBeginStageFromVR,
      onTriggerCPTFromVR,
      onFinishStage5FromVR,
      onXRSessionChange,
      onXRError,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    // Keep latest props in a ref so the WebGL/WebXR loop never resets on React state changes
    const propsRef = useRef({
      stageId,
      isStageRunning,
      isPaused,
      stageElapsedMs,
      stageDurationMs,
      trackingMode,
      environmentMode,
      demoProfileId,
      reducedMotion,
      playbackSpeed,
      liveTelemetry,
      cptFeedback,
      onGazeStateChange,
      onPulseTriggered,
      onSyntheticCPTResponse,
      onBeginStageFromVR,
      onTriggerCPTFromVR,
      onFinishStage5FromVR,
      onXRSessionChange,
      onXRError,
    });
    propsRef.current = {
      stageId,
      isStageRunning,
      isPaused,
      stageElapsedMs,
      stageDurationMs,
      trackingMode,
      environmentMode,
      demoProfileId,
      reducedMotion,
      playbackSpeed,
      liveTelemetry,
      cptFeedback,
      onGazeStateChange,
      onPulseTriggered,
      onSyntheticCPTResponse,
      onBeginStageFromVR,
      onTriggerCPTFromVR,
      onFinishStage5FromVR,
      onXRSessionChange,
      onXRError,
    };

    const xrSessionRef = useRef<XRSession | null>(null);
    const recenterRequestedRef = useRef<boolean>(true);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const hudNeedsRedrawRef = useRef<boolean>(true);
    const lastXRSelectTimeRef = useRef<number>(0);

    const handleDebouncedXRSelect = (inputSource?: XRInputSource) => {
      const now = performance.now();
      if (now - lastXRSelectTimeRef.current < 140) return;
      lastXRSelectTimeRef.current = now;

      try {
        const gp = inputSource?.gamepad as
          | (Gamepad & {
              hapticActuators?: Array<{
                pulse?: (val: number, dur: number) => Promise<boolean>;
              }>;
            })
          | undefined;
        gp?.hapticActuators?.[0]?.pulse?.(0.45, 70);
      } catch {
        // ignore if unsupported
      }

      const p = propsRef.current;
      if (p.stageId === 5) {
        p.onFinishStage5FromVR?.();
        return;
      }
      if (!p.isStageRunning) {
        p.onBeginStageFromVR?.();
        return;
      }
      if (p.stageId === 4 && !p.isPaused) {
        p.onTriggerCPTFromVR?.();
      }
    };

    // Stage 4 pulse & synthetic state refs
    const nextPulseDueAtMsRef = useRef<number>(3200);
    const activePulseRef = useRef<{
      type: 'single' | 'double';
      startedAtMs: number;
    } | null>(null);
    const scheduledSyntheticResponseRef = useRef<{
      triggerAtMs: number;
      type: 'hit' | 'false_alarm';
      fired: boolean;
    } | null>(null);
    const syntheticGazeRef = useRef<SyntheticGazeController>(
      new SyntheticGazeController()
    );
    const pointerNdcRef = useRef<{ x: number; y: number; active: boolean }>({
      x: 0,
      y: 0,
      active: false,
    });
    const lastGazeStateRef = useRef<GazeStateType>('target');
    const lastSensorSourceRef = useRef<GazeSensorSource>('browser_pointer');
    const transientEyeRayRef = useRef<{
      origin: THREE.Vector3;
      dir: THREE.Vector3;
      expiresAtMs: number;
    } | null>(null);

    // Trigger HUD redraw when stage/prompt/pause/feedback/telemetry updates
    useEffect(() => {
      hudNeedsRedrawRef.current = true;
    }, [
      stageId,
      isStageRunning,
      isPaused,
      environmentMode,
      trackingMode,
      cptFeedback,
      Math.floor(stageElapsedMs / 500),
      liveTelemetry.targetFixationPct,
      liveTelemetry.distractorCaptures,
    ]);

    useEffect(() => {
      activePulseRef.current = null;
      nextPulseDueAtMsRef.current = 3200;
      scheduledSyntheticResponseRef.current = null;
      syntheticGazeRef.current.reset(0, 0);
    }, [stageId]);

    useImperativeHandle(ref, () => ({
      enterXR: async (preferredEnv?: XREnvironmentMode) => {
        const renderer = rendererRef.current;
        if (!renderer || typeof navigator === 'undefined' || !navigator.xr) {
          propsRef.current.onXRError?.(
            'WebXR is not available in this browser. Use Meta Quest Browser, Pico Browser, or Apple Vision Pro Safari—or continue in 3D Browser Preview.'
          );
          return;
        }

        if (xrSessionRef.current) {
          try {
            await xrSessionRef.current.end();
          } catch {
            // ignore
          }
          xrSessionRef.current = null;
        }

        const wantPassthrough =
          (preferredEnv ?? propsRef.current.environmentMode) === 'vr_passthrough';

        let sessionMode: XRSessionMode = wantPassthrough
          ? 'immersive-ar'
          : 'immersive-vr';

        try {
          if (wantPassthrough) {
            const arOk = await navigator.xr.isSessionSupported('immersive-ar');
            if (!arOk) {
              sessionMode = 'immersive-vr';
              propsRef.current.onXRError?.(
                'Mixed-Reality Passthrough is not supported on this headset; launched Obsidian Calibration Chamber instead.'
              );
            }
          } else {
            const vrOk = await navigator.xr.isSessionSupported('immersive-vr');
            if (!vrOk) {
              const arOk = await navigator.xr.isSessionSupported('immersive-ar');
              if (arOk) {
                sessionMode = 'immersive-ar';
              } else {
                propsRef.current.onXRError?.(
                  'No connected VR headset session detected in this browser. Continuing in 3D Spatial Preview mode.'
                );
                return;
              }
            }
          }

          let session: XRSession;
          try {
            session = await navigator.xr.requestSession(sessionMode, {
              optionalFeatures: [
                'local-floor',
                'bounded-floor',
                'hand-tracking',
                'eye-tracking',
              ],
            });
          } catch {
            // Fallback if headset WebXR runtime rejects unknown optional feature token
            session = await navigator.xr.requestSession(sessionMode, {
              optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
            });
          }

          xrSessionRef.current = session;
          recenterRequestedRef.current = true;

          // Gracefully handle reference space types across Quest / Pico / Vision Pro
          try {
            renderer.xr.setReferenceSpaceType('local-floor');
            await renderer.xr.setSession(session);
          } catch {
            renderer.xr.setReferenceSpaceType('local');
            await renderer.xr.setSession(session);
          }

          const onSessionSelectStart = (ev: XRInputSourceEvent) => {
            // Capture Vision Pro 'transient-pointer' eye-pinch ray if exposed at selectstart
            try {
              if (ev.inputSource?.targetRayMode === 'transient-pointer' && ev.frame) {
                const refSpace = renderer.xr.getReferenceSpace();
                if (refSpace) {
                  const pose = ev.frame.getPose(ev.inputSource.targetRaySpace, refSpace);
                  if (pose?.transform) {
                    const p = pose.transform.position;
                    const o = pose.transform.orientation;
                    const origin = new THREE.Vector3(p.x, p.y, p.z);
                    const q = new THREE.Quaternion(o.x, o.y, o.z, o.w);
                    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q).normalize();
                    transientEyeRayRef.current = {
                      origin,
                      dir,
                      expiresAtMs: performance.now() + 350,
                    };
                  }
                }
              }
            } catch {
              // ignore transient ray errors
            }
            handleDebouncedXRSelect(ev.inputSource);
          };
          session.addEventListener('selectstart', onSessionSelectStart);
          session.addEventListener('end', () => {
            session.removeEventListener('selectstart', onSessionSelectStart);
            transientEyeRayRef.current = null;
            xrSessionRef.current = null;
            propsRef.current.onXRSessionChange?.(false, null);
            hudNeedsRedrawRef.current = true;
          });

          propsRef.current.onXRSessionChange?.(
            true,
            sessionMode === 'immersive-ar' ? 'ar' : 'vr'
          );
          hudNeedsRedrawRef.current = true;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Unable to start headset WebXR session.';
          propsRef.current.onXRError?.(msg);
        }
      },
      exitXR: async () => {
        if (xrSessionRef.current) {
          try {
            await xrSessionRef.current.end();
          } catch {
            // ignore
          }
          xrSessionRef.current = null;
        }
      },
      recenterRig: () => {
        recenterRequestedRef.current = true;
      },
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        try {
          const probe = document.createElement('canvas').getContext('webgl2');
          if (!probe) return true;
          const ext = probe.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
          const gpu = String(probe.getParameter(param) || '');
          probe.getExtension('WEBGL_lose_context')?.loseContext();
          return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        } catch {
          return false;
        }
      })();

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.xr.enabled = true;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      rendererRef.current = renderer;
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener(
        'webglcontextrestored',
        handleContextRestored
      );

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(
        68,
        Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
        0.05,
        80
      );
      camera.position.set(0, 1.5, 0);

      // Studio environment map for rich PBR reflections on gimbal rings & core lens
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmremGenerator.dispose();

      // Balanced Warm Key + Cool Hemisphere Fill + Rim Light
      const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.7);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfef3c7, 1.45);
      keyLight.position.set(2.5, 4.0, 2.0);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
      rimLight.position.set(-3.0, 1.2, -3.5);
      scene.add(rimLight);

      // ------------------------------------------------------------------
      // Rig Anchor (recentered cleanly in front of user's head pose in VR)
      // ------------------------------------------------------------------
      const rigAnchor = new THREE.Group();
      rigAnchor.position.set(0, 1.5, 0);
      scene.add(rigAnchor);

      // ------------------------------------------------------------------
      // 1. Obsidian Calibration Chamber (hidden in Mixed-Reality Passthrough)
      // ------------------------------------------------------------------
      const chamberGroup = new THREE.Group();
      rigAnchor.add(chamberGroup);

      const domeGeo = new THREE.SphereGeometry(22, 36, 24);
      const domeTex = createObsidianDomeTexture();
      const domeMat = new THREE.MeshBasicMaterial({
        map: domeTex,
        side: THREE.BackSide,
        depthWrite: false,
      });
      const domeMesh = new THREE.Mesh(domeGeo, domeMat);
      chamberGroup.add(domeMesh);

      // Calibrated concentric spatial floor reference rings
      const floorGroup = new THREE.Group();
      floorGroup.position.set(0, -1.35, 0);
      chamberGroup.add(floorGroup);

      const ringRadii = [1.4, 2.45, 3.9, 5.8];
      const floorRings: THREE.Mesh[] = [];
      ringRadii.forEach((radius, i) => {
        const ringGeo = new THREE.RingGeometry(radius - 0.008, radius + 0.008, 72);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: i === 1 ? 0xf59e0b : 0x64748b,
          transparent: true,
          opacity: i === 1 ? 0.22 : 0.12,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.position.y = i * 0.003;
        floorRings.push(ringMesh);
        floorGroup.add(ringMesh);
      });

      // Instanced 3D Stardust (140 drifting subtle motes)
      const dustCount = 140;
      const dustGeo = new THREE.SphereGeometry(0.014, 8, 8);
      const dustMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.28,
      });
      const dustInstanced = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
      dustInstanced.frustumCulled = false;
      const dustSeeds = Array.from({ length: dustCount }).map(() => {
        const angle = Math.random() * Math.PI * 2;
        const radius = 2.6 + Math.random() * 8.5;
        return {
          x: Math.cos(angle) * radius,
          y: -1.1 + Math.random() * 3.4,
          z: Math.sin(angle) * radius,
          speedY: (Math.random() - 0.5) * 0.04,
          scale: 0.6 + Math.random() * 0.85,
        };
      });
      dustSeeds.forEach((s, idx) => {
        _dummyMatrix.makeScale(s.scale, s.scale, s.scale);
        _dummyMatrix.setPosition(s.x, s.y, s.z);
        dustInstanced.setMatrixAt(idx, _dummyMatrix);
      });
      dustInstanced.instanceMatrix.needsUpdate = true;
      chamberGroup.add(dustInstanced);

      // ------------------------------------------------------------------
      // 2. Primary Amber Focus Core (Multi-Part Composite THREE.Group)
      // ------------------------------------------------------------------
      const targetAnchor = new THREE.Group();
      targetAnchor.position.set(0, 0, -RIG_DISTANCE_M);
      rigAnchor.add(targetAnchor);

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.5,
        roughness: 0.25,
        metalness: 0.1,
      });
      const coreMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 32, 32),
        coreMat
      );
      targetAnchor.add(coreMesh);

      const shellMat = new THREE.MeshPhysicalMaterial({
        color: 0xf59e0b,
        roughness: 0.18,
        metalness: 0.15,
        clearcoat: 1.0,
        clearcoatRoughness: 0.12,
        transparent: true,
        opacity: 0.42,
      });
      const shellMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.145, 32, 32),
        shellMat
      );
      targetAnchor.add(shellMesh);

      const innerGimbalMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        roughness: 0.22,
        metalness: 0.85,
      });
      const innerGimbal = new THREE.Mesh(
        new THREE.TorusGeometry(0.21, 0.0055, 16, 64),
        innerGimbalMat
      );
      targetAnchor.add(innerGimbal);

      const outerGimbalMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.48,
        metalness: 0.72,
        transparent: true,
        opacity: 0.6,
      });
      const outerGimbal = new THREE.Mesh(
        new THREE.TorusGeometry(0.275, 0.004, 16, 72),
        outerGimbalMat
      );
      outerGimbal.rotation.x = Math.PI * 0.18;
      targetAnchor.add(outerGimbal);

      // Target Lock Boundary Halo
      const boundaryMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      });
      const boundaryRing = new THREE.Mesh(
        new THREE.RingGeometry(0.295, 0.305, 64),
        boundaryMat
      );
      targetAnchor.add(boundaryRing);

      // Volumetric Radial Corona Billboard
      const amberGlowTex = createGlowTexture('#FEF3C7', 'rgba(245, 158, 11, 0.55)');
      const coronaMat = new THREE.SpriteMaterial({
        map: amberGlowTex,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coronaSprite = new THREE.Sprite(coronaMat);
      coronaSprite.scale.set(0.88, 0.88, 1);
      targetAnchor.add(coronaSprite);

      // Stage 4 Shockwave Ring
      const shockwaveMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const shockwaveRing = new THREE.Mesh(
        new THREE.RingGeometry(0.18, 0.2, 64),
        shockwaveMat
      );
      shockwaveRing.visible = false;
      targetAnchor.add(shockwaveRing);

      // ------------------------------------------------------------------
      // 3. Pooled 3D Peripheral Distractor Assemblies
      // ------------------------------------------------------------------
      const cyanGlowTex = createGlowTexture('#A5F3FC', 'rgba(6, 182, 212, 0.72)');
      const blueGlowTex = createGlowTexture('#BFDBFE', 'rgba(37, 99, 235, 0.72)');
      const violetGlowTex = createGlowTexture('#EDE9FE', 'rgba(139, 92, 246, 0.72)');

      interface DistractorVisual {
        group: THREE.Group;
        coreMat: THREE.MeshStandardMaterial;
        ringMat: THREE.MeshStandardMaterial;
        spriteMat: THREE.SpriteMaterial;
      }

      const createDistractorVisual = (
        coreHex: number,
        emissiveHex: number,
        glowTex: THREE.CanvasTexture,
        radius: number
      ): DistractorVisual => {
        const group = new THREE.Group();
        group.visible = false;

        const cMat = new THREE.MeshStandardMaterial({
          color: coreHex,
          emissive: emissiveHex,
          emissiveIntensity: 1.4,
          roughness: 0.2,
          metalness: 0.15,
          transparent: true,
          opacity: 1,
        });
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(radius, 24, 24),
          cMat
        );
        group.add(sphere);

        const rMat = new THREE.MeshStandardMaterial({
          color: coreHex,
          emissive: emissiveHex,
          emissiveIntensity: 0.6,
          roughness: 0.35,
          metalness: 0.75,
          transparent: true,
          opacity: 0.75,
        });
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(radius * 1.75, 0.0035, 12, 48),
          rMat
        );
        group.add(ring);

        const sMat = new THREE.SpriteMaterial({
          map: glowTex,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(sMat);
        sprite.scale.set(radius * 6.5, radius * 6.5, 1);
        group.add(sprite);

        rigAnchor.add(group);
        return { group, coreMat: cMat, ringMat: rMat, spriteMat: sMat };
      };

      const distractorPool: Record<string, DistractorVisual> = {
        cyan_primary: createDistractorVisual(0x67e8f9, 0x06b6d4, cyanGlowTex, 0.062),
        blue_orbital: createDistractorVisual(0x60a5fa, 0x2563eb, blueGlowTex, 0.054),
        cyan_sweep: createDistractorVisual(0x38bdf8, 0x0284c7, cyanGlowTex, 0.048),
        transient_violet: createDistractorVisual(
          0xc4b5fd,
          0x8b5cf6,
          violetGlowTex,
          0.052
        ),
      };

      // ------------------------------------------------------------------
      // 4. Spatial Gaze Reticle & 3D VR HUD Panels (CanvasTexture-backed)
      // ------------------------------------------------------------------
      const reticleGroup = new THREE.Group();
      const reticleRingMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthTest: false,
      });
      const reticleRing = new THREE.Mesh(
        new THREE.RingGeometry(0.024, 0.031, 40),
        reticleRingMat
      );
      reticleRing.renderOrder = 20;
      reticleGroup.add(reticleRing);

      const reticleDotMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
      });
      const reticleDot = new THREE.Mesh(
        new THREE.CircleGeometry(0.0055, 24),
        reticleDotMat
      );
      reticleDot.renderOrder = 21;
      reticleGroup.add(reticleDot);
      scene.add(reticleGroup);

      // 3D Pre-Stage & Stage-5 Spatial Panel
      const modalCanvas = document.createElement('canvas');
      modalCanvas.width = 1024;
      modalCanvas.height = 576;
      const modalCtx = modalCanvas.getContext('2d')!;
      const modalTex = new THREE.CanvasTexture(modalCanvas);
      modalTex.colorSpace = THREE.SRGBColorSpace;
      modalTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

      const modalPanelMat = new THREE.MeshBasicMaterial({
        map: modalTex,
        transparent: true,
        opacity: 0.98,
        depthTest: false,
      });
      const modalPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(1.52, 0.855),
        modalPanelMat
      );
      modalPanel.position.set(0, -0.02, -1.68);
      modalPanel.renderOrder = 15;
      rigAnchor.add(modalPanel);

      // 3D Compact Active Status Strip (below eye horizon during active stage)
      const stripCanvas = document.createElement('canvas');
      stripCanvas.width = 1024;
      stripCanvas.height = 176;
      const stripCtx = stripCanvas.getContext('2d')!;
      const stripTex = new THREE.CanvasTexture(stripCanvas);
      stripTex.colorSpace = THREE.SRGBColorSpace;
      stripTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

      const stripMat = new THREE.MeshBasicMaterial({
        map: stripTex,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
      });
      const stripPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(1.32, 0.227),
        stripMat
      );
      stripPanel.position.set(0, -0.64, -1.72);
      stripPanel.rotation.x = -0.24;
      stripPanel.renderOrder = 14;
      rigAnchor.add(stripPanel);

      const redrawSpatialHud = (inXR: boolean) => {
        const p = propsRef.current;
        const stageDef = STAGE_DEFINITIONS.find((s) => s.id === p.stageId)!;

        // Only display 3D canvas HUD panels inside an active XR headset session
        // (Outside headset, the React HUD renders cleanly over the 3D viewport)
        if (!inXR) {
          modalPanel.visible = false;
          stripPanel.visible = false;
          return;
        }

        const showCenterCard = !p.isStageRunning || p.isPaused || p.stageId === 5;
        modalPanel.visible = showCenterCard;
        stripPanel.visible = p.isStageRunning && !p.isPaused && p.stageId < 5;

        if (showCenterCard) {
          const ctx = modalCtx;
          ctx.clearRect(0, 0, 1024, 576);
          ctx.fillStyle = 'rgba(11, 15, 24, 0.94)';
          ctx.beginPath();
          ctx.roundRect(16, 16, 992, 544, 34);
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle =
            p.stageId === 5
              ? 'rgba(245, 158, 11, 0.6)'
              : 'rgba(148, 163, 184, 0.35)';
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.fillStyle = '#FBBF24';
          ctx.font = '600 24px monospace';
          ctx.fillText(
            p.isPaused
              ? 'SESSION PAUSED · HEADSET STANDBY'
              : `${stageDef.code} · ${stageDef.title.toUpperCase()}`,
            512,
            88
          );

          if (p.stageId === 5) {
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '600 40px sans-serif';
            ctx.fillText('Your Focus Experience Is Complete', 512, 165);

            const t = p.liveTelemetry;
            const cards = [
              { label: 'Target Fixation', value: `${t.targetFixationPct}%`, color: '#FBBF24' },
              { label: 'Distractor Captures', value: `${t.distractorCaptures}`, color: '#67E8F9' },
              {
                label: 'Avg Refocus',
                value: t.avgRefocusMs > 0 ? `${t.avgRefocusMs} ms` : '—',
                color: '#E2E8F0',
              },
            ];
            cards.forEach((c, idx) => {
              const cx = 190 + idx * 322;
              ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
              ctx.beginPath();
              ctx.roundRect(cx - 130, 225, 260, 145, 20);
              ctx.fill();
              ctx.strokeStyle = 'rgba(71, 85, 105, 0.6)';
              ctx.lineWidth = 2;
              ctx.stroke();

              ctx.fillStyle = '#94A3B8';
              ctx.font = '500 22px sans-serif';
              ctx.fillText(c.label, cx, 275);
              ctx.fillStyle = c.color;
              ctx.font = '700 42px monospace';
              ctx.fillText(c.value, cx, 338);
            });

            ctx.fillStyle = '#F59E0B';
            ctx.beginPath();
            ctx.roundRect(262, 430, 500, 78, 20);
            ctx.fill();
            ctx.fillStyle = '#090D16';
            ctx.font = '700 26px sans-serif';
            ctx.fillText('Pull Trigger / Pinch to View Full Results', 512, 478);
          } else if (p.isPaused) {
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '600 36px sans-serif';
            ctx.fillText('Attention Tracking Paused', 512, 220);
            ctx.fillStyle = '#CBD5E1';
            ctx.font = '400 25px sans-serif';
            ctx.fillText(
              'Pull Trigger or Pinch when ready to resume.',
              512,
              290
            );
          } else {
            ctx.fillStyle = '#F8FAFC';
            ctx.font = '500 28px sans-serif';
            let y = 175;
            stageDef.instructions.forEach((inst) => {
              const adjusted = inst
                .replace('screen', 'space')
                .replace('SPACEBAR', 'TRIGGER or PINCH');
              const lines = wrapLines(ctx, adjusted, 820);
              lines.forEach((line) => {
                ctx.fillText(line, 512, y);
                y += 42;
              });
              y += 12;
            });

            ctx.fillStyle = '#F59E0B';
            ctx.beginPath();
            ctx.roundRect(272, 436, 480, 76, 20);
            ctx.fill();
            ctx.fillStyle = '#090D16';
            ctx.font = '700 26px sans-serif';
            ctx.fillText('Pull Trigger or Pinch to Begin', 512, 483);
          }
          modalTex.needsUpdate = true;
        }

        if (stripPanel.visible) {
          const ctx = stripCtx;
          ctx.clearRect(0, 0, 1024, 176);
          ctx.fillStyle = 'rgba(11, 15, 24, 0.86)';
          ctx.beginPath();
          ctx.roundRect(14, 14, 996, 148, 28);
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
          ctx.stroke();

          const remSecs = Math.max(
            0,
            Math.ceil((p.stageDurationMs - p.stageElapsedMs) / 1000)
          );
          const clockStr = `${Math.floor(remSecs / 60)}:${(remSecs % 60)
            .toString()
            .padStart(2, '0')}`;

          ctx.textAlign = 'left';
          ctx.fillStyle = '#FBBF24';
          ctx.font = '600 24px monospace';
          const sensorBadge =
            lastSensorSourceRef.current === 'webxr_eye_tracking'
              ? 'EYE TRACKING'
              : 'HEAD-GAZE';
          ctx.fillText(
            `${stageDef.code} · ${stageDef.shortLabel.toUpperCase()} · ${sensorBadge}`,
            48,
            72
          );

          ctx.fillStyle = '#CBD5E1';
          ctx.font = '500 22px sans-serif';
          const statusSub =
            p.stageId === 4
              ? p.cptFeedback
                ? p.cptFeedback.text
                : 'Pinch / Trigger on Double Pulse'
              : 'Grip button recenters view';
          ctx.fillText(statusSub, 48, 122);

          ctx.textAlign = 'right';
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 44px monospace';
          ctx.fillText(clockStr, 972, 90);

          ctx.fillStyle = '#94A3B8';
          ctx.font = '500 21px monospace';
          ctx.fillText(`Fixation ${p.liveTelemetry.targetFixationPct}%`, 972, 130);

          stripTex.needsUpdate = true;
        }
      };

      // ------------------------------------------------------------------
      // 5. WebXR Controllers & Input Listeners (Trigger / Pinch + Grip)
      // ------------------------------------------------------------------
      const handleXRSelect = (event: { data?: XRInputSource }) => {
        handleDebouncedXRSelect(event.data);
      };

      const handleXRSqueeze = () => {
        recenterRequestedRef.current = true;
      };

      const controller0 = renderer.xr.getController(0);
      const controller1 = renderer.xr.getController(1);
      controller0.addEventListener('selectstart', handleXRSelect);
      controller1.addEventListener('selectstart', handleXRSelect);
      controller0.addEventListener('squeezestart', handleXRSqueeze);
      controller1.addEventListener('squeezestart', handleXRSqueeze);
      scene.add(controller0);
      scene.add(controller1);

      // Also listen to session-level selectstart (handles gaze+pinch on Apple Vision Pro)
      const handlePointerMove = (e: PointerEvent) => {
        if (renderer.xr.isPresenting) return;
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        pointerNdcRef.current = {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: -(((e.clientY - rect.top) / rect.height) * 2 - 1),
          active: true,
        };
      };
      renderer.domElement.addEventListener('pointermove', handlePointerMove);

      // Resize observer for non-XR viewport
      const handleResize = () => {
        if (renderer.xr.isPresenting) return;
        const w = Math.max(320, container.clientWidth);
        const h = Math.max(240, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      };
      handleResize();
      const resizeObs = new ResizeObserver(handleResize);
      resizeObs.observe(container);

      // Pre-compile shaders if hardware GPU
      if (!isSoftwareGl) {
        try {
          renderer.compile(scene, camera);
        } catch {
          // ignore
        }
      }

      // ------------------------------------------------------------------
      // 6. Main Render & Spatial Telemetry Loop
      // ------------------------------------------------------------------
      let lastNow = performance.now();
      let simClockMs = 0;
      let softwareFrameId = 0;
      let lastEnvMode: XREnvironmentMode | null = null;
      let disposed = false;

      const applyEnvironmentAppearance = (
        env: XREnvironmentMode,
        inXR: boolean
      ) => {
        const isPassthrough = env === 'vr_passthrough';
        chamberGroup.visible = !isPassthrough;
        if (isPassthrough) {
          scene.background = null;
          scene.fog = null;
          renderer.setClearColor(0x000000, inXR ? 0 : 0.08);
        } else {
          scene.background = null;
          scene.fog = new THREE.FogExp2(0x05070b, 0.032);
          renderer.setClearColor(0x04060a, 1);
        }
      };

      const renderFrame = (now: number, xrFrame?: XRFrame) => {
        if (disposed) return;

        const rawDt = Math.min(100, Math.max(0, now - lastNow));
        lastNow = now;

        const p = propsRef.current;
        const inXR = renderer.xr.isPresenting;
        const effectiveDt = p.isStageRunning && !p.isPaused ? rawDt * p.playbackSpeed : 0;
        simClockMs += effectiveDt;

        if (lastEnvMode !== p.environmentMode || hudNeedsRedrawRef.current) {
          lastEnvMode = p.environmentMode;
          applyEnvironmentAppearance(p.environmentMode, inXR);
          redrawSpatialHud(inXR);
          hudNeedsRedrawRef.current = false;
        }

        // Get active camera (stereo XR camera when inside headset)
        const activeCam = inXR ? renderer.xr.getCamera() : camera;
        activeCam.getWorldPosition(_camPos);
        activeCam.getWorldQuaternion(_camQuat);
        _camForward.set(0, 0, -1).applyQuaternion(_camQuat).normalize();

        // Recenter Calibration Rig cleanly in front of user's gaze direction
        if (recenterRequestedRef.current) {
          recenterRequestedRef.current = false;
          rigAnchor.position.copy(_camPos);
          // Flatten look yaw onto XZ plane so rig sits level with horizon
          const yaw = Math.atan2(_camForward.x, _camForward.z);
          rigAnchor.rotation.set(0, yaw + Math.PI, 0);
          rigAnchor.updateMatrixWorld(true);
        }

        // Gentle chamber dust motion
        if (!p.reducedMotion && !p.isPaused) {
          dustSeeds.forEach((s, idx) => {
            s.y += s.speedY * (rawDt / 1000);
            if (s.y > 2.4) s.y = -1.1;
            if (s.y < -1.1) s.y = 2.4;
            _dummyMatrix.makeScale(s.scale, s.scale, s.scale);
            _dummyMatrix.setPosition(s.x, s.y, s.z);
            dustInstanced.setMatrixAt(idx, _dummyMatrix);
          });
          dustInstanced.instanceMatrix.needsUpdate = true;
        }

        // Rotate precision gimbal rings smoothly
        if (!p.reducedMotion) {
          innerGimbal.rotation.z = now * 0.00028;
          innerGimbal.rotation.y = Math.sin(now * 0.00035) * 0.25;
          outerGimbal.rotation.z = -now * 0.00018;
        }

        // Position 3D distractors in true spherical peripheral space
        const tSec = simClockMs / 1000;
        const stageSec = p.stageElapsedMs / 1000;
        const motionFactor = p.reducedMotion ? 0.45 : 1.0;

        Object.values(distractorPool).forEach((d) => {
          d.group.visible = false;
        });

        interface Active3DDistractor {
          id: string;
          worldPos: THREE.Vector3;
        }
        const active3DDistractors: Active3DDistractor[] = [];
        let distractorIdx = 0;

        const placeSphericalDistractor = (
          key: keyof typeof distractorPool,
          id: string,
          azimuthRad: number,
          elevationRad: number,
          distanceM: number,
          opacity: number
        ) => {
          const vis = distractorPool[key];
          vis.group.visible = true;
          const x = Math.sin(azimuthRad) * Math.cos(elevationRad) * distanceM;
          const y = Math.sin(elevationRad) * distanceM;
          const z = -Math.cos(azimuthRad) * Math.cos(elevationRad) * distanceM;
          vis.group.position.set(x, y, z);
          vis.group.lookAt(_camPos);
          vis.coreMat.opacity = opacity;
          vis.ringMat.opacity = opacity * 0.75;
          vis.spriteMat.opacity = opacity * 0.75;

          const worldPos = _distractorWorldPool[distractorIdx % _distractorWorldPool.length];
          distractorIdx += 1;
          vis.group.getWorldPosition(worldPos);
          active3DDistractors.push({ id, worldPos });

          if (Math.abs(azimuthRad) > 0.35 && Math.random() < 0.008) {
            const pan = Math.max(-1, Math.min(1, Math.sin(azimuthRad)));
            xrSoundEngine.playPeripheralSpatialCue(pan, id === 'blue_orbital' ? 520 : 660);
          }
        };

        if (p.stageId >= 2 && p.stageId <= 4 && p.isStageRunning) {
          if (p.stageId === 2) {
            if (stageSec < 24) {
              const angle = tSec * 0.68 * motionFactor;
              const az = Math.cos(angle) * 0.62;
              const el = Math.sin(angle) * 0.34;
              const dist = RIG_DISTANCE_M - 0.15 + Math.sin(tSec * 0.5) * 0.25;
              placeSphericalDistractor(
                'cyan_primary',
                'cyan_primary',
                az,
                el,
                dist,
                Math.min(1, stageSec / 1.5)
              );
            } else {
              const az =
                Math.sin(tSec * 0.85 * motionFactor) * 0.65 +
                Math.cos(tSec * 1.43 * motionFactor) * 0.22;
              const el =
                Math.cos(tSec * 0.67 * motionFactor) * 0.36 +
                Math.sin(tSec * 1.19 * motionFactor) * 0.12;
              placeSphericalDistractor(
                'cyan_primary',
                'cyan_primary',
                az,
                el,
                RIG_DISTANCE_M - 0.12,
                1
              );
            }
          } else {
            const speedMod = p.stageId === 3 && stageSec > 28 ? 1.25 : 1.0;
            const az1 =
              Math.sin(tSec * 0.9 * speedMod * motionFactor) * 0.68 +
              Math.cos(tSec * 1.5 * motionFactor) * 0.18;
            const el1 =
              Math.cos(tSec * 0.75 * speedMod * motionFactor) * 0.34 +
              Math.sin(tSec * 1.3 * motionFactor) * 0.12;
            const pulseAlpha =
              p.stageId === 3 && stageSec > 22
                ? 0.65 + 0.35 * Math.sin(tSec * 3.1)
                : 1.0;
            placeSphericalDistractor(
              'cyan_primary',
              'cyan_primary',
              az1,
              el1,
              RIG_DISTANCE_M - 0.15,
              pulseAlpha
            );

            if (p.stageId === 4 || stageSec >= 8) {
              const enterAlpha =
                p.stageId === 3 ? Math.min(1, (stageSec - 8) / 2) : 1;
              const orbAngle = -tSec * 0.92 * motionFactor + 1.4;
              placeSphericalDistractor(
                'blue_orbital',
                'blue_orbital',
                Math.cos(orbAngle) * 0.82,
                Math.sin(orbAngle * 1.15) * 0.28,
                RIG_DISTANCE_M + 0.12,
                enterAlpha
              );
            }

            if (p.stageId === 3 && stageSec >= 18) {
              const sweepCycle = (stageSec - 18) % 13;
              if (sweepCycle < 3.6) {
                const prog = sweepCycle / 3.6;
                const azSweep = -0.92 + prog * 1.84;
                const elSweep = Math.sin(prog * Math.PI) * 0.24 - 0.08;
                placeSphericalDistractor(
                  'cyan_sweep',
                  'cyan_sweep',
                  azSweep,
                  elSweep,
                  RIG_DISTANCE_M - 0.32,
                  Math.sin(prog * Math.PI) * 0.95
                );
              }
            }

            if (p.stageId === 3 && stageSec >= 32) {
              const pulseSlot = Math.floor((stageSec - 32) / 6.5);
              const slotAge = (stageSec - 32) % 6.5;
              if (slotAge < 3.2) {
                const pseudoAngle = (pulseSlot * 2.39996) % (Math.PI * 2);
                placeSphericalDistractor(
                  'transient_violet',
                  `transient_violet_${pulseSlot}`,
                  Math.cos(pseudoAngle) * 0.78,
                  Math.sin(pseudoAngle) * 0.38,
                  RIG_DISTANCE_M - 0.08,
                  Math.sin((slotAge / 3.2) * Math.PI) * 0.9
                );
              }
            }
          }
        }

        // Stage 4: Primary Core Double-Pulse Scheduler
        let pulseScaleOffset = 0;
        let pulseFlashAlpha = 0;
        if (p.stageId === 4 && p.isStageRunning && !p.isPaused) {
          if (
            p.stageElapsedMs >= nextPulseDueAtMsRef.current &&
            !activePulseRef.current
          ) {
            const isDouble = Math.random() < 0.42;
            const pulseType = isDouble ? 'double' : 'single';
            activePulseRef.current = {
              type: pulseType,
              startedAtMs: p.stageElapsedMs,
            };
            gazeEngine.registerPulseTrial(pulseType, 2200);
            p.onPulseTriggered?.(pulseType);

            if (pulseType === 'double') {
              xrSoundEngine.playDoublePulseCue();
            }

            if (p.trackingMode === 'investor_demo_synthetic') {
              const prof = INVESTOR_DEMO_PROFILES[p.demoProfileId].behaviorParams;
              if (pulseType === 'double' && Math.random() < prof.cptHitRate) {
                const jitter = (Math.random() - 0.5) * 2 * prof.cptRtJitterMs;
                const rt = Math.max(260, prof.cptMeanRtMs + jitter);
                scheduledSyntheticResponseRef.current = {
                  triggerAtMs: p.stageElapsedMs + 260 + rt,
                  type: 'hit',
                  fired: false,
                };
              } else if (
                pulseType === 'single' &&
                Math.random() < prof.cptFalseAlarmRate
              ) {
                scheduledSyntheticResponseRef.current = {
                  triggerAtMs: p.stageElapsedMs + 340 + Math.random() * 280,
                  type: 'false_alarm',
                  fired: false,
                };
              }
            }

            nextPulseDueAtMsRef.current =
              p.stageElapsedMs + 3600 + Math.random() * 2600;
          }

          if (
            p.trackingMode === 'investor_demo_synthetic' &&
            scheduledSyntheticResponseRef.current &&
            !scheduledSyntheticResponseRef.current.fired &&
            p.stageElapsedMs >= scheduledSyntheticResponseRef.current.triggerAtMs
          ) {
            scheduledSyntheticResponseRef.current.fired = true;
            const res = gazeEngine.recordParticipantResponse();
            if (
              res.accepted &&
              (res.outcome === 'correct_hit' || res.outcome === 'false_alarm')
            ) {
              p.onSyntheticCPTResponse?.(res.outcome, res.reactionMs);
            }
          }

          if (activePulseRef.current) {
            const age = p.stageElapsedMs - activePulseRef.current.startedAtMs;
            if (activePulseRef.current.type === 'single') {
              if (age < 420) {
                const env = Math.sin((age / 420) * Math.PI);
                pulseScaleOffset = env * 0.24;
                pulseFlashAlpha = env * 0.45;
              } else {
                activePulseRef.current = null;
              }
            } else {
              if (age < 180) {
                const env1 = Math.sin((age / 180) * Math.PI);
                pulseScaleOffset = env1 * 0.28;
                pulseFlashAlpha = env1 * 0.72;
              } else if (age < 270) {
                pulseScaleOffset = 0.02;
                pulseFlashAlpha = 0.08;
              } else if (age < 520) {
                const env2 = Math.sin(((age - 270) / 250) * Math.PI);
                pulseScaleOffset = env2 * 0.36;
                pulseFlashAlpha = env2 * 0.95;
              } else {
                activePulseRef.current = null;
              }
            }
          }

          gazeEngine.finalizePendingTrials();
        }

        // Animate Amber Core breathing + double-pulse shockwave
        const breath = p.reducedMotion
          ? 1.0
          : 1 + 0.065 * Math.sin(now * 0.0018);
        const coreScale = breath + pulseScaleOffset;
        coreMesh.scale.setScalar(coreScale);
        shellMesh.scale.setScalar(coreScale);
        coreMat.emissiveIntensity = 1.4 + pulseFlashAlpha * 2.0;
        coronaMat.opacity = Math.min(1, 0.62 + pulseFlashAlpha * 0.55);
        coronaSprite.scale.setScalar(0.88 * (1 + pulseFlashAlpha * 0.35));

        if (pulseFlashAlpha > 0.25 && activePulseRef.current?.type === 'double') {
          const ringAge = p.stageElapsedMs - activePulseRef.current.startedAtMs;
          if (ringAge > 250) {
            const prog = Math.min(1, (ringAge - 250) / 360);
            shockwaveRing.visible = true;
            shockwaveRing.scale.setScalar(1 + prog * 1.45);
            shockwaveMat.opacity = (1 - prog) * 0.82;
          } else {
            shockwaveRing.visible = false;
          }
        } else {
          shockwaveRing.visible = false;
        }

        // Compute Spatial Gaze Origin & Direction (Hardware WebXR Eye-Gaze if exposed, else Headset Pose, Demo, or Pointer)
        targetAnchor.getWorldPosition(_vecA);
        targetAnchor.lookAt(_camPos);

        _gazeOrigin.copy(_camPos);
        let activeSensorSource: GazeSensorSource = 'browser_pointer';

        if (inXR) {
          let resolvedEyeRay = false;
          if (xrFrame) {
            try {
              const refSpace = renderer.xr.getReferenceSpace();
              if (refSpace) {
                const sources = xrFrame.session.inputSources;
                for (let i = 0; i < sources.length; i += 1) {
                  const src = sources[i];
                  if (src.targetRayMode === 'gaze') {
                    const gazePose = xrFrame.getPose(src.targetRaySpace, refSpace);
                    if (gazePose?.transform) {
                      const pos = gazePose.transform.position;
                      const ori = gazePose.transform.orientation;
                      _eyeRayOrigin.set(pos.x, pos.y, pos.z);
                      _eyeRayQuat.set(ori.x, ori.y, ori.z, ori.w);
                      _eyeRayDir.set(0, 0, -1).applyQuaternion(_eyeRayQuat).normalize();
                      _gazeOrigin.copy(_eyeRayOrigin);
                      _vecB.copy(_eyeRayDir);
                      resolvedEyeRay = true;
                      activeSensorSource = 'webxr_eye_tracking';
                      break;
                    }
                  }
                }
              }
            } catch {
              resolvedEyeRay = false;
            }
          }

          if (!resolvedEyeRay) {
            const transient = transientEyeRayRef.current;
            if (transient && now <= transient.expiresAtMs) {
              _gazeOrigin.copy(transient.origin);
              _vecB.copy(transient.dir);
              activeSensorSource = 'webxr_head_pose';
            } else {
              if (transient && now > transient.expiresAtMs) {
                transientEyeRayRef.current = null;
              }
              _vecB.copy(_camForward);
              activeSensorSource = 'webxr_head_pose';
            }
          }
        } else if (
          p.trackingMode === 'investor_demo_synthetic' &&
          p.isStageRunning &&
          !p.isPaused
        ) {
          activeSensorSource = 'synthetic_demo';
          // Project synthetic 2D gaze offset into angular offset around target
          const synth = syntheticGazeRef.current.step(
            simClockMs,
            effectiveDt,
            0,
            0,
            p.demoProfileId,
            active3DDistractors.map((d) => ({
              id: d.id,
              x: d.worldPos.x * 320,
              y: -d.worldPos.y * 320,
            })),
            p.stageId
          );
          _ndc.set(
            THREE.MathUtils.clamp(synth.x / 460, -0.85, 0.85),
            THREE.MathUtils.clamp(-synth.y / 320, -0.85, 0.85)
          );
          _raycaster.setFromCamera(_ndc, camera);
          _vecB.copy(_raycaster.ray.direction).normalize();
        } else if (pointerNdcRef.current.active) {
          activeSensorSource = 'browser_pointer';
          _ndc.set(pointerNdcRef.current.x, pointerNdcRef.current.y);
          _raycaster.setFromCamera(_ndc, camera);
          _vecB.copy(_raycaster.ray.direction).normalize();
        } else {
          activeSensorSource = 'browser_pointer';
          _vecB.copy(_camForward);
        }

        if (activeSensorSource !== lastSensorSourceRef.current) {
          lastSensorSourceRef.current = activeSensorSource;
          p.onGazeSensorChange?.(activeSensorSource);
          hudNeedsRedrawRef.current = true;
        }

        // Position Reticle cleanly on the plane of the Amber Core along the gaze ray
        _gazePlane.setFromNormalAndCoplanarPoint(
          _vecC.subVectors(_gazeOrigin, _vecA).normalize(),
          _vecA
        );
        const rayDist = _vecB.dot(_gazePlane.normal);
        if (Math.abs(rayDist) > 0.001) {
          const t =
            -(_gazeOrigin.dot(_gazePlane.normal) + _gazePlane.constant) / rayDist;
          if (t > 0.4 && t < 12) {
            _planeHit.copy(_gazeOrigin).addScaledVector(_vecB, t);
            // Pull reticle 6cm toward viewer so it never clips inside spheres
            reticleGroup.position
              .copy(_planeHit)
              .addScaledVector(_vecB, -0.06);
          } else {
            reticleGroup.position
              .copy(_gazeOrigin)
              .addScaledVector(_vecB, RIG_DISTANCE_M - 0.12);
          }
        } else {
          reticleGroup.position
            .copy(_gazeOrigin)
            .addScaledVector(_vecB, RIG_DISTANCE_M - 0.12);
        }
        reticleGroup.lookAt(_gazeOrigin);

        // Compute angular separation between gaze ray and Target / Distractors
        let nextGazeState: GazeStateType = lastGazeStateRef.current;
        if (p.isStageRunning) {
          if (p.isPaused) {
            gazeEngine.advancePausedTime(rawDt);
            nextGazeState = 'paused';
          } else {
            const dirToTarget = _vecC.subVectors(_vecA, _gazeOrigin).normalize();
            const targetAngleRad = Math.acos(
              THREE.MathUtils.clamp(_vecB.dot(dirToTarget), -1, 1)
            );

            // Map angular space cleanly to GazeTrackingEngine pixel space (scale 1 rad = 1000 units)
            const targetAngleUnits = targetAngleRad * 1000;
            const targetCapUnits = TARGET_CAPTURE_ANGLE_RAD * 1000;

            const distractorCircles: ActiveDistractorCircle[] =
              active3DDistractors.map((d) => {
                _dirToD.subVectors(d.worldPos, _gazeOrigin).normalize();
                const distAngle = Math.acos(
                  THREE.MathUtils.clamp(_vecB.dot(_dirToD), -1, 1)
                );
                // Place at exact angular distance from gaze (0,0) so GazeTrackingEngine checks radial capture identically
                return {
                  id: d.id,
                  x: distAngle * 1000,
                  y: 0,
                  radius: DISTRACTOR_CAPTURE_ANGLE_RAD * 1000,
                };
              });

            nextGazeState = gazeEngine.recordSample(
              effectiveDt,
              0,
              0,
              targetAngleUnits,
              0,
              targetCapUnits,
              distractorCircles,
              false
            );
          }

          if (nextGazeState !== lastGazeStateRef.current) {
            lastGazeStateRef.current = nextGazeState;
            p.onGazeStateChange?.(nextGazeState);
          }
        }

        // Update reticle & target boundary visual lock state
        reticleGroup.visible = p.isStageRunning && p.stageId < 5;
        if (nextGazeState === 'target') {
          reticleRingMat.color.setHex(0xfbbf24);
          reticleDotMat.color.setHex(0xfbbf24);
          boundaryMat.color.setHex(0xf59e0b);
          boundaryMat.opacity = 0.48;
        } else if (nextGazeState === 'distractor') {
          reticleRingMat.color.setHex(0x22d3ee);
          reticleDotMat.color.setHex(0x22d3ee);
          boundaryMat.color.setHex(0x64748b);
          boundaryMat.opacity = 0.18;
        } else {
          reticleRingMat.color.setHex(0x94a3b8);
          reticleDotMat.color.setHex(0x94a3b8);
          boundaryMat.color.setHex(0x64748b);
          boundaryMat.opacity = 0.16;
        }

        renderer.render(scene, camera);
      };

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          softwareFrameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            softwareFrameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            softwareFrameId = window.setTimeout(cb, 80);
          }
        };
        softwareFrameId = window.setTimeout(poll, 5);
      };

      if (isSoftwareGl) {
        const softLoop = () => {
          if (disposed) return;
          renderFrame(performance.now());
          afterDraw(softLoop);
        };
        softLoop();
      } else {
        renderer.setAnimationLoop((time, xrFrame) => {
          renderFrame(time || performance.now(), xrFrame);
        });
      }

      return () => {
        disposed = true;
        window.clearTimeout(softwareFrameId);
        renderer.setAnimationLoop(null);

        if (xrSessionRef.current) {
          xrSessionRef.current.end().catch(() => {});
          xrSessionRef.current = null;
        }

        resizeObs.disconnect();
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener(
          'webglcontextlost',
          handleContextLost
        );
        renderer.domElement.removeEventListener(
          'webglcontextrestored',
          handleContextRestored
        );
        controller0.removeEventListener('selectstart', handleXRSelect);
        controller1.removeEventListener('selectstart', handleXRSelect);
        controller0.removeEventListener('squeezestart', handleXRSqueeze);
        controller1.removeEventListener('squeezestart', handleXRSqueeze);

        // Dispose geometries, materials, textures cleanly
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
            obj.geometry?.dispose();
            const mats = Array.isArray(obj.material)
              ? obj.material
              : [obj.material];
            mats.forEach((m) => {
              if (!m) return;
              if ('map' in m && m.map) (m.map as THREE.Texture).dispose();
              m.dispose();
            });
          }
        });
        envRT.dispose();
        amberGlowTex.dispose();
        cyanGlowTex.dispose();
        blueGlowTex.dispose();
        violetGlowTex.dispose();
        domeTex.dispose();
        modalTex.dispose();
        stripTex.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        rendererRef.current = null;
      };
    }, [gazeEngine]);

    return (
      <div className="relative w-full h-full min-h-[460px] rounded-2xl overflow-hidden border border-slate-800/90 bg-[#04060A]">
        <div ref={mountRef} className="w-full h-full min-h-[460px]" />
        {contextLost && (
          <div className="absolute inset-0 bg-[#05070B]/95 flex flex-col items-center justify-center p-6 text-center z-30">
            <p className="text-sm font-medium text-amber-300">
              WebGL Graphics Context Paused
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-sm">
              Your headset or browser suspended GPU rendering. Refresh or reopen the 3D scene to resume.
            </p>
          </div>
        )}
      </div>
    );
  }
);

WebXRSimulationCanvas.displayName = 'WebXRSimulationCanvas';
