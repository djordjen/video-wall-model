import { state } from './state.js';
import { EYE_Y } from './constants.js';

export function analyzeLayout() {
  const N = state.get('monitorCount');
  const R_front = state.radiusM;
  const R_front_cm = R_front * 100;
  const elev = state.elevationM;
  const elev_cm = elev * 100;
  const consoleDist = state.consoleDistM;
  const consoleDist_cm = consoleDist * 100;
  const mW = state.mW, mH = state.mH, BZ = state.BZ;
  const landscape = state.get('orientation') === 'landscape';
  const orient = landscape ? 'Landscape' : 'Portrait';

  const thetaStep = 2 * Math.atan(mW / (2 * R_front));
  const totalArc = N * thetaStep;
  const totalArcDeg = totalArc * 180 / Math.PI;
  const thetaStepDeg = thetaStep * 180 / Math.PI;
  const R_front_min = mW / (2 * Math.tan(Math.PI / (2 * N)));

  const centralW = 0.80, sideW = 0.60;
  const cx = centralW / 2 + sideW / 2;
  const consolePositions = [
    { name: 'ECDIS (port)',      x: -(cx + sideW), role: 'ecdis' },
    { name: 'RADAR (port)',      x: -cx,           role: 'radar' },
    { name: 'Conning (central)', x: 0,             role: 'conning' },
    { name: 'RADAR (stbd)',      x: +cx,           role: 'radar' },
    { name: 'ECDIS (stbd)',      x: +(cx + sideW), role: 'ecdis' },
  ];

  const monSel = document.getElementById('monitor-model-select');
  const monName = monSel.options[monSel.selectedIndex]?.text || 'Unknown';

  const checks = [];
  const suggestions = [];

  // 1. ARC SPAN
  const arcStatus = totalArcDeg >= 175 ? 'pass' : totalArcDeg >= 140 ? 'warn' : 'fail';
  checks.push({
    section: 'Window View Coverage', badge: arcStatus,
    label: `Total arc span: ${totalArcDeg.toFixed(1)}°`,
    detail: totalArcDeg >= 180
      ? 'Full 180° panoramic sea view achieved — matches a real bridge window layout for complete situational awareness.'
      : totalArcDeg >= 175
        ? 'Near-complete panoramic view. Minimal peripheral blind spots in the simulated window view.'
        : totalArcDeg >= 140
          ? 'Moderate view coverage. Peripheral sea areas not visible — trainees may miss approaching vessels or hazards from the sides.'
          : 'Limited view coverage. Significant blind spots — does not realistically simulate a full bridge window layout.',
  });
  if (totalArcDeg < 175) {
    const neededR = R_front_min * 100;
    suggestions.push(`To achieve a full 180° panoramic sea view with ${N} monitors, reduce the radius to ≤ ${neededR.toFixed(0)} cm (currently ${R_front_cm.toFixed(0)} cm). Alternatively, add more monitors.`);
  }
  if (totalArcDeg > 180) {
    checks.push({
      section: 'Window View Coverage', badge: 'warn',
      label: `Arc exceeds 180° (${totalArcDeg.toFixed(1)}°)`,
      detail: 'Monitors wrap past 180° — outermost screens are behind the operator and no longer simulate a natural forward-facing window view. Consider increasing radius or reducing monitor count.',
    });
  }

  // 2. VIEWING DISTANCE
  const diagM = Math.sqrt(mW * mW + mH * mH);
  const diagCm = diagM * 100;
  const minImmersive = 100, maxImmersive = 300;
  let vdStatus, vdDetail;
  if (R_front_cm >= minImmersive && R_front_cm <= maxImmersive) {
    vdStatus = 'pass';
    vdDetail = `Viewing distance (${R_front_cm.toFixed(0)} cm) is within the realistic range for simulating bridge windows (${minImmersive}–${maxImmersive} cm). The sea view should feel natural and immersive from the operator positions.`;
  } else if (R_front_cm < minImmersive) {
    vdStatus = 'warn';
    vdDetail = `Viewing distance (${R_front_cm.toFixed(0)} cm) is very close. Monitors may feel like screens rather than windows. Pixel structure may be visible, breaking immersion.`;
    suggestions.push(`Consider increasing the radius to at least ${minImmersive} cm so the monitors feel more like bridge windows than close-up displays.`);
  } else {
    vdStatus = 'warn';
    vdDetail = `Viewing distance (${R_front_cm.toFixed(0)} cm) is far. The sea view may appear small and distant, reducing the immersive window effect.`;
    suggestions.push(`For a realistic bridge window feel, consider reducing the radius to ≤ ${maxImmersive} cm.`);
  }
  checks.push({
    section: 'Viewing Distance & Immersion', badge: vdStatus,
    label: `Radius to monitor front: ${R_front_cm.toFixed(0)} cm`,
    detail: vdDetail,
  });

  const diagRatio = R_front_cm / diagCm;
  checks.push({
    section: 'Viewing Distance & Immersion',
    badge: diagRatio >= 0.8 && diagRatio <= 3.0 ? 'pass' : 'warn',
    label: `Viewing distance / diagonal ratio: ${diagRatio.toFixed(1)}× (screen diagonal: ${diagCm.toFixed(0)} cm)`,
    detail: diagRatio >= 0.8 && diagRatio <= 3.0
      ? 'Good ratio — monitors fill enough of the visual field to simulate realistic bridge windows.'
      : diagRatio < 0.8
        ? 'Operator is very close relative to screen size — pixel structure and bezels will be prominent, breaking the window illusion.'
        : 'Monitors subtend a small visual angle at this distance — the sea view may not feel immersive enough for effective training.',
  });

  // 3. PER-CONSOLE VIEWING ANALYSIS
  const consoleDepth = state.get('consoleFrontZLocal') - state.get('consoleBackZLocal');
  const operatorWorldZ = -R_front + consoleDist + consoleDepth;
  consolePositions.forEach(cp => {
    const opZ = -operatorWorldZ;
    let monsComfort = 0, monsVisible = 0, monsBehind = 0;
    for (let i = 0; i < N; i++) {
      const mAngle = (i - (N - 1) / 2) * thetaStep;
      const mx = R_front * Math.sin(mAngle);
      const mz = -R_front * Math.cos(mAngle);
      const viewAngle = Math.atan2(mx - cp.x, -(mz + opZ)) * 180 / Math.PI;
      const absAngle = Math.abs(viewAngle);
      if (absAngle <= 60) monsComfort++;
      if (absAngle <= 90) monsVisible++;
      if (absAngle > 90) monsBehind++;
    }

    let roleAdvice = '';
    let behindNote = '';
    if (monsBehind > 0) {
      behindNote = ` Note: ${monsBehind} monitor${monsBehind !== 1 ? 's are' : ' is'} behind this operator (>90° off-axis) and not practically visible without turning around.`;
    }
    if (cp.role === 'conning') {
      roleAdvice = 'Primary lookout and command position. ';
      if (monsComfort >= 3 && monsVisible >= N - 1) roleAdvice += `${monsComfort} monitors comfortably in front, all ${monsVisible} visible — excellent panoramic sea view for the OOW.`;
      else if (monsVisible >= N * 0.7) roleAdvice += `${monsVisible} of ${N} monitors visible. Adequate sea view, though peripheral screens require head turning.`;
      else roleAdvice += `Only ${monsVisible} of ${N} monitors visible from this position — limited situational awareness for the conning officer.`;
    } else if (cp.role === 'radar') {
      roleAdvice = `RADAR operator position (instruments on console). `;
      if (monsVisible >= N * 0.6) roleAdvice += `${monsVisible} of ${N} monitors visible — good for visually correlating RADAR targets with the simulated sea view.`;
      else roleAdvice += `Only ${monsVisible} of ${N} monitors visible — limited ability to correlate RADAR targets with the outside view.`;
    } else {
      roleAdvice = `ECDIS operator position (chart display on console). `;
      if (monsVisible >= N * 0.4) roleAdvice += `${monsVisible} of ${N} monitors visible. ECDIS operators primarily use their console chart display but can glance up for situational awareness.`;
      else roleAdvice += `Only ${monsVisible} of ${N} monitors visible. While ECDIS work is console-focused, having almost no window view reduces the operator's situational awareness during training.`;
    }
    if (behindNote) roleAdvice += behindNote;

    const stationStatus =
      monsBehind > 0 ||
      (cp.role === 'conning' && (monsComfort < Math.ceil(N * 0.4) || monsVisible < Math.ceil(N * 0.7))) ||
      (cp.role === 'radar'   && (monsComfort < Math.ceil(N * 0.3) || monsVisible < Math.ceil(N * 0.6))) ||
      (cp.role === 'ecdis'   && monsVisible < Math.ceil(N * 0.5))
        ? (monsBehind >= 3 || monsVisible < Math.ceil(N * 0.4) ? 'fail' : 'warn')
        : 'pass';

    checks.push({
      section: 'Per-Console Sea View', badge: stationStatus,
      label: `${cp.name}: ${monsComfort} comfortable + ${monsVisible - monsComfort} peripheral = ${monsVisible} of ${N} monitors visible`,
      detail: roleAdvice,
    });
  });

  // 4. MONITOR HEIGHT / ELEVATION
  const monitorCenterY = elev + mH / 2;
  const monitorTopY = elev + mH;
  const monitorBottomY = elev;
  const eyeLevel = EYE_Y;
  let elevStatus, elevDetail;
  if (monitorBottomY >= 0.80 && monitorBottomY <= 1.30 && monitorTopY >= eyeLevel) {
    elevStatus = 'pass';
    elevDetail = `Monitors span ${elev_cm.toFixed(0)}–${(monitorTopY * 100).toFixed(0)} cm. Bottom edge simulates a realistic window sill height, and monitors extend above eye level — closely matching real bridge window placement.`;
  } else if (monitorBottomY < 0.80) {
    elevStatus = 'warn';
    elevDetail = `Monitor bottom at ${elev_cm.toFixed(0)} cm is below typical window sill height (~80–120 cm). Real bridge windows do not extend this low. Consider raising elevation for realism.`;
    suggestions.push(`Raise elevation to at least 80 cm to simulate a realistic bridge window sill height.`);
  } else if (monitorTopY < eyeLevel) {
    elevStatus = 'warn';
    elevDetail = `Monitors top out at ${(monitorTopY * 100).toFixed(0)} cm, below eye level (${(eyeLevel * 100).toFixed(0)} cm). Real bridge windows extend above eye level. The sea view will appear unnaturally low.`;
    suggestions.push(`Lower the elevation or use taller (portrait) monitors so the top edge extends above eye level (${(eyeLevel * 100).toFixed(0)} cm).`);
  } else if (monitorBottomY > 1.30) {
    elevStatus = 'warn';
    elevDetail = `Monitor bottom at ${elev_cm.toFixed(0)} cm is quite high — the operator must look up. Real bridge windows start around chest height (~90–120 cm).`;
    suggestions.push(`Lower elevation to ~90–120 cm for a natural window sill position.`);
  } else {
    elevStatus = 'pass';
    elevDetail = `Monitor placement (${elev_cm.toFixed(0)}–${(monitorTopY * 100).toFixed(0)} cm) is reasonable for bridge window simulation.`;
  }
  checks.push({
    section: 'Window Height & Placement', badge: elevStatus,
    label: `Monitors at ${elev_cm.toFixed(0)}–${(monitorTopY * 100).toFixed(0)} cm (eye level: ${(eyeLevel * 100).toFixed(0)} cm)`,
    detail: elevDetail,
  });

  const vertAngleTop = Math.atan2(monitorTopY - eyeLevel, R_front) * 180 / Math.PI;
  const vertAngleBottom = Math.atan2(eyeLevel - monitorBottomY, R_front) * 180 / Math.PI;
  const vertAngleTotal = vertAngleTop + vertAngleBottom;
  checks.push({
    section: 'Window Height & Placement', badge: 'info',
    label: `Vertical viewing angle: ${vertAngleTotal.toFixed(1)}° (${vertAngleTop.toFixed(1)}° above, ${vertAngleBottom.toFixed(1)}° below eye line)`,
    detail: `${orient} orientation: ` +
      (orient === 'Portrait'
        ? 'Tall monitors maximize vertical coverage — good for simulating full-height bridge windows that show both sea and sky.'
        : 'Wide monitors cover more horizontal arc per unit but are shorter vertically — may need more monitors for the same arc span.'),
  });

  // 5. CONSOLE-TO-MONITOR DISTANCE
  let cdistStatus, cdistDetail;
  if (consoleDist_cm >= 60 && consoleDist_cm <= 120) {
    cdistStatus = 'pass';
    cdistDetail = `Standing space (${consoleDist_cm.toFixed(0)} cm) allows comfortable movement between consoles and sufficient room for operators to work at each station.`;
  } else if (consoleDist_cm < 60) {
    cdistStatus = 'warn';
    cdistDetail = `Standing space (${consoleDist_cm.toFixed(0)} cm) is tight. Operators may not have enough room to move between consoles or pass behind each other. Also limits emergency egress paths (SOLAS consideration).`;
    suggestions.push('Increase console-to-monitor distance to at least 60 cm to allow operators to stand, move between consoles, and maintain clear egress paths.');
  } else {
    cdistStatus = consoleDist_cm <= 150 ? 'pass' : 'warn';
    cdistDetail = consoleDist_cm <= 150
      ? `Standing space (${consoleDist_cm.toFixed(0)} cm) is generous — good for a training environment where instructors may also need to move around.`
      : `Standing space (${consoleDist_cm.toFixed(0)} cm) is very large. The video wall may feel detached from the consoles, reducing the sense of being on a real bridge.`;
  }
  checks.push({
    section: 'Operator Standing Space', badge: cdistStatus,
    label: `Console back to monitor front: ${consoleDist_cm.toFixed(0)} cm`,
    detail: cdistDetail,
  });

  // 6. MONITOR COUNT & ORIENTATION
  checks.push({
    section: 'Configuration Overview', badge: 'info',
    label: `${N} × ${monName} in ${orient} orientation`,
    detail: `Each monitor subtends ${thetaStepDeg.toFixed(1)}° of the arc. ` +
      (N >= 7 ? 'Good monitor count for a full panoramic bridge window simulation.' :
        N >= 5 ? 'Moderate count — provides a reasonable sea view but may lack peripheral coverage.' :
          'Low monitor count — the simulated window view will have limited coverage, reducing training realism.'),
  });

  const bezelMm = BZ * 1000;
  if (bezelMm > 3) {
    checks.push({
      section: 'Configuration Overview', badge: 'warn',
      label: `Bezel width: ${bezelMm.toFixed(1)} mm`,
      detail: 'Visible bezels between monitors break the illusion of a continuous window view. For bridge simulation, narrow-bezel or seamless monitors (< 3 mm) are preferred to create a convincing uninterrupted sea panorama.',
    });
    suggestions.push('Consider using narrow-bezel monitors (< 3 mm bezel-to-bezel) for a more seamless and realistic window simulation.');
  } else {
    checks.push({
      section: 'Configuration Overview', badge: 'pass',
      label: `Bezel width: ${bezelMm.toFixed(1)} mm`,
      detail: 'Narrow bezels help create a convincing continuous window view with minimal visual interruption between monitors.',
    });
  }

  // 7. MINIMUM RADIUS CHECK
  if (R_front_cm < R_front_min * 100) {
    checks.push({
      section: 'Configuration Overview', badge: 'fail',
      label: `Radius (${R_front_cm.toFixed(0)} cm) is below minimum for 180° (${(R_front_min * 100).toFixed(0)} cm)`,
      detail: 'Monitors wrap past 180° — outermost screens are behind the operator and no longer simulate forward-facing windows.',
    });
  }

  // 8. TRAINING REALISM NOTES
  checks.push({
    section: 'Training Realism', badge: 'info',
    label: 'Bridge window simulation principles',
    detail: 'The video wall replicates the view through bridge front windows (sea, sky, horizon, vessels, coastline). All navigation instruments (ECDIS, RADAR, conning controls, telegraph, steering) are located on the console surfaces below. For effective training, the sea view should be immersive enough that trainees develop proper lookout habits — scanning the horizon, identifying vessels, and correlating visual observations with their console instruments.',
  });
  checks.push({
    section: 'Training Realism', badge: 'info',
    label: 'IMO STCW / MSC.191(79) considerations',
    detail: 'Bridge simulators should provide a realistic field of vision to train proper lookout duties (COLREG Rule 5). The panoramic display should cover at least the forward arc visible from the bridge. Monitor placement should not obstruct line of sight between console operators, and the overall layout should replicate realistic bridge ergonomics for effective competency training.',
  });

  // SCORING
  const passCount = checks.filter(c => c.badge === 'pass').length;
  const warnCount = checks.filter(c => c.badge === 'warn').length;
  const failCount = checks.filter(c => c.badge === 'fail').length;
  const scoredCount = passCount + warnCount + failCount;
  const score = scoredCount > 0 ? Math.round((passCount / scoredCount) * 100) : 0;
  const scoreClass = score >= 75 ? 'good' : score >= 50 ? 'fair' : 'poor';
  const scoreLabel = score >= 75 ? 'Good' : score >= 50 ? 'Fair' : 'Needs Improvement';

  const summaryHTML = `
    <span class="score ${scoreClass}">${score}%</span>
    <strong>${scoreLabel}</strong> — ${passCount} passed, ${warnCount} warning${warnCount !== 1 ? 's' : ''}, ${failCount} issue${failCount !== 1 ? 's' : ''}
    <br><span style="color:#5a7a9a;font-size:11px">
      ${N} monitors · ${orient} · R = ${R_front_cm.toFixed(0)} cm · Arc = ${totalArcDeg.toFixed(1)}° · Elev = ${elev_cm.toFixed(0)} cm
    </span>`;

  const sections = [];
  const sectionOrder = [];
  checks.forEach(c => {
    if (!sections[c.section]) { sections[c.section] = []; sectionOrder.push(c.section); }
    sections[c.section].push(c);
  });

  let bodyHTML = '';
  sectionOrder.forEach(sec => {
    bodyHTML += `<div class="analysis-section">`;
    bodyHTML += `<div class="analysis-section-title">${sec}</div>`;
    sections[sec].forEach(c => {
      const badgeChar = c.badge === 'pass' ? '✓' : c.badge === 'warn' ? '!' : c.badge === 'fail' ? '✕' : 'i';
      bodyHTML += `<div class="analysis-item">
        <span class="analysis-badge ${c.badge}">${badgeChar}</span>
        <div class="analysis-item-text">
          <div class="label">${c.label}</div>
          <div class="detail">${c.detail}</div>
        </div>
      </div>`;
    });
    bodyHTML += `</div>`;
  });

  if (suggestions.length > 0) {
    bodyHTML += `<div class="analysis-section">`;
    bodyHTML += `<div class="analysis-section-title">Suggestions for Improvement</div>`;
    suggestions.forEach(s => {
      bodyHTML += `<div class="analysis-suggestion"><strong>→</strong> ${s}</div>`;
    });
    bodyHTML += `</div>`;
  }

  return { summary: summaryHTML, body: bodyHTML };
}
