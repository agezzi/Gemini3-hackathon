import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Eye,
  Activity,
  Glasses,
  Globe,
  Layers,
  MessageSquare,
  Monitor,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DemoProfileId,
  WebXRCapabilities,
  XREnvironmentMode,
} from '../../services/xr/xrTypes';
import { INVESTOR_DEMO_PROFILES } from '../../services/xr/investorDemoProfiles';
import { buildShareableVRLink } from '../../services/xr/webxrCapabilities';
import { xrSoundEngine } from '../../services/xr/xrSoundEngine';
import { VrHeadsetIcon } from './VrHeadsetIcon';

interface NeuralPlanXRLandingProps {
  selectedEnv: XREnvironmentMode;
  onSelectEnv: (env: XREnvironmentMode) => void;
  xrCapabilities: WebXRCapabilities;
  isCheckingXR: boolean;
  onRefreshXR: () => Promise<WebXRCapabilities>;
  isSignedIn: boolean;
  userDisplayName?: string | null;
  testerLabel: string;
  onChangeTesterLabel: (label: string) => void;
  onStartInteractive: () => void;
  onStartDemo: (profileId: DemoProfileId) => void;
  onBackToDashboard: () => void;
  onOpenTour: () => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  voiceGuidanceEnabled: boolean;
  onToggleVoiceGuidance: () => void;
  lastReportAvailable: boolean;
  onViewLastReport: () => void;
}

