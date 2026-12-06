import React, { useCallback, useEffect, useState } from 'react';
import {
  CognitivePerformanceReport,
  DemoProfileId,
  TrackingMode,
  WebXRCapabilities,
  XREnvironmentMode,
  XRViewMode,
} from '../../services/xr/xrTypes';
import { probeWebXRCapabilities } from '../../services/xr/webxrCapabilities';
import { xrSoundEngine } from '../../services/xr/xrSoundEngine';
import { GuidedTour, TourStep } from '../GuidedTour';
import { NeuralPlanXRLanding } from './NeuralPlanXRLanding';
import { SimulationStageManager } from './SimulationStageManager';
import { CognitiveResultsDashboard } from './CognitiveResultsDashboard';

interface NeuralPlanXRPortalProps {
  initialEnvMode?: XREnvironmentMode;
  isSignedIn?: boolean;
  userDisplayName?: string | null;
  onSignInToSync?: () => Promise<void>;
  onClosePortal: () => void;
  onSessionComplete?: () => void;
}

const XR_LAST_REPORT_STORAGE_KEY = 'neuralplan_xr_last_report_v1';
const XR_TESTER_LABEL_KEY = 'neuralplan_xr_tester_label_v1';
const XR_WALKTHROUGH_COMPLETED_KEY = 'neuralplan_xr_walkthrough_completed_v1';

const XR_TOUR_STEPS: TourStep[] = [
  {
    id: 'xr-headset-status',
    targetSelector: '[data-tour="xr-headset-status"]',
    sectionLabel: 'Headset Connection',
    title: 'Connect or Check Your VR Headset',
    description:
      'Plug in a wired/Link headset (Quest Link, SteamVR/OpenXR) and click Check Headset, or open NeuralPlan inside your Quest, Vision Pro, or Pico browser. No headset nearby? You can still run the full 3D/2D experience right on your screen.',
    preferredPlacement: 'bottom',
  },
  {
    id: 'xr-env-selector',
    targetSelector: '[data-tour="xr-env-selector"]',
    sectionLabel: 'Spatial Room',
    title: 'Pick Chamber, Mixed Reality, or 2D',
    description:
      'Choose the 360° 3D Obsidian Chamber (works on every headset), Mixed Reality Room passthrough (Quest 3/Pro & Vision Pro), or the flat 2D Desktop Canvas.',
    preferredPlacement: 'bottom',
  },
  {
    id: 'xr-tester-tag',
    targetSelector: '[data-tour="xr-tester-tag"]',
    sectionLabel: 'Guest & Tester Tag',
    title: 'Instant Runs & Tester Labeling',
    description:
      'Sessions run immediately—even without signing into Google inside a headset. Add an optional tester name or headset tag so your exported PDF/JSON report stays clearly labeled.',
    preferredPlacement: 'top',
  },
  {
    id: 'xr-launch-actions',
    targetSelector: '[data-tour="xr-launch-actions"]',
    sectionLabel: 'Launch Flow',
    title: 'Start Interactive VR or Automated Demo',
    description:
      'Click Launch VR Experience (or Preview 3D on Screen) to enter Stage 01 through Stage 05. Use Explore Demonstration anytime to preview synthetic attention profiles across all stages.',
    preferredPlacement: 'top',
  },
  {
    id: 'xr-audio-controls',
    targetSelector: '[data-tour="xr-audio-controls"]',
    sectionLabel: 'Voice & Share Controls',
    title: 'Voice Prompts, Audio & VR Share Link',
    description:
      'Voice Prompts guide you verbally through every stage by default. Toggle spatial stereo audio, reduced motion, or Copy VR Test Link (?xr=1) to open straight inside a standalone headset browser.',
    preferredPlacement: 'bottom',
  },
  {
    id: 'xr-compatibility',
    targetSelector: '[data-tour="xr-compatibility"]',
    sectionLabel: 'Hardware & Browsers',
    title: 'Compatible Headsets & Browsers',
    description:
      'Review the exact list of supported standalone headsets, PCVR browsers, input methods, and screen fallbacks here whenever onboarding a new tester.',
    preferredPlacement: 'top',
  },
];

