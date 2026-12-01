import { AnalysisResult, BurnoutAlert, NeuralProfile } from '../types';

interface ParsedTask {
  title: string;
  category: 'quick' | 'light' | 'deep';
  minutes: number;
}

const QUICK_PATTERNS =
  /\b(water|hydrate|drink|stretch|breathe|walk|snack|pill|meds|stand|stretch|tea|coffee|ice)\b/i;
const DEEP_PATTERNS =
  /\b(recalibrat|engine|code|build|develop|architect|design|write|essay|thesis|study|analyz|debug|research|report|audit|model|refactor|system|prototype|plan)\b/i;

function normalizeTaskTitle(raw: string): string {
  const cleaned = raw
    .replace(/^[-*•\d.)\s]+/, '')
    .replace(/^(i need to|need to|want to|have to|gotta|also|then)\s+/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function extractUserTasks(goalsText: string): ParsedTask[] {
  const raw = (goalsText || '').trim();
  if (!raw) {
    return [{ title: 'Core Focus Objective', category: 'deep', minutes: 40 }];
  }

  // Split cleanly on newlines, commas, semicolons, and " and " / " then "
  const segments = raw
    .split(/[\n,;]+|\s+\band\b\s+|\s+\bthen\b\s+/i)
    .map(normalizeTaskTitle)
    .filter((s) => s.length >= 2);

  const unique: string[] = [];
  for (const seg of segments) {
    const lower = seg.toLowerCase();
    if (!unique.some((u) => u.toLowerCase() === lower)) {
      unique.push(seg);
    }
  }

  const finalList = unique.length > 0 ? unique.slice(0, 6) : [normalizeTaskTitle(raw)];

  return finalList.map((title) => {
    if (QUICK_PATTERNS.test(title) && title.length <= 45) {
      return { title, category: 'quick', minutes: 5 };
    }
    if (DEEP_PATTERNS.test(title)) {
      return { title, category: 'deep', minutes: 40 };
    }
    return { title, category: 'light', minutes: 25 };
  });
}

function formatTime(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildCalibratedAnalysis(
  history: string,
  goals: string,
  profile: NeuralProfile | null = null
): AnalysisResult {
  const historyLower = (history || '').toLowerCase();
  const tasks = extractUserTasks(goals);

  // Detect actual user struggles from behavioral history
  const hasInitiationStruggle =
    /(hard to start|struggle to start|can'?t start|procrastinat|initiat|stuck|freeze|paraly|overwhelm|avoid|getting started|start tasks)/.test(
      historyLower
    );
  const hasPostBreakStruggle =
    /(after a break|after break|continue|resume|restart|momentum|after pausing|back to work|context switch|interrupt)/.test(
      historyLower
    );
  const hasDistractionStruggle =
    /(distract|phone|scroll|tangent|rabbit hole|wander|drift|tabs|focus|attention)/.test(
      historyLower
    );
  const hasOverloadSignals =
    /(burnout|redlin|crash|exhaust|drained|fatigue|tired|4\+|5\+|6\+|hours straight|no break|waiting mode|anxious|anxiety|late night)/.test(
      historyLower
    );

  const quickTasks = tasks.filter((t) => t.category === 'quick');
  const lightTasks = tasks.filter((t) => t.category === 'light');
  const deepTasks = tasks.filter((t) => t.category === 'deep');
  const primaryWorkTasks = [...lightTasks, ...deepTasks];
  const firstActionable = primaryWorkTasks[0] || tasks[0];
  const deepPrimary = deepTasks[0] || primaryWorkTasks[0] || tasks[0];

  // 1. Insights tailored directly to user struggles + archetype
  const insightParts: string[] = [];
  const archetypeName = profile?.primaryType || 'Executive Regulation';

  if (hasInitiationStruggle) {
    insightParts.push(
      `Task-Initiation Friction detected (${archetypeName} profile): starting feels heavy when your brain evaluates the entire task at once. Overcoming Method — use the 2-Minute Micro-Ignition Rule: lower the entry bar to opening "${firstActionable.title}" and touching just one tiny concrete sub-step with zero commitment to finish.`
    );
  }

  if (hasPostBreakStruggle) {
    insightParts.push(
      `Post-Break Re-Entry Friction detected: stepping away clears your active working memory, making resumption feel like starting from cold zero. Overcoming Method — enforce Pre-Break Context Breadcrumbing: before any break, write a 1-line "Exact Next Action" note on screen, then return via a 5-minute Low-Load Warm-Up Ramp instead of jumping straight back into heavy work.`
    );
  }

  if (hasDistractionStruggle) {
    insightParts.push(
      `Attentional Drift risk noted: pair Focus Lock containment with a single visible objective and park stray ideas in a scratchpad rather than opening new tabs.`
    );
  }

  if (hasOverloadSignals) {
    insightParts.push(
      `Cognitive strain / crash signals found in your history: capping deep blocks at 35–40 minutes prevents post-sprint dopamine depletion.`
    );
  }

  if (insightParts.length === 0) {
    insightParts.push(
      `Calibrated for your ${archetypeName} pattern across ${tasks.length} stated objective${
        tasks.length === 1 ? '' : 's'
      }: sequencing light momentum builders ahead of deep focus protects working memory and prevents mid-session friction.`
    );
  }

  // 2. Quick Wins (<5m) derived from real user goals & behavioral fixes
  const quickWins: string[] = [];
  if (quickTasks.length > 0) {
    quickWins.push(
      `Complete "${quickTasks[0].title}" right now (<2m) to trigger immediate somatic momentum.`
    );
  } else {
    quickWins.push(
      `Clear one visible workspace distraction and keep only "${firstActionable.title}" on screen.`
    );
  }

  if (hasInitiationStruggle) {
    quickWins.push(
      `2-Minute Micro-Ignition on "${firstActionable.title}": open the file or tab and complete only the very first 2-minute setup step.`
    );
  } else {
    quickWins.push(
      `Write the single concrete done-criteria for "${firstActionable.title}" in 1 short sentence.`
    );
  }

  if (hasPostBreakStruggle) {
    quickWins.push(
      `Pre-Break Breadcrumb Setup: keep a sticky note or top line ready to jot down "Next tiny step" right before you pause so restarting takes zero effort.`
    );
  } else {
    quickWins.push(
      `Hydrate and cue a steady Focus Soundscape before starting your first timed block.`
    );
  }

  // 3. Schedule using ONLY user's real goals + initiation/re-entry buffers
  const planLines: string[] = [];
  let cursor = 9 * 60; // 09:00

  // Step 1: Grounding / Quick Win Opener
  if (quickTasks.length > 0) {
    quickTasks.forEach((qt) => {
      const end = cursor + qt.minutes;
      planLines.push(
        `${formatTime(cursor)} - ${formatTime(end)}: [Low Load] ${qt.title} (Immediate Dopamine Starter)`
      );
      cursor = end;
    });
  } else if (hasInitiationStruggle) {
    const end = cursor + 5;
    planLines.push(
      `${formatTime(cursor)} - ${formatTime(end)}: [Low Load] 2-Minute Micro-Ignition Setup for ${firstActionable.title}`
    );
    cursor = end;
  }

  // Step 2: Light / Setup tasks first (builds runway if initiation is hard)
  lightTasks.forEach((lt, idx) => {
    const blockMins = hasInitiationStruggle ? Math.min(lt.minutes, 25) : lt.minutes;
    const end = cursor + blockMins;
    const tag =
      idx === 0 && hasInitiationStruggle
        ? 'Low-Friction Momentum Runway'
        : 'Focused Completion';
    planLines.push(`${formatTime(cursor)} - ${formatTime(end)}: [Med Load] ${lt.title} (${tag})`);
    cursor = end;

    if (hasPostBreakStruggle || deepTasks.length > 0 || idx < lightTasks.length - 1) {
      const breakEnd = cursor + 10;
      const breakNote = hasPostBreakStruggle
        ? 'Transition Break — Write 1-line "Exact Next Action" Breadcrumb before stepping away'
        : 'Transition Buffer (Sensory Reset & Hydrate)';
      planLines.push(`${formatTime(cursor)} - ${formatTime(breakEnd)}: [Low Load] ${breakNote}`);
      cursor = breakEnd;
    }
  });

  // Step 3: Deep tasks interleaved with Post-Break Re-Entry Ramps
  deepTasks.forEach((dt, idx) => {
    if (hasPostBreakStruggle && (lightTasks.length > 0 || idx > 0)) {
      const rampEnd = cursor + 5;
      planLines.push(
        `${formatTime(cursor)} - ${formatTime(rampEnd)}: [Low Load] 5m Re-Entry Ramp: Read your Breadcrumb & touch 1 easy line of ${dt.title}`
      );
      cursor = rampEnd;
    }

    const capMins = hasOverloadSignals ? 35 : hasInitiationStruggle ? 35 : dt.minutes;
    const end = cursor + capMins;
    const suffix = hasPostBreakStruggle
      ? 'Timed Sprint — End by writing Next Micro-Step'
      : 'Single-Task Containment';
    planLines.push(`${formatTime(cursor)} - ${formatTime(end)}: [High Load] ${dt.title} (${suffix})`);
    cursor = end;

    if (idx < deepTasks.length - 1) {
      const breakEnd = cursor + 10;
      planLines.push(
        `${formatTime(cursor)} - ${formatTime(breakEnd)}: [Low Load] ${
          hasPostBreakStruggle
            ? 'Transition Break — Leave Breadcrumb Note before pausing'
            : '10m Sensory Decompression Buffer'
        }`
      );
      cursor = breakEnd;
    }
  });

  // 4. Cognitive Logic explanation addressing their stated struggles
  const logicParts: string[] = [];
  if (hasInitiationStruggle) {
    logicParts.push(
      `To overcome difficulty starting tasks, this sequence avoids throwing you cold into "${deepPrimary.title}". Instead, it opens with micro-wins and a low-friction runway so dopamine rises before demanding cognitive work begins.`
    );
  }
  if (hasPostBreakStruggle) {
    logicParts.push(
      `To overcome losing momentum after a break, every transition pairs a 1-line "Pre-Break Breadcrumb" (recording the exact next micro-step before you pause) with a 5-minute Low-Load Re-Entry Ramp so resuming requires zero willpower.`
    );
  }
  if (logicParts.length === 0) {
    logicParts.push(
      `Tasks are ordered by ascending cognitive friction—quick wins first, structured execution next, and protected recovery buffers between sprints—so you complete your exact objectives without hitting executive fatigue.`
    );
  }

  let burnoutAlert: BurnoutAlert | undefined;
  if (hasOverloadSignals) {
    burnoutAlert = {
      level: 'moderate',
      message:
        'Behavioral history shows strain or crash vulnerability; focus blocks have been capped to protect dopamine recovery.',
      recoveryAction:
        'Take a strict 10-minute eyes-off-screen reset after your high-load sprint and trigger Focus Pulse 4·4·8 Reset if tension builds.',
    };
  }

  return {
    insights: insightParts.join(' '),
    quickWins: quickWins.slice(0, 3),
    adaptedPlan: planLines.join('\n'),
    explanation: logicParts.join(' '),
    ...(burnoutAlert ? { burnoutAlert } : {}),
  };
}
