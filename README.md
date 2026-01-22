# MTG Limited Pool Analyzer

A responsive web application that analyzes Magic: The Gathering Limited card pools, displays tier rankings, identifies synergies, and provides Claude AI-powered recommendations.

## Features

- **Deck List Parsing**: Supports MTGO, Arena, and simple text formats
- **Scryfall Integration**: Fetches card images and data with intelligent caching
- **Tier Rankings**: Visual tier badges (S through F) on each card
- **Color Analysis**: Pie chart showing color distribution with splash suggestions
- **Tribal Detection**: Identifies creature type synergies including changelings
- **Mana Curve**: Visual curve with ideal curve overlay
- **Synergy Detection**: Highlights related cards (flying matters, death triggers, etc.)
- **AI Recommendations**: Claude-powered build advice via Cloudflare Worker

## Quick Start

### Local Development

1. Clone the repository
2. Open `index.html` in a browser (or use a local server)
3. Paste a deck list and click "Analyze Pool"

```bash
# Using Python's built-in server
python -m http.server 8000

# Or using Node.js
npx serve .
```

Then open http://localhost:8000

### Deck List Formats

The parser supports multiple formats:

**MTGO Format:**
```
1 Mulldrifter
2 Silvergill Adept
1 Cloudgoat Ranger
```

**Arena Format:**
```
1 Mulldrifter (ECL) 45
2 Silvergill Adept (ECL) 67
```

**Simple Format:**
```
Mulldrifter
Silvergill Adept
Cloudgoat Ranger
```

## AI Recommendations Setup

To enable AI-powered recommendations, you need to deploy the Cloudflare Worker:

### Prerequisites

- [Cloudflare account](https://dash.cloudflare.com/sign-up)
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/)
- [Anthropic API key](https://console.anthropic.com/)

### Deployment Steps

1. **Install Wrangler:**
   ```bash
   npm install -g wrangler
   ```

2. **Login to Cloudflare:**
   ```bash
   wrangler login
   ```

3. **Navigate to worker directory:**
   ```bash
   cd worker
   ```

4. **Set your Claude API key as a secret:**
   ```bash
   wrangler secret put CLAUDE_API_KEY
   # Enter your Anthropic API key when prompted
   ```

5. **Deploy the worker:**
   ```bash
   wrangler deploy
   ```

6. **Update the frontend:**
   Edit `js/app.js` and set `WORKER_URL` to your deployed worker URL:
   ```javascript
   WORKER_URL: 'https://mtg-pool-analyzer.your-subdomain.workers.dev',
   ```

### Local Worker Development

```bash
cd worker
wrangler dev
```

This runs the worker locally at `http://localhost:8787`.

## Project Structure

```
/workspaces/artificery/
├── index.html                  # Main app entry
├── css/
│   └── styles.css              # Responsive styles
├── js/
│   ├── app.js                  # Main application logic
│   ├── parser.js               # Deck list parsing
│   ├── scryfall.js             # Scryfall API integration
│   └── analyzer.js             # Synergy detection
├── data/
│   └── sets.json               # Supported sets registry
├── worker/
│   ├── index.js                # Cloudflare Worker
│   └── wrangler.toml           # Worker configuration
├── .claude/
│   └── skills/
│       └── mtg-ecl/            # ECL set expertise
│           ├── SKILL.md        # Tier list & mechanics
│           └── ARCHETYPES.md   # Archetype guides
└── README.md
```

## Adding New Sets

1. Create a new skill directory: `.claude/skills/mtg-{setcode}/`

2. Add `SKILL.md` with:
   - Set mechanics
   - Tier list
   - Archetype win rates
   - Build guidelines

3. Add `ARCHETYPES.md` with detailed archetype strategies

4. Update `data/sets.json`:
   ```json
   {
     "code": "newset",
     "name": "New Set Name",
     "fullName": "New Set Name (NST)",
     "releaseDate": "2025-XX-XX",
     "skillPath": ".claude/skills/mtg-nst"
   }
   ```

5. Update `worker/index.js` to include the new skill content

6. Redeploy the worker

## Technologies

- **Frontend**: Vanilla JavaScript, CSS3 (no framework dependencies)
- **Card Data**: [Scryfall API](https://scryfall.com/docs/api)
- **AI**: [Claude API](https://docs.anthropic.com/en/api/) via Cloudflare Workers
- **Styling**: CSS Grid, Flexbox, CSS Variables

## Browser Support

- Chrome 88+
- Firefox 85+
- Safari 14+
- Edge 88+

## API Rate Limits

- **Scryfall**: 75ms delay between requests (per their guidelines)
- **Claude API**: Depends on your Anthropic plan

## License

MIT License - feel free to use and modify for your own MTG analysis needs.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test locally
5. Submit a pull request

## Acknowledgments

- Card data provided by [Scryfall](https://scryfall.com/)
- AI recommendations powered by [Claude](https://www.anthropic.com/claude)
- Inspired by various MTG Limited resources and tier list creators
