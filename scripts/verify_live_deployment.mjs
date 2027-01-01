#!/usr/bin/env node
/**
 * Armonía OS: Automated 12-Point Competition Compliance & Live URL Verification Script
 * Usage:
 *   npm run verify:live -- https://your-deployed-url.run.app
 *   node scripts/verify_live_deployment.mjs https://your-deployed-url.run.app
 */

const rawUrl = process.argv[2] || process.env.LIVE_APP_URL;
if (!rawUrl) {
  console.error('Usage: node scripts/verify_live_deployment.mjs <https://your-live-app-url>');
  process.exit(1);
}

const baseUrl = rawUrl.replace(/\/+$/, '');

const sampleContext = {
  volume: 70,
  brightness: 95,
  backgroundColor: '#0b0e18',
  dnd: false,
  homeAddress: 'Av. Cevallos & Mera, Ambato, Ecuador',
  categories: [
    { id: 'move', verb: 'Move', samplePrompts: ['I want to go home'] },
    { id: 'connect', verb: 'Connect', samplePrompts: [] },
    { id: 'do', verb: 'Do', samplePrompts: ['Volume to 50%'] },
  ],
  connectors: [
    { id: 'google-maps', name: 'Google Maps', verbId: 'move', connected: true, isPreferred: true, description: 'Navigation' },
    { id: 'routeflow', name: 'RouteFlow Live', verbId: 'move', connected: true, description: 'Traffic routing' },
    { id: 'veloride', name: 'VeloRide', verbId: 'move', connected: true, description: 'Ride-hailing' },
    { id: 'pulsechat', name: 'PulseChat', verbId: 'connect', connected: true, isPreferred: true, description: 'Messaging' },
  ],
  contacts: [
    { id: 'c-sofia', name: 'Sofia', relation: 'girlfriend', preferredConnectorId: 'pulsechat', affinityScore: 0.94, handle: '@sofia.m' },
  ],
  activeTasks: [],
  mediaCatalog: [],
};

const sampleMemoryItems = [
  {
    id: 'mem-flight-la1482',
    title: 'Flight Boarding Pass',
    content: 'Flight LA-1482 to Quito, Gate B14, Boarding 18:40, Seat 07A',
    source: 'preset',
    createdAt: 1735689600000,
  },
  {
    id: 'mem-studio-wifi',
    title: 'Studio Wi-Fi & Door Code',
    content: 'Network: Armonia-Lab-5G, Wi-Fi code: Andes2027, Entry keypad: 4820',
    source: 'preset',
    createdAt: 1735689601000,
  },
];

const sampleWorkspaceSnapshot = {
  mode: 'twin',
  connectedEmail: 'judge.demo@armonia.os',
  events: [
    {
      id: 'ev-design-review',
      title: 'Armonía OS Design Review',
      startIso: '2027-01-05T15:00:00.000Z',
      endIso: '2027-01-05T15:45:00.000Z',
      location: 'Studio Meet',
      attendees: ['Sofia', 'Carlos'],
    },
  ],
  emails: [
    {
      id: 'em-sofia-1',
      from: 'Sofia',
      subject: 'Final demo checklist',
      snippet: 'Confirming our 3pm review slot and slide deck notes.',
      timestamp: 1735689600000,
    },
  ],
  tasks: [
    { id: 'tk-1', title: 'Review voice UX latency', dueLabel: 'Today', completed: false },
    { id: 'tk-2', title: 'Check Cloud Run deployment health', dueLabel: 'Tomorrow', completed: false },
  ],
  docs: [
    {
      id: 'doc-1',
      title: 'Armonía OS Architecture Brief',
      summary: '8-model Free-Tier Gemini stack with zero-border UI and server-side key isolation.',
      updatedLabel: 'Updated today',
    },
  ],
};

const AIZA_KEY_RE = /AIza[0-9A-Za-z_-]{35}/g;

function assertNoLeakedKeys(
  content,
  sourceLabel,
  serverGeminiKey,
  allowedMapsKey,
  mapsPlatformEmbed,
  seenUnverifiedAizaKeys
) {
  if (serverGeminiKey && content.includes(serverGeminiKey)) {
    throw new Error(`Check 2 FAILED: Exposed GEMINI_API_KEY value found in ${sourceLabel}!`);
  }
  if (/GEMINI_API_KEY/i.test(content)) {
    throw new Error(`Check 2 FAILED: Suspicious GEMINI_API_KEY reference in ${sourceLabel}!`);
  }
  const keyMatches = content.match(AIZA_KEY_RE) || [];
  for (const key of keyMatches) {
    if (allowedMapsKey) {
      if (key !== allowedMapsKey) {
        throw new Error(`Check 2 FAILED: Exposed Google API key (${key.slice(0, 8)}...) found in ${sourceLabel}!`);
      }
    } else if (mapsPlatformEmbed) {
      seenUnverifiedAizaKeys.add(key);
      if (seenUnverifiedAizaKeys.size > 1) {
        throw new Error(
          `Check 2 FAILED: Found ${seenUnverifiedAizaKeys.size} distinct AIza keys across client assets (at most 1 browser Maps JS key permitted when mapsPlatformEmbed=true)!`
        );
      }
    } else {
      throw new Error(`Check 2 FAILED: Exposed Google API key (${key.slice(0, 8)}...) found in ${sourceLabel}!`);
    }
  }
}

