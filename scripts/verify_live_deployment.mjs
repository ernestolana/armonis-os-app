#!/usr/bin/env node
/**
 * Armonía OS: Automated 9-Point Competition Compliance & Live URL Verification Script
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

async function runChecks() {
  console.log(`Auditing live Armonía OS deployment at: ${baseUrl}\n`);

  // Check 1: Public HTML reachability (zero login wall / zero paywall)
  const htmlRes = await fetch(`${baseUrl}/`, { redirect: 'manual' });
  if (htmlRes.status !== 200) {
    throw new Error(`Check 1 FAILED: Root URL returned HTTP ${htmlRes.status} (expected 200 with zero login redirect).`);
  }
  const htmlText = await htmlRes.text();
  console.log('[PASS] 1/9 Root HTML reachable publicly with HTTP 200 and zero login redirect.');

  // Check 2: Scan HTML & linked JS assets for exposed GEMINI_API_KEY (note: VITE_GOOGLE_MAPS_API_KEY is a restricted browser-side Maps Embed key)
  const serverGeminiKey = process.env.GEMINI_API_KEY || '';
  if (serverGeminiKey && htmlText.includes(serverGeminiKey)) {
    throw new Error('Check 2 FAILED: Detected GEMINI_API_KEY in root HTML.');
  }
  const scriptMatches = [...htmlText.matchAll(/src=["'](\/assets\/[^"']+\.js)["']/g)];
  for (const match of scriptMatches) {
    const jsRes = await fetch(`${baseUrl}${match[1]}`);
    const jsText = await jsRes.text();
    if (serverGeminiKey && jsText.includes(serverGeminiKey)) {
      throw new Error(`Check 2 FAILED: Exposed GEMINI_API_KEY found in client bundle ${match[1]}!`);
    }
    if (/GEMINI_API_KEY/i.test(jsText)) {
      throw new Error(`Check 2 FAILED: Suspicious GEMINI_API_KEY reference in client bundle ${match[1]}!`);
    }
  }
  console.log(`[PASS] 2/9 Scanned root HTML and ${scriptMatches.length} client JS bundle(s): 0 exposed Gemini API keys.`);

  // Check 3: /api/health Free-Tier model configuration & server-side GEMINI_API_KEY check
  const healthRes = await fetch(`${baseUrl}/api/health`);
  if (!healthRes.ok) {
    throw new Error(`Check 3 FAILED: /api/health returned HTTP ${healthRes.status}.`);
  }
  const health = await healthRes.json();
  if (!health.geminiConfigured) {
    throw new Error('Check 3 FAILED: /api/health reports geminiConfigured=false. Set GEMINI_API_KEY on the server.');
  }
  if (health.tier !== 'free') {
    throw new Error(`Check 3 FAILED: Expected tier="free", got "${health.tier}".`);
  }
  console.log(
    `[PASS] 3/9 /api/health online (tier=${health.tier}, decision=${health.models?.decision}, primary=${health.models?.primary}, transcribe=${health.models?.transcribe}, tts=${health.models?.tts}, embedding=${health.models?.embedding}, live=${health.models?.live}, tools=${(health.groundingTools || []).join(',')}).`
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
    `[PASS] 4/9 Live Gemini Decision 2 routing succeeded (intentType=${setJson.intentType}, route=${setJson.decisionRoute}, confidence=${setJson.decisionConfidence?.toFixed?.(2) ?? 'n/a'}).`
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
    `[PASS] 5/9 Stateful Interactions API chaining succeeded (turn1=${turn1Json.intentType} -> turn2=${turn2Json.intentType}, route=${turn2Json.decisionRoute}).`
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
    `[PASS] 6/9 Live Gemini 3.8 Flash-Lite TTS succeeded (mimeType=${ttsJson.mimeType}, bytes=${Math.round(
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
    `[PASS] 7/9 Live Gemini Embedding 2 semantic search succeeded (topMatch=${embedJson.matches[0].settingKey}, score=${embedJson.matches[0].score?.toFixed?.(3)}).`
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
    `[PASS] 8/9 Live Personal Memory Vault query succeeded (model=${memJson.model}, matched=${(memJson.matchedItemIds || []).join(',')}).`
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
    `[PASS] 9/9 Live ephemeral token minting succeeded (model=${liveJson.model}, expiresAt=${liveJson.expiresAt}).`
  );

  console.log('\nALL 9 STAGE-ONE HACKATHON COMPLIANCE CHECKS PASSED.');
}

runChecks().catch((err) => {
  console.error('\nLIVE VERIFICATION ERROR:', err.message || err);
  process.exit(1);
});
