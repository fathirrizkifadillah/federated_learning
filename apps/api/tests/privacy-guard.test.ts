/**
 * Y News V3 — Privacy Guard, 9-Topic Bilingual FL Aggregator, Zero-Knowledge E2EE & Community Publishing Security Tests
 */

import http from 'http';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { NUM_CATEGORIES, LATENT_DIM } from '../src/modules/federated/federated.validator';

async function runTests() {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(4099, () => resolve()));
  console.log('✓ Test server started on port 4099');

  try {
    // 1. Healthcheck
    const healthRes = await fetch('http://localhost:4099/health');
    const healthJson = await healthRes.json();
    if (healthRes.status !== 200 || healthJson.status !== 'HEALTHY') {
      throw new Error(`Healthcheck failed: ${JSON.stringify(healthJson)}`);
    }
    console.log('✓ Healthcheck endpoint: 200 OK');

    // 2. Privacy Guard on /api/v1/events
    const privacyRes = await fetch('http://localhost:4099/api/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: 'test_user', article_id: 'art_123', dwell_time: 45000 }),
    });
    const privacyJson = await privacyRes.json();
    if (privacyRes.status !== 403 || privacyJson.error !== 'PRIVACY_VIOLATION_BLOCKED') {
      throw new Error(`Privacy Guard failed: ${privacyRes.status}`);
    }
    console.log('✓ Privacy Guard /events: 403 PRIVACY_VIOLATION_BLOCKED');

    // 3. FL Firewall rejects raw telemetry or userEmbedding in /fl/submit-delta
    const leakDeltaRes = await fetch('http://localhost:4099/api/v1/fl/submit-delta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseRound: 1,
        sampleCount: 5,
        localLoss: 0.42,
        categoryWeightsDelta: Array.from({ length: NUM_CATEGORIES }, () => Array(LATENT_DIM).fill(0.01)),
        categoryBiasDelta: Array(NUM_CATEGORIES).fill(0.01),
        userEmbedding: Array(LATENT_DIM).fill(0.5),
      }),
    });
    const leakDeltaJson = await leakDeltaRes.json();
    if (leakDeltaRes.status !== 403 || leakDeltaJson.error !== 'PRIVACY_VIOLATION_BLOCKED') {
      throw new Error(`FL Firewall failed to block userEmbedding: ${leakDeltaRes.status} ${JSON.stringify(leakDeltaJson)}`);
    }
    console.log('✓ FL Firewall /fl/submit-delta blocks userEmbedding: 403 PRIVACY_VIOLATION_BLOCKED');

    // 4. FL Poisoning Norm Protection (> 6.0 L2 norm rejected)
    const poisonRes = await fetch('http://localhost:4099/api/v1/fl/submit-delta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseRound: 1,
        sampleCount: 5,
        localLoss: 0.42,
        categoryWeightsDelta: Array.from({ length: NUM_CATEGORIES }, () => Array(LATENT_DIM).fill(10.0)),
        categoryBiasDelta: Array(NUM_CATEGORIES).fill(0),
      }),
    });
    const poisonJson = await poisonRes.json();
    if (poisonRes.status !== 400 || poisonJson.error !== 'DELTA_NORM_EXCEEDED') {
      throw new Error(`FL Norm Guard failed: ${poisonRes.status} ${JSON.stringify(poisonJson)}`);
    }
    console.log('✓ FL Norm Clipping Guard blocks poisoning delta: 400 DELTA_NORM_EXCEEDED');

    // 5. Valid Browser-Native 8-Topic Bilingual FL Aggregation Round (680B shared delta)
    const gmBefore = await (await fetch('http://localhost:4099/api/v1/fl/global-model')).json();
    const startRound = gmBefore.data.roundNumber;

    const validDeltaRes = await fetch('http://localhost:4099/api/v1/fl/submit-delta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseRound: startRound,
        sampleCount: 4,
        localLoss: 0.4612,
        categoryWeightsDelta: Array.from({ length: NUM_CATEGORIES }, () => Array(LATENT_DIM).fill(0.01)),
        categoryBiasDelta: Array.from({ length: NUM_CATEGORIES }, (_, i) => (i === 0 ? 0.02 : -0.005)),
        languageWeightsDelta: Array.from({ length: 2 }, () => Array(LATENT_DIM).fill(0.01)),
        languageBiasDelta: [0.015, -0.015],
        dpNoiseSigma: 0.01,
        clientDigest: 'test-suite-worker',
      }),
    });
    const validDeltaJson = await validDeltaRes.json();
    const expectedBytes = (NUM_CATEGORIES * LATENT_DIM + NUM_CATEGORIES + 2 * LATENT_DIM + 2) * 4; // 748B
    if (
      validDeltaRes.status !== 200 ||
      validDeltaJson.data.roundNumber !== startRound + 1 ||
      validDeltaJson.data.sharedDeltaBytes !== expectedBytes ||
      validDeltaJson.data.rawLeakageBytes !== 0
    ) {
      throw new Error(`Valid FL submission failed: ${validDeltaRes.status} ${JSON.stringify(validDeltaJson)}`);
    }
    console.log(
      `✓ Valid ${NUM_CATEGORIES}-Topic Bilingual FL Aggregation: Round #${startRound} -> #${validDeltaJson.data.roundNumber} (${expectedBytes}B delta, 0B raw leakage)`
    );

    // 6. E2EE Account Sync Security Tests
    const unauthRes = await fetch('http://localhost:4099/api/v1/fl/e2ee-profile');
    if (unauthRes.status !== 401) {
      throw new Error(`Expected 401 on unauthenticated E2EE GET, got ${unauthRes.status}`);
    }
    console.log('✓ E2EE Account Vault requires auth: 401 Unauthorized');

    const loginRes = await fetch('http://localhost:4099/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reviewer@ynews.demo', password: 'Reviewer123!' }),
    });
    const loginJson = await loginRes.json();
    const jwtToken = loginJson.token;
    if (!jwtToken) throw new Error('Reviewer login failed in test suite');

    const existingE2ee = await (
      await fetch('http://localhost:4099/api/v1/fl/e2ee-profile', {
        headers: { Authorization: `Bearer ${jwtToken}` },
      })
    ).json();

    const plaintextRes = await fetch('http://localhost:4099/api/v1/fl/e2ee-profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
      body: JSON.stringify({
        encryptedProfileBlob: '{"topicWeights":{"ai":0.9}}',
        encryptionIv: 'MTIzNDU2Nzg5MDEy',
        encryptionSalt: 'MTIzNDU2Nzg5MDEyMzQ1Ng==',
      }),
    });
    const plaintextJson = await plaintextRes.json();
    if (plaintextRes.status !== 400 || plaintextJson.error !== 'PLAINTEXT_REJECTED') {
      throw new Error(`E2EE failed to reject plaintext JSON: ${plaintextRes.status}`);
    }
    console.log('✓ E2EE Zero-Knowledge Guard rejects plaintext JSON: 400 PLAINTEXT_REJECTED');

    const fakeCipher = Buffer.from('opaque-aes-256-gcm-authenticated-ciphertext-payload').toString('base64');
    const saveE2eeRes = await fetch('http://localhost:4099/api/v1/fl/e2ee-profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
      body: JSON.stringify({
        encryptedProfileBlob: fakeCipher,
        encryptionIv: 'MTIzNDU2Nzg5MDEy',
        encryptionSalt: 'MTIzNDU2Nzg5MDEyMzQ1Ng==',
      }),
    });
    if (saveE2eeRes.status !== 200) throw new Error(`E2EE save failed: ${saveE2eeRes.status}`);
    const delE2eeRes = await fetch('http://localhost:4099/api/v1/fl/e2ee-profile', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${jwtToken}` },
    });
    if (delE2eeRes.status !== 200) throw new Error('E2EE GDPR erasure failed');
    if (existingE2ee?.data?.hasEncryptedProfile && existingE2ee.data.encryptedProfileBlob) {
      await fetch('http://localhost:4099/api/v1/fl/e2ee-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
        body: JSON.stringify({
          encryptedProfileBlob: existingE2ee.data.encryptedProfileBlob,
          encryptionIv: existingE2ee.data.encryptionIv,
          encryptionSalt: existingE2ee.data.encryptionSalt,
        }),
      });
    }
    console.log('✓ E2EE AES-GCM Ciphertext Save + GDPR Erasure: 200 OK');

    // 7. Community Publishing Security: Auth, Source Enforcement, XSS Sanitization, Edit & Delete
    const unauthPostRes = await fetch('http://localhost:4099/api/v1/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unauthorized Test Article' }),
    });
    if (unauthPostRes.status !== 401) throw new Error(`Expected 401 on unauth POST /posts, got ${unauthPostRes.status}`);

    const noSourceRes = await fetch('http://localhost:4099/api/v1/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
      body: JSON.stringify({
        title: 'Valid Length Title Without Source URL',
        body: 'A'.repeat(350),
        categorySlug: 'science',
        language: 'en',
        referenceUrls: ['javascript:alert(1)'],
      }),
    });
    if (noSourceRes.status !== 400) {
      throw new Error(`Expected 400 for javascript: XSS URL, got ${noSourceRes.status}`);
    }

    const validPostRes = await fetch('http://localhost:4099/api/v1/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
      body: JSON.stringify({
        title: '<b>Verified Space Telescope Observation Report</b>',
        body:
          '<script>alert("xss")</script>' +
          'Astronomers using infrared spectroscopy confirmed atmospheric water vapor traces on a temperate exoplanet orbiting a nearby red dwarf star. ' +
          'Independent calibration across multiple transit epochs validated the spectral signature with high statistical confidence. ' +
          'This finding supports continued open-access observation campaigns across international space agencies.',
        categorySlug: 'science',
        language: 'en',
        referenceUrls: ['NASA Exoplanet Archive (2026). https://exoplanetarchive.ipac.caltech.edu/'],
        tags: ['astronomy', 'exoplanets'],
        status: 'DRAFT',
      }),
    });
    const validPostJson = await validPostRes.json();
    if (
      validPostRes.status !== 201 ||
      validPostJson.data.title.includes('<b>') ||
      validPostJson.data.body.includes('<script>')
    ) {
      throw new Error(`Community publish / XSS sanitization failed: ${validPostRes.status} ${JSON.stringify(validPostJson)}`);
    }

    const createdId = validPostJson.data.id;
    const delPostRes = await fetch(`http://localhost:4099/api/v1/posts/${createdId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${jwtToken}` },
    });
    if (delPostRes.status !== 200) throw new Error('Owner delete post failed');
    console.log('✓ Community Publishing Auth + Source URL Guard + Stored XSS Sanitization + Owner CRUD: PASSED');

    // 8. Live Real-News Sources Endpoint
    const newsSourcesRes = await fetch('http://localhost:4099/api/v1/news/sources');
    const newsSourcesJson = await newsSourcesRes.json();
    if (newsSourcesRes.status !== 200 || !Array.isArray(newsSourcesJson.data.sources) || newsSourcesJson.data.sources.length < 10) {
      throw new Error(`News sources endpoint failed: ${newsSourcesRes.status}`);
    }
    console.log(`✓ Live Real-News RSS Sources Registry: 200 OK (${newsSourcesJson.data.sources.length} curated feeds)`);

    console.log('\n==============================================================');
    console.log('All API, Privacy Guard, 9-Topic FL, E2EE & Publishing Tests PASSED! (8/8)');
    console.log('==============================================================');
  } finally {
    server.close();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('API Test Failure:', err);
  process.exit(1);
});
