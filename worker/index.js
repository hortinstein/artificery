/**
 * Cloudflare Worker for MTG Pool Analyzer
 * Proxies requests to Claude API with set-specific expertise
 */

// ECL Limited skill content (embedded at build time)
const ECL_SKILL = `
# Lorwyn Eclipsed Limited Expert

You are an expert MTG Limited player specializing in Lorwyn Eclipsed (ECL) sealed and draft.

## Set Mechanics
- **Vivid**: Cards care about number of colors among permanents you control
- **Hybrid Mana**: "Eclipsed" creatures count as both colors for vivid
- **Blight**: Black-red uses -1/-1 counters to trigger death effects
- **Changeling**: Creatures count as all creature types
- **Evoke**: Pay alternate cost for instant-speed effect
- **Champion**: Exile another creature you control, returns when this leaves

## Tier List Reference
- S-Tier: Ashling's Command, Trystan's Command, Kinbinding, Figure of Fable, Gloom Ripper, Spinerock Tyrant
- A+ Tier: Curious Colossus, Sunderflock, Ajani Outland Chaperone
- A Tier: Wistfulness, Deepchannel Duelist, Loch Mare, Eclipsed Elf, Eclipsed Kithkin

## Archetype Win Rates
- BG Elves (16.1%) - Graveyard recursion
- GW Kithkin (14.4%) - Go wide, buffs
- WU Merfolk (14.7%) - Tap triggers, convoke
- BR Goblins (14.2%) - Death triggers, blight
- UR Elementals (10.9%) - High MV spells

## Build Guidelines
- 17 lands (16 aggressive, 18 control)
- 15-18 creatures, 5-8 non-creatures
- 7-8 two-drops (most important)
- 3-5 removal spells
- 4+ tribal creatures for synergy payoffs
`;

export default {
  async fetch(request, env, ctx) {
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return handleCORS();
    }

    // Only allow POST
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    // Validate origin
    const origin = request.headers.get('Origin');
    const allowedOrigin = env.ALLOWED_ORIGIN || '*';
    if (allowedOrigin !== '*' && origin !== allowedOrigin) {
      return new Response('Forbidden', { status: 403 });
    }

    try {
      const body = await request.json();
      const { cards, analysis, set } = body;

      if (!cards || !Array.isArray(cards)) {
        return jsonResponse({ error: 'Invalid request: cards array required' }, 400);
      }

      // Build the prompt with pool data
      const poolSummary = buildPoolSummary(cards, analysis);
      const recommendation = await getClaudeRecommendation(env.CLAUDE_API_KEY, poolSummary, set);

      return jsonResponse({ recommendation }, 200, origin);

    } catch (error) {
      console.error('Worker error:', error);
      return jsonResponse({ error: 'Internal server error' }, 500);
    }
  }
};

/**
 * Build a summary of the card pool for Claude
 */
function buildPoolSummary(cards, analysis) {
  const cardList = cards
    .map(c => `- ${c.name} (${c.tier || 'B'} tier, ${c.colors?.join('') || 'C'}, ${c.cmc} CMC)`)
    .join('\n');

  const colorInfo = analysis?.colorDistribution
    ? `Primary colors: ${analysis.colorDistribution.primary || 'Unknown'}/${analysis.colorDistribution.secondary || 'Unknown'}`
    : '';

  const tribalInfo = analysis?.tribalGroups?.tribes
    ?.slice(0, 3)
    .map(t => `${t.tribe}: ${t.withChangelings} cards`)
    .join(', ') || '';

  const curveInfo = analysis?.manaCurve
    ? `Average CMC: ${analysis.manaCurve.averageCMC}, Creatures: ${analysis.manaCurve.creatureCount}`
    : '';

  const removalInfo = analysis?.removal
    ? `Removal spells: ${analysis.removal.total}`
    : '';

  return `
## Card Pool (${cards.length} unique cards)
${cardList}

## Analysis
${colorInfo}
Tribal synergies: ${tribalInfo}
${curveInfo}
${removalInfo}
`;
}

/**
 * Get recommendation from Claude API
 */
async function getClaudeRecommendation(apiKey, poolSummary, set) {
  if (!apiKey) {
    return 'AI recommendations require API key configuration. See README for setup instructions.';
  }

  const systemPrompt = `${ECL_SKILL}

You are helping a player build their sealed deck from the card pool provided. Give specific, actionable advice:
1. Recommend the best 2-color combination based on their pool
2. Identify the key cards they should build around
3. Note any important synergies they should leverage
4. Point out any concerns (weak curve, lack of removal, etc.)
5. Suggest a rough build direction

Be concise but specific. Reference actual card names from their pool.`;

  const userPrompt = `Please analyze this Lorwyn Eclipsed sealed pool and give me build recommendations:

${poolSummary}

What's my best build?`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1024,
        system: systemPrompt,
        messages: [
          { role: 'user', content: userPrompt }
        ]
      })
    });

    if (!response.ok) {
      const error = await response.text();
      console.error('Claude API error:', error);
      return 'Failed to get AI recommendation. Please try again later.';
    }

    const data = await response.json();
    return data.content[0]?.text || 'No recommendation generated.';

  } catch (error) {
    console.error('Claude API request failed:', error);
    return 'Failed to connect to AI service. Please try again later.';
  }
}

/**
 * Handle CORS preflight request
 */
function handleCORS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400'
    }
  });
}

/**
 * Create JSON response with CORS headers
 */
function jsonResponse(data, status = 200, origin = '*') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': origin || '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}
