#!/usr/bin/env node
/**
 * Armonía OS: Automated Live Working App URL Verification Script
 * Usage:
 *   npm run verify:live -- https://your-deployed-url.ai.studio
 *   node scripts/verify_live_deployment.mjs https://armonia-os-xxxxx.run.app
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
  backgroundColor: '#090d16',
  dnd: false,
  homeAddress: 'Av. Cevallos & Mera, Ambato, Ecuador',
  categories: [
    { id: 'move', verb: 'Move', subtitle: 'Navigation & rides', accentHex: '#34d399', samplePrompts: [] },
    { id: 'connect', verb: 'Connect', subtitle: 'People & messages', accentHex: '#38bdf8', samplePrompts: [] },
  ],
  connectors: [
    { id: 'google-maps', name: 'Google Maps', verbId: 'move', connected: true, isPreferred: true, description: 'Navigation' },
    { id: 'veloride', name: 'VeloRide', verbId: 'move', connected: true, description: 'Ride-hailing' },
    { id: 'pulsechat', name: 'PulseChat', verbId: 'connect', connected: true, isPreferred: true, description: 'Messaging' },
  ],
  contacts: [
    { id: 'c-sofia', name: 'Sofia', relation: 'girlfriend', preferredConnectorId: 'pulsechat', affinityScore: 0.94, handle: '@sofia.m' },
  ],
  activeTasks: [],
  mediaCatalog: [],
};

async function runChecks() {
  console.log(`Auditing live Armonía OS deployment at: ${baseUrl}\n`);

  // Check 1: Public HTML reachability (zero login wall)
  const htmlRes = await fetch(`${baseUrl}/`, { redirect: 'manual' });
  if (htmlRes.status !== 200) {
    throw new Error(`Check 1 FAILED: Root URL returned HTTP ${htmlRes.status} (expected 200 with zero login redirect).`);
  }
  const htmlText = await htmlRes.text();
  console.log('[PASS] 1/5 Root HTML reachable publicly with HTTP 200 and zero login redirect.');

  // Check 2: Scan HTML & linked JS assets for exposed AIza keys
  if (/AIza[0-9A-Za-z\-_]{20,}/.test(htmlText)) {
    throw new Error('Check 2 FAILED: Detected an AIza API key pattern in root HTML.');
  }
  const scriptMatches = [...htmlText.matchAll(/src=["'](\/assets\/[^"']+\.js)["']/g)];
  for (const match of scriptMatches) {
    const jsRes = await fetch(`${baseUrl}${match[1]}`);
    const jsText = await jsRes.text();
    if (/AIza[0-9A-Za-z\-_]{20,}/.test(jsText)) {
      throw new Error(`Check 2 FAILED: Exposed AIza key found in client bundle ${match[1]}!`);
    }
  }
  console.log(`[PASS] 2/5 Scanned root HTML and ${scriptMatches.length} client JS bundle(s): 0 exposed API keys.`);

  // Check 3: /api/health server readiness & server-side GEMINI_API_KEY confirmation
  const healthRes = await fetch(`${baseUrl}/api/health`);
  if (!healthRes.ok) {
    throw new Error(`Check 3 FAILED: /api/health returned HTTP ${healthRes.status}.`);
  }
  const health = await healthRes.json();
  if (!health.geminiConfigured) {
    throw new Error('Check 3 FAILED: /api/health reports geminiConfigured=false. Set GEMINI_API_KEY on the server.');
  }
  console.log(`[PASS] 3/5 /api/health online (primary=${health.models?.primary}, decision=${health.models?.decision}).`);

  // Check 4: Live runtime Gemini test — Ephemeral setting ("Volume to 50%")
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
  console.log(`[PASS] 4/5 Runtime Gemini setting test succeeded (intentType=${setJson.intentType}, route=${setJson.decisionRoute}).`);

  // Check 5: Live runtime Gemini test — Multi-modal ambiguity ("Armonía, I want to go home")
  const navRes = await fetch(`${baseUrl}/api/os/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      utterance: 'Armonía, I want to go home',
      previousInteractionId: setJson.interactionId,
      osContext: sampleContext,
    }),
  });
  if (!navRes.ok) {
    const errText = await navRes.text();
    throw new Error(`Check 5 FAILED: /api/os/interpret returned HTTP ${navRes.status}: ${errText}`);
  }
  const navJson = await navRes.json();
  console.log(`[PASS] 5/5 Runtime Gemini Interactions API chaining succeeded (intentType=${navJson.intentType}, interactionId=${Boolean(navJson.interactionId)}).`);

  console.log('\nALL 5 STAGE-ONE HACKATHON LIVE URL CHECKS PASSED.');
}

runChecks().catch((err) => {
  console.error('\nLIVE VERIFICATION ERROR:', err.message || err);
  process.exit(1);
});