export const NeuralPlanXRPortal: React.FC<NeuralPlanXRPortalProps> = ({
  initialEnvMode = 'vr_chamber',
  isSignedIn = false,
  userDisplayName = null,
  onSignInToSync,
  onClosePortal,
  onSessionComplete,
}) => {
  const [viewMode, setViewMode] = useState<XRViewMode>('landing');
  const [selectedEnv, setSelectedEnv] = useState<XREnvironmentMode>(initialEnvMode);
  const [trackingMode, setTrackingMode] = useState<TrackingMode>(
    initialEnvMode === '2d_simulation' ? 'interactive_cursor' : 'webxr_headset'
  );
  const [demoProfileId, setDemoProfileId] = useState<DemoProfileId>('profile_b');
  const [testerLabel, setTesterLabel] = useState<string>(() => {
    try {
      return localStorage.getItem(XR_TESTER_LABEL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [xrCapabilities, setXrCapabilities] = useState<WebXRCapabilities>({
    checked: false,
    hasNavigatorXR: false,
    supportsImmersiveVR: false,
    supportsImmersiveAR: false,
    likelyHeadsetBrowser: false,
    headsetPlatformHint: null,
  });
  const [isCheckingXR, setIsCheckingXR] = useState<boolean>(false);
  const [showXRTour, setShowXRTour] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false); // Muted ambient cues by default
  const [voiceGuidanceEnabled, setVoiceGuidanceEnabled] = useState<boolean>(true);
  const [sessionKey, setSessionKey] = useState<number>(1);
  const [activeReport, setActiveReport] =
    useState<CognitivePerformanceReport | null>(() => {
      try {
        const saved = localStorage.getItem(XR_LAST_REPORT_STORAGE_KEY);
        return saved ? (JSON.parse(saved) as CognitivePerformanceReport) : null;
      } catch {
        return null;
      }
    });

  const refreshXRCapabilities = useCallback(async (): Promise<WebXRCapabilities> => {
    setIsCheckingXR(true);
    try {
      const caps = await probeWebXRCapabilities();
      setXrCapabilities(caps);
      return caps;
    } finally {
      setIsCheckingXR(false);
    }
  }, []);

  useEffect(() => {
    refreshXRCapabilities();
    const xr =
      typeof navigator !== 'undefined' && 'xr' in navigator
        ? (navigator.xr as unknown as EventTarget | undefined)
        : undefined;
    if (xr && typeof xr.addEventListener === 'function') {
      const handleDeviceChange = () => {
        refreshXRCapabilities();
      };
      xr.addEventListener('devicechange', handleDeviceChange);
      return () => {
        xr.removeEventListener('devicechange', handleDeviceChange);
      };
    }
  }, [refreshXRCapabilities]);

  // Auto-launch the first-time spotlight walkthrough once upon opening NeuralPlan XR landing
  useEffect(() => {
    if (viewMode !== 'landing') {
      setShowXRTour(false);
      return;
    }
    try {
      if (localStorage.getItem(XR_WALKTHROUGH_COMPLETED_KEY) === 'true') {
        return;
      }
    } catch {
      // Proceed if storage unavailable
    }
    const timer = window.setTimeout(() => {
      setShowXRTour(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [viewMode]);

  const handleCloseXRTour = useCallback(() => {
    setShowXRTour(false);
    try {
      localStorage.setItem(XR_WALKTHROUGH_COMPLETED_KEY, 'true');
    } catch {
      // Ignore storage failures
    }
  }, []);

  useEffect(() => {
    xrSoundEngine.setVoiceEnabled(voiceGuidanceEnabled);
  }, [voiceGuidanceEnabled]);

  useEffect(() => {
    xrSoundEngine.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(XR_TESTER_LABEL_KEY, testerLabel);
    } catch {
      // Ignore storage errors
    }
  }, [testerLabel]);

  useEffect(() => {
    if (activeReport) {
      try {
        localStorage.setItem(
          XR_LAST_REPORT_STORAGE_KEY,
          JSON.stringify(activeReport)
        );
      } catch {
        // Ignore quota limits
      }
    }
  }, [activeReport]);

  const handleToggleVoiceGuidance = useCallback(() => {
    setVoiceGuidanceEnabled((prev) => {
      const next = !prev;
      xrSoundEngine.setVoiceEnabled(next);
      if (next) {
        xrSoundEngine.speakGuidance('Voice prompts enabled.', { force: true });
      }
      return next;
    });
  }, []);

  const handleStartInteractive = () => {
    setShowXRTour(false);
    setTrackingMode(
      selectedEnv === '2d_simulation' ? 'interactive_cursor' : 'webxr_headset'
    );
    setSessionKey((k) => k + 1);
    setViewMode('simulation');
  };

  const handleStartDemo = (profileId: DemoProfileId) => {
    setShowXRTour(false);
    setTrackingMode('investor_demo_synthetic');
    setDemoProfileId(profileId);
    setSessionKey((k) => k + 1);
    setViewMode('simulation');
  };

  const handleCompleteReport = (report: CognitivePerformanceReport) => {
    setActiveReport(report);
    setViewMode('results');
    onSessionComplete?.();
  };

  if (viewMode === 'simulation') {
    return (
      <SimulationStageManager
        key={sessionKey}
        initialTrackingMode={trackingMode}
        initialEnvironmentMode={selectedEnv}
        initialDemoProfileId={demoProfileId}
        xrCapabilities={xrCapabilities}
        onRefreshXR={refreshXRCapabilities}
        testerLabel={testerLabel}
        isGuestSession={!isSignedIn}
        reducedMotion={reducedMotion}
        onToggleReducedMotion={() => setReducedMotion((v) => !v)}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        voiceGuidanceEnabled={voiceGuidanceEnabled}
        onToggleVoiceGuidance={handleToggleVoiceGuidance}
        onCompleteReport={handleCompleteReport}
        onExitToLanding={() => {
          xrSoundEngine.stopSpeaking();
          setViewMode('landing');
        }}
      />
    );
  }

  if (viewMode === 'results' && activeReport) {
    return (
      <CognitiveResultsDashboard
        report={activeReport}
        isSignedIn={isSignedIn}
        onSignInToSync={onSignInToSync}
        onRetakeInteractive={handleStartInteractive}
        onRunDemoProfile={handleStartDemo}
        onBackToXRLanding={() => setViewMode('landing')}
        onReturnToNeuralPlan={onClosePortal}
      />
    );
  }

  return (
    <>
      <NeuralPlanXRLanding
        selectedEnv={selectedEnv}
        onSelectEnv={setSelectedEnv}
        xrCapabilities={xrCapabilities}
        isCheckingXR={isCheckingXR}
        onRefreshXR={refreshXRCapabilities}
        isSignedIn={isSignedIn}
        userDisplayName={userDisplayName}
        testerLabel={testerLabel}
        onChangeTesterLabel={setTesterLabel}
        onStartInteractive={handleStartInteractive}
        onStartDemo={handleStartDemo}
        onBackToDashboard={() => {
          xrSoundEngine.stopSpeaking();
          onClosePortal();
        }}
        onOpenTour={() => setShowXRTour(true)}
        reducedMotion={reducedMotion}
        onToggleReducedMotion={() => setReducedMotion((v) => !v)}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        voiceGuidanceEnabled={voiceGuidanceEnabled}
        onToggleVoiceGuidance={handleToggleVoiceGuidance}
        lastReportAvailable={!!activeReport}
        onViewLastReport={() => {
          if (activeReport) setViewMode('results');
        }}
      />
      <GuidedTour
        isOpen={showXRTour}
        steps={XR_TOUR_STEPS}
        onFinish={handleCloseXRTour}
        onSkip={handleCloseXRTour}
      />
    </>
  );
};