export const NeuralPlanXRLanding: React.FC<NeuralPlanXRLandingProps> = ({
  selectedEnv,
  onSelectEnv,
  xrCapabilities,
  isCheckingXR,
  onRefreshXR,
  isSignedIn,
  userDisplayName,
  testerLabel,
  onChangeTesterLabel,
  onStartInteractive,
  onStartDemo,
  onBackToDashboard,
  onOpenTour,
  reducedMotion,
  onToggleReducedMotion,
  soundEnabled,
  onToggleSound,
  voiceGuidanceEnabled,
  onToggleVoiceGuidance,
  lastReportAvailable,
  onViewLastReport,
}) => {
  const [selectedDemoProfile, setSelectedDemoProfile] =
    useState<DemoProfileId>('profile_b');
  const [showDemoPicker, setShowDemoPicker] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [manualCheckHint, setManualCheckHint] = useState<string | null>(null);

  const hasDetectedHeadset =
    xrCapabilities.supportsImmersiveVR || xrCapabilities.supportsImmersiveAR;

  const handleCopyGuestLink = async () => {
    const url = buildShareableVRLink(selectedEnv);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Fallback prompt-free copy selection if clipboard API is unavailable
      setCopiedLink(false);
    }
  };

  const handleRecheckHeadset = async () => {
    setManualCheckHint(null);
    const caps = await onRefreshXR();
    if (caps.supportsImmersiveVR || caps.supportsImmersiveAR) {
      setManualCheckHint(null);
      xrSoundEngine.speakGuidance(
        'VR headset detected and ready. Put on your headset and launch when ready.'
      );
    } else {
      setManualCheckHint(
        'No wired headset detected in this browser yet. Plug in via Quest Link / OpenXR, open NeuralPlan inside your headset browser, or preview on screen below.'
      );
    }
  };

  const handlePrimaryLaunch = () => {
    if (selectedEnv !== '2d_simulation') {
      xrSoundEngine.speakGuidance(
        hasDetectedHeadset
          ? 'Entering NeuralPlan XR. Put on your headset and choose Enter VR Headset, or press Start Stage.'
          : 'Starting NeuralPlan XR on-screen preview. Press Start Stage when ready, or connect a headset anytime.'
      );
    } else {
      xrSoundEngine.speakGuidance(
        'Starting NeuralPlan 2D focus simulation. Press Start Stage when ready.'
      );
    }
    onStartInteractive();
  };

  const headsetStatusText = xrCapabilities.supportsImmersiveAR
    ? `WebXR VR + Passthrough Ready · ${xrCapabilities.headsetPlatformHint || 'Headset Browser'}`
    : xrCapabilities.supportsImmersiveVR
    ? `WebXR VR Ready · ${xrCapabilities.headsetPlatformHint || 'Headset Browser'}`
    : 'Plug in a Headset or Preview on Screen';

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 flex flex-col">
      {/* Minimal Scientific Header */}
      <header className="border-b border-slate-800/80 bg-[#0B0E17]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>NeuralPlan Dashboard</span>
            </button>
            <span className="text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2">
              <VrHeadsetIcon className="w-4 h-4 text-amber-400" />
              <span>NeuralPlan XR</span>
            </span>
          </div>

          <div data-tour="xr-audio-controls" className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {lastReportAvailable && (
              <button
                type="button"
                onClick={onViewLastReport}
                className="px-3 py-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 border border-amber-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Previous Session Report
              </button>
            )}

            <button
              type="button"
              onClick={onOpenTour}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              title="Replay guided tour of NeuralPlan XR"
            >
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Guide</span>
            </button>

            <button
              type="button"
              onClick={handleCopyGuestLink}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              title="Copy direct VR test link to open inside a standalone headset"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span>{copiedLink ? 'VR Link Copied' : 'Copy VR Test Link'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleVoiceGuidance}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                voiceGuidanceEnabled
                  ? 'bg-slate-800 border-cyan-500/40 text-cyan-300'
                  : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
              title="Toggle spoken voice guidance prompts"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {voiceGuidanceEnabled ? 'Voice Prompts On' : 'Voice Prompts Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              className={`p-2 rounded-lg border transition-colors ${
                soundEnabled
                  ? 'bg-slate-800 border-amber-500/40 text-amber-300'
                  : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
              title={soundEnabled ? 'Mute spatial audio cues' : 'Enable spatial audio cues'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleReducedMotion}
              className={`p-2 rounded-lg border transition-colors ${
                reducedMotion
                  ? 'bg-slate-800 border-amber-500/40 text-amber-300'
                  : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
              title="Toggle reduced visual motion"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 lg:py-14 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-amber-400/90 tracking-wide">
                <span>WebXR Spatial Experience</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400">{headsetStatusText}</span>
              </div>

              <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-white leading-[1.1] text-balance">
                NeuralPlan XR
              </h1>

              <p className="text-xl sm:text-2xl font-medium text-amber-200/90 leading-snug text-balance">
                Explore your attention. Understand your cognitive patterns.
              </p>

              <p className="text-base text-slate-300 max-w-2xl leading-relaxed">
                Experience the focus chamber directly in your connected VR headset (Quest, Apple Vision Pro, or Pico via WebXR) with voice-guided stages, or preview it right now on your screen.
              </p>
            </div>

            {/* Dynamic Headset Connection Prompt */}
            <div data-tour="xr-headset-status">
              {hasDetectedHeadset ? (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-emerald-200">
                        Headset Detected · {xrCapabilities.headsetPlatformHint || 'WebXR Ready'}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Put on your headset, choose your room style below, and click Launch VR Experience.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRecheckHeadset}
                    disabled={isCheckingXR}
                    className="px-3 py-1.5 rounded-lg border border-emerald-500/30 text-xs font-medium text-emerald-200 hover:bg-emerald-500/10 transition-colors flex items-center gap-1.5 self-start sm:self-center shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isCheckingXR ? 'animate-spin' : ''}`} />
                    <span>Re-check</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-500/30 bg-[#101420] p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                        <Glasses className="w-4 h-4" />
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs font-semibold text-white">
                          Connect Your VR Headset
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Plug in your headset via USB-C / Quest Link (with OpenXR or SteamVR active) and click Re-check—or open NeuralPlan inside your Quest, Vision Pro, or Pico browser. You can also preview in 3D/2D on screen right away.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRecheckHeadset}
                      disabled={isCheckingXR}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 transition-colors flex items-center gap-1.5 self-start sm:self-center shrink-0 whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isCheckingXR ? 'animate-spin' : ''}`} />
                      <span>{isCheckingXR ? 'Checking...' : 'Check Headset'}</span>
                    </button>
                  </div>
                  {manualCheckHint && (
                    <p className="text-[11px] text-amber-200/90 border-t border-slate-800 pt-2.5">
                      {manualCheckHint}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Environment Selector */}
            <div data-tour="xr-env-selector" className="space-y-3">
              <div className="text-xs font-medium text-slate-400">
                Select Visual Environment
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => onSelectEnv('vr_chamber')}
                  className={`text-left p-3.5 rounded-xl border transition-all space-y-1 ${
                    selectedEnv === 'vr_chamber'
                      ? 'bg-[#131824] border-amber-500/70 text-white'
                      : 'bg-[#0B0E16] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>3D Obsidian Chamber</span>
                    <Glasses className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Controlled 360° dark calibration sanctuary for all headsets.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectEnv('vr_passthrough')}
                  className={`text-left p-3.5 rounded-xl border transition-all space-y-1 ${
                    selectedEnv === 'vr_passthrough'
                      ? 'bg-[#101A26] border-cyan-500/70 text-white'
                      : 'bg-[#0B0E16] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Mixed Reality Room</span>
                    <Eye className="w-3.5 h-3.5 text-cyan-400" />
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Passthrough overlay in your real room (Quest 3/Pro, Vision Pro).
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectEnv('2d_simulation')}
                  className={`text-left p-3.5 rounded-xl border transition-all space-y-1 ${
                    selectedEnv === '2d_simulation'
                      ? 'bg-[#131824] border-slate-500 text-white'
                      : 'bg-[#0B0E16] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>2D Desktop Canvas</span>
                    <Monitor className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Flat viewport cursor calibration and synthetic profiles.
                  </p>
                </button>
              </div>
            </div>

            {/* Guest / Tester Identity + Primary CTAs */}
            <div className="space-y-4">
              <div data-tour="xr-tester-tag" className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-300 shrink-0">
                  <UserCheck className="w-4 h-4 text-amber-400" />
                  <span>
                    {isSignedIn
                      ? `Signed in (${userDisplayName || 'Member'})`
                      : 'Instant Guest VR Run (No login required)'}
                  </span>
                </div>
                <input
                  type="text"
                  value={testerLabel}
                  onChange={(e) => onChangeTesterLabel(e.target.value)}
                  maxLength={48}
                  placeholder="Optional tester tag (e.g. Sam · Quest 3)"
                  className="flex-1 bg-[#0B0E16] border border-slate-800 focus:border-amber-500/60 focus:outline-none rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div data-tour="xr-launch-actions" className="flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={handlePrimaryLaunch}
                  className="px-7 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-all flex items-center gap-2.5 shadow-lg shadow-amber-500/15 whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {selectedEnv === '2d_simulation'
                      ? 'Start 2D Simulation'
                      : hasDetectedHeadset
                      ? 'Launch VR Experience'
                      : 'Preview 3D Experience on Screen'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDemoPicker((prev) => !prev)}
                  className="px-6 py-3.5 rounded-xl bg-[#131824] hover:bg-[#1B2233] text-slate-100 border border-slate-700 hover:border-cyan-500/50 font-semibold text-sm transition-all flex items-center gap-2.5 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-4 h-4 text-cyan-400" />
                  <span>Explore Demonstration</span>
                </button>
              </div>
            </div>

            {/* Mandatory Scientific & Ethical Disclaimer */}
            <div className="border border-slate-800 bg-[#0D111A] rounded-xl p-4 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-300 leading-relaxed">
                NeuralPlan XR is an experimental cognitive simulation designed to explore attention-related behaviours. This experience is not a medical device and does not diagnose ADHD or any other neurodevelopmental condition.
              </p>
            </div>
          </div>

          {/* Spatial Environment Live Preview Card */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="flex-1 min-h-[340px] rounded-2xl border border-slate-800 bg-[#04060A] relative overflow-hidden flex flex-col items-center justify-center p-8">
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-72 h-72 rounded-full border border-slate-800/70" />
                <div className="absolute w-48 h-48 rounded-full border border-slate-800/60 border-dashed" />
                <div className="absolute w-24 h-24 rounded-full border border-amber-500/20" />
              </div>

              <div className="relative flex items-center justify-center">
                <div
                  className={`w-36 h-36 rounded-full bg-amber-500/20 blur-2xl ${
                    reducedMotion ? '' : 'animate-pulse'
                  }`}
                />
                <div
                  className="absolute w-16 h-16 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle at 38% 35%, #FDE68A 0%, #F59E0B 48%, #B45309 100%)',
                    boxShadow: '0 0 42px rgba(245, 158, 11, 0.55)',
                  }}
                />
                <div
                  className={`absolute w-52 h-52 ${
                    reducedMotion ? '' : 'animate-[spin_14s_linear_infinite]'
                  }`}
                >
                  <div
                    className="w-3.5 h-3.5 rounded-full bg-cyan-400 absolute top-1 left-1/2 -translate-x-1/2"
                    style={{ boxShadow: '0 0 18px rgba(34, 211, 238, 0.85)' }}
                  />
                </div>
              </div>

              <div className="absolute bottom-5 inset-x-6 flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>
                  {selectedEnv === 'vr_passthrough'
                    ? 'Mode: Mixed-Reality Overlay'
                    : selectedEnv === 'vr_chamber'
                    ? 'Mode: 360° Obsidian Chamber'
                    : 'Mode: 2D Spatial Canvas'}
                </span>
                <span className="text-cyan-400">Trigger / Pinch CPT</span>
              </div>
            </div>
          </div>
        </div>

        {/* Investor Demonstration Profile Selector */}
        {showDemoPicker && (
          <section className="border border-cyan-500/30 bg-[#0D131F] rounded-2xl p-6 lg:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <div className="text-xs font-mono text-cyan-400 mb-1">
                  Investor Demo Mode · Synthetic Behavioural Scenarios
                </div>
                <h2 className="text-xl font-semibold text-white">
                  Select an Illustrative Attention Scenario to Walk Through
                </h2>
                <p className="text-xs text-slate-400 mt-1 max-w-2xl">
                  Automated walkthrough drives a synthetic gaze across all stages in your selected 3D or 2D environment and compiles a sample report.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onStartDemo(selectedDemoProfile)}
                className="px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Launch Automated Demo</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(Object.keys(INVESTOR_DEMO_PROFILES) as DemoProfileId[]).map(
                (pid) => {
                  const profile = INVESTOR_DEMO_PROFILES[pid];
                  const isSelected = selectedDemoProfile === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setSelectedDemoProfile(pid)}
                      className={`text-left p-5 rounded-xl border transition-all flex flex-col justify-between space-y-3 ${
                        isSelected
                          ? 'bg-[#141D2E] border-cyan-400 text-white'
                          : 'bg-[#090D15] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-2">
                        <span className="text-sm font-semibold text-white block">
                          {profile.name}
                        </span>
                        <p className="text-xs font-mono text-cyan-300/90">
                          {profile.tagline}
                        </p>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {profile.description}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-slate-800/80 text-[11px] font-mono text-slate-400 flex items-center justify-between">
                        <span>
                          Target Bias:{' '}
                          {Math.round(
                            profile.behaviorParams.targetFixationBias * 100
                          )}
                          %
                        </span>
                        <span>{isSelected ? 'Selected' : 'Select'}</span>
                      </div>
                    </button>
                  );
                }
              )}
            </div>
          </section>
        )}

        {/* Three Core Feature Highlights */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
          <div className="border border-slate-800 bg-[#0C1018] rounded-2xl p-6 space-y-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Layers className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-white">
              1. 3D Chamber &amp; Passthrough
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Run inside a controlled 360° Obsidian Calibration Chamber or toggle Mixed-Reality Passthrough so distractors orbit across true peripheral depth in your physical space.
            </p>
          </div>

          <div className="border border-slate-800 bg-[#0C1018] rounded-2xl p-6 space-y-3">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <Eye className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-white">
              2. Universal Headset Tracking
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Compatible with Meta Quest, Apple Vision Pro, and Pico browsers using spatial head-gaze tracking plus controller trigger or hand-pinch responses—or instant 3D browser preview.
            </p>
          </div>

          <div className="border border-slate-800 bg-[#0C1018] rounded-2xl p-6 space-y-3">
            <div className="w-9 h-9 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400">
              <Activity className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-white">
              3. Zero-Friction Guest Sharing
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Share a direct VR test link with friends for 10-second guest runs without signing in, complete with optional tester tags, JSON/PDF export, and optional NeuralPlan sync.
            </p>
          </div>
        </section>
        {/* Compatible Headsets, Browsers & Setup Specifications */}
        <section
          data-tour="xr-compatibility"
          className="border border-slate-800 bg-[#0B0F18] rounded-2xl p-6 lg:p-8 space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
            <div className="space-y-1.5">
              <div className="text-xs font-mono text-amber-400 tracking-wide">
                Device &amp; Browser Matrix · WebXR 1.0 + Three.js
              </div>
              <h2 className="text-xl font-semibold text-white">
                Compatible Headsets, Browsers &amp; Modes
              </h2>
              <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
                NeuralPlan XR runs directly over encrypted HTTPS WebXR—no app store download required. Headsets enter immersive stereo VR/AR inside their native browser or via a Windows OpenXR desktop link.
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400 shrink-0">
              Tracking: WebXR Eye-Gaze (where supported) · 6DoF Head-Pose · Trigger / Pinch
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Column 1: Standalone XR Headsets */}
            <div className="border border-slate-800 bg-[#070A11] rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <Glasses className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 className="text-sm font-semibold text-white">
                  Standalone Headsets
                </h3>
              </div>

              <ul className="space-y-3 text-xs text-slate-300">
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    Meta Quest Pro
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Hardware ocular <code className="text-cyan-300">eye-tracking</code> (when granted in Quest Browser) + Color Passthrough (<code className="text-cyan-300">immersive-ar</code>).
                  </p>
                </li>
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    Meta Quest 3 / 3S &amp; Quest 2
                  </div>
                  <p className="text-[11px] text-slate-400">
                    6DoF Head-Pose gaze + Touch controller trigger / hand pinch (Quest 3/3S include <code className="text-cyan-300">immersive-ar</code> Passthrough; no internal eye cameras).
                  </p>
                </li>
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">Apple Vision Pro</div>
                  <p className="text-[11px] text-slate-400">
                    Obsidian VR Chamber in visionOS Safari with head-pose + <code className="text-cyan-300">transient-pointer</code> eye gaze at pinch (visionOS Safari restricts continuous web eye-pupil streaming for privacy).
                  </p>
                </li>
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">Pico 4 / Pico 4 Pro / Ultra</div>
                  <p className="text-[11px] text-slate-400">
                    WebXR <code className="text-amber-300">immersive-vr</code> Obsidian Chamber, 6DoF head-gaze, and continuous <code className="text-cyan-300">gaze</code> eye tracking on Pro/Enterprise models where enabled.
                  </p>
                </li>
              </ul>
            </div>

            {/* Column 2: Supported Browsers */}
            <div className="border border-slate-800 bg-[#070A11] rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
                <h3 className="text-sm font-semibold text-white">
                  Supported XR Browsers
                </h3>
              </div>

              <ul className="space-y-3 text-xs text-slate-300">
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    Meta Quest Browser (Chromium)
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Recommended on Quest 2, 3, 3S, and Pro for full 90Hz stereo VR, Passthrough, and haptic trigger feedback.
                  </p>
                </li>
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    Safari on visionOS
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Ensure WebXR Device API is enabled in Safari Feature Flags on Apple Vision Pro.
                  </p>
                </li>
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    Pico Browser
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Built-in WebXR runtime on Pico OS headsets.
                  </p>
                </li>
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    Google Chrome &amp; Microsoft Edge (Windows PC)
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Launches directly into PC-tethered headsets via Quest Link (USB-C), Air Link, or SteamVR OpenXR runtime.
                  </p>
                </li>
              </ul>
            </div>

            {/* Column 3: Laptop, Phone & Accessibility Fallbacks */}
            <div className="border border-slate-800 bg-[#070A11] rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-violet-400 shrink-0" />
                <h3 className="text-sm font-semibold text-white">
                  Screen Preview &amp; Controls
                </h3>
              </div>

              <ul className="space-y-3 text-xs text-slate-300">
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    macOS, Windows &amp; Chromebook Screens
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Chrome, Safari, Firefox, and Edge run the interactive 3D Obsidian Chamber preview and 2D Canvas with mouse/trackpad + Spacebar.
                  </p>
                </li>
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    iPhone, iPad &amp; Android Phones
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Use the 3D/2D spatial preview on touchscreens, or copy the XR test link to open inside a headset. (Mobile Safari/Chrome cannot push USB-C WebXR into external headsets.)
                  </p>
                </li>
                <li className="space-y-0.5">
                  <div className="font-semibold text-white">
                    Voice Prompts &amp; Spatial Audio
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Built-in Web Speech voice guidance across every stage plus optional Web Audio stereo peripheral cues and controller haptics.
                  </p>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