async function runChecks() {
  console.log(`Auditing live Armonía OS deployment at: ${baseUrl}\n`);

  // Check 1: Public HTML reachability (zero login wall / zero paywall)
  const htmlRes = await fetch(`${baseUrl}/`, { redirect: 'manual' });
  if (htmlRes.status !== 200) {
    throw new Error(`Check 1 FAILED: Root URL returned HTTP ${htmlRes.status} (expected 200 with zero login redirect).`);
  }
  const htmlText = await htmlRes.text();
  console.log('[PASS] 1/12 Root HTML reachable publicly with HTTP 200 and zero login redirect.');

  // Pre-fetch /api/health so Check 2 knows whether mapsPlatformEmbed is enabled on judge laptops without local .env
  const healthRes = await fetch(`${baseUrl}/api/health`);
  if (!healthRes.ok) {
    throw new Error(`Check 3 FAILED: /api/health returned HTTP ${healthRes.status}.`);
  }
  const health = await healthRes.json();

  // Check 2: Scan HTML & linked JS assets for exposed GEMINI_API_KEY and AIza[0-9A-Za-z_-]{35}
  const serverGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const allowedMapsKey = (process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const mapsPlatformEmbed = health.mapsPlatformEmbed === true;
  const seenUnverifiedAizaKeys = new Set();

  assertNoLeakedKeys(
    htmlText,
    'root HTML',
    serverGeminiKey,
    allowedMapsKey,
    mapsPlatformEmbed,
    seenUnverifiedAizaKeys
  );

  const scriptMatches = [...htmlText.matchAll(/src=["'](\/assets\/[^"']+\.js)["']/g)];
  for (const match of scriptMatches) {
    const jsRes = await fetch(`${baseUrl}${match[1]}`);
    const jsText = await jsRes.text();
    assertNoLeakedKeys(
      jsText,
      `client bundle ${match[1]}`,
      serverGeminiKey,
      allowedMapsKey,
      mapsPlatformEmbed,
      seenUnverifiedAizaKeys
    );
  }
  const mapsKeyNote =
    !allowedMapsKey && mapsPlatformEmbed && seenUnverifiedAizaKeys.size === 1
      ? ' (1 restricted browser Maps JS key permitted via mapsPlatformEmbed=true)'
      : '';
  console.log(
    `[PASS] 2/12 Scanned root HTML and ${scriptMatches.length} client JS bundle(s): 0 exposed GEMINI_API_KEY strings${mapsKeyNote}.`
  );

  // Check 3: /api/health 8-model Free-Tier configuration & code_execution tool registration
  if (!health.geminiConfigured) {
    throw new Error('Check 3 FAILED: /api/health reports geminiConfigured=false. Set GEMINI_API_KEY on the server.');
  }
  if (health.tier !== 'free') {
    throw new Error(`Check 3 FAILED: Expected tier="free", got "${health.tier}".`);
  }
  const requiredModelKeys = [
    'decision',
    'primary',
    'escalation',
    'transcribe',
    'tts',
    'embedding',
    'live',
    'liveDuplex',
  ];
  const missingModels = requiredModelKeys.filter((k) => !health.models?.[k]);
  if (missingModels.length > 0) {
    throw new Error(`Check 3 FAILED: /api/health missing Free-Tier models: ${missingModels.join(', ')}.`);
  }
  if (health.models.liveDuplex !== 'gemini-live-duplex-1') {
    throw new Error(
      `Check 3 FAILED: Expected models.liveDuplex="gemini-live-duplex-1", got "${health.models.liveDuplex}".`
    );
  }
  if (!Array.isArray(health.groundingTools) || !health.groundingTools.includes('code_execution')) {
    throw new Error('Check 3 FAILED: /api/health groundingTools missing "code_execution".');
  }
  console.log(
    `[PASS] 3/12 /api/health online (8 Free-Tier models incl. liveDuplex=${health.models.liveDuplex}, tools=${health.groundingTools.join(',')}).`
  );

  // Check 4: Live Gemini Decision 2 runtime pre-routing test ("Volume to 50%")
  const setRes = await fetch(`${baseUrl}/api/os/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ utterance: 'Volume to 50%', osContext: sampleContext }),
  });
  if (!setRes.ok) {
    const errText = await setRes.text();
    throw new Error(`Check 4 FAILED: /api/os/interpret returned HTTP ${setRes.status}: ${errText}`);
  }
  const setJson = await setRes.json();
  if (!String(setJson.decisionRoute || '').includes('gemini-decision-2')) {
    throw new Error(
      `Check 4 FAILED: Expected runtime gemini-decision-2 pre-routing, got decisionRoute="${setJson.decisionRoute}".`
    );
  }
  console.log(
    `[PASS] 4/12 Live Gemini Decision 2 routing succeeded (intentType=${setJson.intentType}, route=${setJson.decisionRoute}, confidence=${setJson.decisionConfidence?.toFixed?.(2) ?? 'n/a'}).`
  );

  // Check 5: Live Stateful Interactions API two-turn chaining test
  const turn1Res = await fetch(`${baseUrl}/api/os/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      utterance: 'I want to go home',
      osContext: sampleContext,
    }),
  });
  if (!turn1Res.ok) {
    const errText = await turn1Res.text();
    throw new Error(`Check 5 (Turn 1) FAILED: HTTP ${turn1Res.status}: ${errText}`);
  }
  const turn1Json = await turn1Res.json();
  if (!turn1Json.interactionId) {
    throw new Error('Check 5 (Turn 1) FAILED: Missing interactionId from Interactions API (store: true required).');
  }

  const turn2Res = await fetch(`${baseUrl}/api/os/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      utterance: 'Actually make it a ride instead',
      previousInteractionId: turn1Json.interactionId,
      osContext: sampleContext,
    }),
  });
  if (!turn2Res.ok) {
    const errText = await turn2Res.text();
    throw new Error(`Check 5 (Turn 2) FAILED: HTTP ${turn2Res.status}: ${errText}`);
  }
  const turn2Json = await turn2Res.json();
  if (!turn2Json.interactionId) {
    throw new Error('Check 5 (Turn 2) FAILED: Missing chained interactionId on follow-up turn.');
  }
  console.log(
    `[PASS] 5/12 Stateful Interactions API chaining succeeded (turn1=${turn1Json.intentType} -> turn2=${turn2Json.intentType}, route=${turn2Json.decisionRoute}).`
  );

  // Check 6: Live Gemini 3.8 Flash-Lite TTS check (v1beta unary WAV)
  const ttsRes = await fetch(`${baseUrl}/api/os/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Armonía is ready.' }),
  });
  if (!ttsRes.ok) {
    const errText = await ttsRes.text();
    throw new Error(`Check 6 FAILED: /api/os/tts returned HTTP ${ttsRes.status}: ${errText}`);
  }
  const ttsJson = await ttsRes.json();
  if (!ttsJson.audioBase64) {
    throw new Error('Check 6 FAILED: /api/os/tts returned empty audioBase64.');
  }
  console.log(
    `[PASS] 6/12 Live Gemini 3.8 Flash-Lite TTS succeeded (mimeType=${ttsJson.mimeType}, bytes=${Math.round(
      (ttsJson.audioBase64.length * 3) / 4
    )}).`
  );

  // Check 7: Live Gemini Embedding 2 semantic settings search check
  const embedRes = await fetch(`${baseUrl}/api/os/semantic-search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'my eyes hurt at night' }),
  });
  if (!embedRes.ok) {
    const errText = await embedRes.text();
    throw new Error(`Check 7 FAILED: /api/os/semantic-search returned HTTP ${embedRes.status}: ${errText}`);
  }
  const embedJson = await embedRes.json();
  if (!Array.isArray(embedJson.matches) || embedJson.matches.length === 0) {
    throw new Error('Check 7 FAILED: /api/os/semantic-search returned empty matches.');
  }
  console.log(
    `[PASS] 7/12 Live Gemini Embedding 2 semantic search succeeded (topMatch=${embedJson.matches[0].settingKey}, score=${embedJson.matches[0].score?.toFixed?.(3)}).`
  );

  // Check 8: Live Personal Memory Vault semantic query check
  const memRes = await fetch(`${baseUrl}/api/os/memory/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: 'What gate is my flight?',
      items: sampleMemoryItems,
      contacts: sampleContext.contacts,
    }),
  });
  if (!memRes.ok) {
    const errText = await memRes.text();
    throw new Error(`Check 8 FAILED: /api/os/memory/query returned HTTP ${memRes.status}: ${errText}`);
  }
  const memJson = await memRes.json();
  if (!memJson.answer || !/B14|LA-1482/i.test(memJson.answer)) {
    throw new Error(`Check 8 FAILED: Unexpected Memory Vault answer: "${memJson.answer || ''}"`);
  }
  console.log(
    `[PASS] 8/12 Live Personal Memory Vault query succeeded (model=${memJson.model}, matched=${(memJson.matchedItemIds || []).join(',')}).`
  );

  // Check 9: Live server-minted Ephemeral Token check for gemini-live-1
  const liveRes = await fetch(`${baseUrl}/api/os/live-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetLanguage: 'Spanish' }),
  });
  if (!liveRes.ok) {
    const errText = await liveRes.text();
    throw new Error(`Check 9 FAILED: /api/os/live-token returned HTTP ${liveRes.status}: ${errText}`);
  }
  const liveJson = await liveRes.json();
  if (!liveJson.token || !liveJson.model) {
    throw new Error('Check 9 FAILED: /api/os/live-token returned missing token or model.');
  }
  if (serverGeminiKey && String(liveJson.token).includes(serverGeminiKey)) {
    throw new Error('Check 9 FAILED: /api/os/live-token leaked server GEMINI_API_KEY!');
  }
  console.log(
    `[PASS] 9/12 Live ephemeral token minting succeeded (model=${liveJson.model}).`
  );

  // Check 10: Live Quantitative Utility (Python code_execution) check
  const computeRes = await fetch(`${baseUrl}/api/os/compute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Split a $120 bill evenly among 3 people after adding 15% tip',
    }),
  });
  if (!computeRes.ok) {
    const errText = await computeRes.text();
    throw new Error(`Check 10 FAILED: /api/os/compute returned HTTP ${computeRes.status}: ${errText}`);
  }
  const computeJson = await computeRes.json();
  const combinedComputeText = `${computeJson.answer || ''} ${computeJson.executionOutput || ''}`;
  if (!/\b46(?:\.00?)?\b/.test(combinedComputeText)) {
    throw new Error(
      `Check 10 FAILED: Expected /api/os/compute answer mentioning 46, got "${computeJson.answer || ''}".`
    );
  }
  console.log(
    `[PASS] 10/12 Live Python code_execution compute succeeded (model=${computeJson.model}, answer="${String(
      computeJson.answer || ''
    ).slice(0, 72)}").`
  );

  // Check 11: Dual-Mode Workspace Fabric (Zero-Login Digital Twin) check
  const wsRes = await fetch(`${baseUrl}/api/os/workspace`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      utterance: 'Add buy adapter to my tasks',
      snapshot: sampleWorkspaceSnapshot,
    }),
  });
  if (!wsRes.ok) {
    const errText = await wsRes.text();
    throw new Error(`Check 11 FAILED: /api/os/workspace returned HTTP ${wsRes.status}: ${errText}`);
  }
  const wsJson = await wsRes.json();
  const newTasksCount = Array.isArray(wsJson.updatedSnapshot?.tasks)
    ? wsJson.updatedSnapshot.tasks.length
    : 0;
  if (newTasksCount <= sampleWorkspaceSnapshot.tasks.length) {
    throw new Error(
      `Check 11 FAILED: Expected tasks.length > ${sampleWorkspaceSnapshot.tasks.length}, got ${newTasksCount}.`
    );
  }
  console.log(
    `[PASS] 11/12 Live Workspace Digital Twin orchestration succeeded (tasks=${sampleWorkspaceSnapshot.tasks.length}->${newTasksCount}, model=${wsJson.model}).`
  );

  // Check 12: Live Visual Co-Pilot Ephemeral Token check (POST /api/os/live-copilot-token)
  const copilotRes = await fetch(`${baseUrl}/api/os/live-copilot-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ preferredMode: 'multimodal_live' }),
  });
  if (!copilotRes.ok) {
    const errText = await copilotRes.text();
    throw new Error(
      `Check 12 FAILED: /api/os/live-copilot-token returned HTTP ${copilotRes.status}: ${errText}`
    );
  }
  const copilotJson = await copilotRes.json();
  const tokenStr = String(copilotJson.token || '');
  if (!tokenStr.startsWith('auth_tokens/')) {
    throw new Error(
      `Check 12 FAILED: Expected short-lived "auth_tokens/..." token, got "${tokenStr.slice(0, 24)}".`
    );
  }
  if (
    (serverGeminiKey && tokenStr.includes(serverGeminiKey)) ||
    AIZA_KEY_RE.test(JSON.stringify(copilotJson))
  ) {
    throw new Error('Check 12 FAILED: /api/os/live-copilot-token leaked raw API key!');
  }
  console.log(
    `[PASS] 12/12 Live Visual Co-Pilot ephemeral token succeeded (stream=${copilotJson.activeStreamModel}, duplex=${copilotJson.duplexModel}, expiresAt=${copilotJson.expiresAt}).`
  );

  console.log('\nALL 12 STAGE-ONE HACKATHON COMPLIANCE CHECKS PASSED.');
}

runChecks().catch((err) => {
  console.error('\nLIVE VERIFICATION ERROR:', err.message || err);
  process.exit(1);
});
