/**
 * Comprehensive Synergy Analyzer for MTG Limited
 * Detects tribal synergies, color distribution, mana curve, and more
 */

const PoolAnalyzer = {
  // Tier rankings - should be loaded from skill file in production
  TIER_LIST: {
    // S-Tier
    "ashling's command": 'S',
    "trystan's command": 'S',
    'kinbinding': 'S',
    'figure of fable': 'S',
    'gloom ripper': 'S',
    'spinerock tyrant': 'S',

    // A+ Tier
    'curious colossus': 'A+',
    'sunderflock': 'A+',
    'ajani, outland chaperone': 'A+',
    "wren's masterpiece": 'A+',

    // A Tier
    'wistfulness': 'A',
    'deepchannel duelist': 'A',
    'loch mare': 'A',
    'eclipsed elf': 'A',
    'eclipsed kithkin': 'A',
    'sanar, innovative first-year': 'A',
    'champions of the shoal': 'A',
    'ethereal escort': 'A',

    // A- Tier
    "grub's command": 'A-',
    'chronicle of victory': 'A-',
    'vibrance': 'A-',
    'aurora awakener': 'A-',
    'moonglove extract': 'A-',
    'nameless inversion': 'A-',
    'oblivion ring': 'A-',

    // B+ Tier
    'mulldrifter': 'B+',
    'shriekmaw': 'B+',
    'cloudgoat ranger': 'B+',
    'imperious perfect': 'B+',
    'merrow reejerey': 'B+',

    // B Tier
    'silvergill adept': 'B',
    'stonybrook angler': 'B',
    'eyeblight\'s ending': 'B',
    'tarfire': 'B',
    'smokebraider': 'B',
  },

  // Ideal mana curve for 40-card limited deck
  IDEAL_CURVE: {
    0: 0,
    1: 1.5,
    2: 7.5,
    3: 5.5,
    4: 3.5,
    5: 2.5,
    6: 0.5,
    '7+': 0
  },

  // Known tribal types
  TRIBAL_TYPES: [
    'Merfolk', 'Goblin', 'Kithkin', 'Elemental', 'Elf', 'Faerie',
    'Treefolk', 'Giant', 'Shapeshifter', 'Rogue', 'Shaman', 'Warrior',
    'Wizard', 'Cleric', 'Knight', 'Soldier', 'Spirit', 'Zombie'
  ],

  // Set mechanics
  SET_MECHANICS: ['vivid', 'blight', 'changeling', 'evoke', 'champion', 'kinship', 'prowl', 'reinforce'],

  // Keywords to track
  KEYWORDS: ['flying', 'lifelink', 'deathtouch', 'trample', 'vigilance', 'first strike', 'flash', 'reach', 'menace', 'haste', 'defender'],

  /**
   * Analyze a card pool
   * @param {Array} cards - Array of cards with data from Scryfall
   * @returns {object} Analysis results
   */
  analyze(cards) {
    const validCards = cards.filter(c => c.data);

    return {
      totalCards: this.getTotalCount(cards),
      colorDistribution: this.analyzeColors(validCards),
      manaCurve: this.analyzeManaCurve(validCards),
      tribalGroups: this.analyzeTribes(validCards),
      synergies: this.analyzeSynergies(validCards),
      removal: this.analyzeRemoval(validCards),
      topCards: this.rankTopCards(validCards),
      mechanics: this.analyzeMechanics(validCards),
      keywords: this.analyzeKeywords(validCards),
      recommendations: this.generateRecommendations(validCards)
    };
  },

  /**
   * Get total card count
   * @param {Array} cards
   * @returns {number}
   */
  getTotalCount(cards) {
    return cards.reduce((sum, c) => sum + c.quantity, 0);
  },

  /**
   * Analyze color distribution
   * @param {Array} cards
   * @returns {object}
   */
  analyzeColors(cards) {
    const colors = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, multi: 0 };
    const colorNames = {
      W: 'White',
      U: 'Blue',
      B: 'Black',
      R: 'Red',
      G: 'Green',
      C: 'Colorless'
    };

    for (const card of cards) {
      if (!card.data) continue;

      const cardColors = card.data.colors || [];
      const qty = card.quantity;

      if (cardColors.length === 0) {
        colors.C += qty;
      } else if (cardColors.length > 1) {
        colors.multi += qty;
        // Also count individual colors
        for (const c of cardColors) {
          colors[c] = (colors[c] || 0) + qty;
        }
      } else {
        colors[cardColors[0]] += qty;
      }
    }

    // Calculate percentages
    const total = Object.values(colors).reduce((a, b) => a + b, 0) - colors.multi; // Don't double count multi
    const distribution = {};

    for (const [color, count] of Object.entries(colors)) {
      if (count > 0) {
        distribution[color] = {
          count,
          percentage: total > 0 ? Math.round((count / total) * 100) : 0,
          name: color === 'multi' ? 'Multicolor' : colorNames[color]
        };
      }
    }

    // Determine primary and secondary colors
    const sortedColors = Object.entries(colors)
      .filter(([c]) => c !== 'C' && c !== 'multi')
      .sort((a, b) => b[1] - a[1]);

    return {
      distribution,
      primary: sortedColors[0]?.[0] || null,
      secondary: sortedColors[1]?.[0] || null,
      tertiary: sortedColors[2]?.[0] || null,
      splashCandidates: this.findSplashCandidates(cards, sortedColors)
    };
  },

  /**
   * Find cards that could be splashed
   * @param {Array} cards
   * @param {Array} sortedColors - Colors sorted by count
   * @returns {Array}
   */
  findSplashCandidates(cards, sortedColors) {
    const mainColors = sortedColors.slice(0, 2).map(([c]) => c);
    const candidates = [];

    for (const card of cards) {
      if (!card.data) continue;

      const cardColors = card.data.colors || [];

      // Card is in a color we're not playing
      if (cardColors.length === 1 && !mainColors.includes(cardColors[0])) {
        const tier = this.getCardTier(card.data.name);
        // Only splash high-tier cards
        if (['S', 'A+', 'A', 'A-'].includes(tier)) {
          candidates.push({
            card,
            tier,
            color: cardColors[0],
            singlePip: this.hasSinglePip(card.data.manaCost, cardColors[0])
          });
        }
      }
    }

    return candidates.sort((a, b) => {
      const tierOrder = ['S', 'A+', 'A', 'A-'];
      return tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier);
    });
  },

  /**
   * Check if mana cost has only single pip of a color
   * @param {string} manaCost
   * @param {string} color
   * @returns {boolean}
   */
  hasSinglePip(manaCost, color) {
    if (!manaCost) return false;
    const regex = new RegExp(`\\{${color}\\}`, 'g');
    const matches = manaCost.match(regex);
    return matches && matches.length === 1;
  },

  /**
   * Analyze mana curve
   * @param {Array} cards
   * @returns {object}
   */
  analyzeManaCurve(cards) {
    const curve = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, '7+': 0 };

    // Only count creatures and non-land permanents for curve
    for (const card of cards) {
      if (!card.data) continue;

      const typeLine = card.data.typeLine?.toLowerCase() || '';
      if (typeLine.includes('land')) continue;

      const cmc = Math.floor(card.data.cmc || 0);
      const key = cmc >= 7 ? '7+' : cmc;
      curve[key] += card.quantity;
    }

    // Calculate deviation from ideal
    const deviations = {};
    for (const [cmc, count] of Object.entries(curve)) {
      const ideal = this.IDEAL_CURVE[cmc] || 0;
      deviations[cmc] = {
        actual: count,
        ideal: ideal,
        diff: count - ideal,
        status: count > ideal * 1.3 ? 'over' : count < ideal * 0.7 ? 'under' : 'ok'
      };
    }

    return {
      curve,
      deviations,
      averageCMC: this.calculateAverageCMC(cards),
      creatureCount: this.countCreatures(cards),
      nonCreatureCount: this.countNonCreatures(cards)
    };
  },

  /**
   * Calculate average CMC
   * @param {Array} cards
   * @returns {number}
   */
  calculateAverageCMC(cards) {
    let totalCMC = 0;
    let totalCards = 0;

    for (const card of cards) {
      if (!card.data) continue;
      const typeLine = card.data.typeLine?.toLowerCase() || '';
      if (typeLine.includes('land')) continue;

      totalCMC += (card.data.cmc || 0) * card.quantity;
      totalCards += card.quantity;
    }

    return totalCards > 0 ? Math.round((totalCMC / totalCards) * 100) / 100 : 0;
  },

  /**
   * Count creatures
   * @param {Array} cards
   * @returns {number}
   */
  countCreatures(cards) {
    return cards.reduce((sum, c) => {
      if (c.data?.typeLine?.toLowerCase().includes('creature')) {
        return sum + c.quantity;
      }
      return sum;
    }, 0);
  },

  /**
   * Count non-creature, non-land cards
   * @param {Array} cards
   * @returns {number}
   */
  countNonCreatures(cards) {
    return cards.reduce((sum, c) => {
      const type = c.data?.typeLine?.toLowerCase() || '';
      if (!type.includes('creature') && !type.includes('land')) {
        return sum + c.quantity;
      }
      return sum;
    }, 0);
  },

  /**
   * Analyze tribal synergies
   * @param {Array} cards
   * @returns {object}
   */
  analyzeTribes(cards) {
    const tribes = {};
    const changelings = [];

    for (const card of cards) {
      if (!card.data) continue;

      const typeLine = card.data.typeLine || '';
      const oracleText = card.data.oracleText?.toLowerCase() || '';

      // Check for changeling
      if (oracleText.includes('changeling') || card.data.keywords?.includes('Changeling')) {
        changelings.push(card);
        continue;
      }

      // Extract creature types
      if (typeLine.includes('—')) {
        const subtypes = typeLine.split('—')[1].trim().split(/\s+/);

        for (const subtype of subtypes) {
          if (this.TRIBAL_TYPES.includes(subtype)) {
            if (!tribes[subtype]) {
              tribes[subtype] = { cards: [], count: 0 };
            }
            tribes[subtype].cards.push(card);
            tribes[subtype].count += card.quantity;
          }
        }
      }
    }

    // Add changeling count to all tribes
    const changelingCount = changelings.reduce((sum, c) => sum + c.quantity, 0);

    // Sort tribes by count
    const sortedTribes = Object.entries(tribes)
      .map(([tribe, data]) => ({
        tribe,
        cards: data.cards,
        count: data.count,
        withChangelings: data.count + changelingCount,
        hasCriticalMass: data.count + changelingCount >= 4
      }))
      .sort((a, b) => b.withChangelings - a.withChangelings);

    return {
      tribes: sortedTribes,
      changelings,
      changelingCount,
      primaryTribe: sortedTribes[0] || null,
      secondaryTribe: sortedTribes[1] || null
    };
  },

  /**
   * Analyze general synergies
   * @param {Array} cards
   * @returns {Array}
   */
  analyzeSynergies(cards) {
    const synergies = [];

    // Flying synergy
    const flyingCards = cards.filter(c =>
      c.data?.keywords?.includes('Flying') ||
      c.data?.oracleText?.toLowerCase().includes('flying')
    );
    if (flyingCards.length >= 3) {
      synergies.push({
        type: 'keyword',
        name: 'Flying',
        cards: flyingCards,
        count: flyingCards.reduce((sum, c) => sum + c.quantity, 0)
      });
    }

    // Death trigger synergy
    const deathTriggers = cards.filter(c =>
      c.data?.oracleText?.toLowerCase().includes('when') &&
      (c.data?.oracleText?.toLowerCase().includes('dies') ||
       c.data?.oracleText?.toLowerCase().includes('leaves the battlefield'))
    );
    const sacrificeOutlets = cards.filter(c =>
      c.data?.oracleText?.toLowerCase().includes('sacrifice')
    );
    if (deathTriggers.length >= 2 && sacrificeOutlets.length >= 1) {
      synergies.push({
        type: 'combo',
        name: 'Death Triggers + Sacrifice',
        cards: [...deathTriggers, ...sacrificeOutlets],
        count: deathTriggers.length + sacrificeOutlets.length
      });
    }

    // ETB synergy
    const etbCards = cards.filter(c =>
      c.data?.oracleText?.toLowerCase().includes('enters the battlefield') ||
      c.data?.oracleText?.toLowerCase().includes('enters under your control')
    );
    const blinkCards = cards.filter(c =>
      c.data?.oracleText?.toLowerCase().includes('exile') &&
      c.data?.oracleText?.toLowerCase().includes('return')
    );
    if (etbCards.length >= 4) {
      synergies.push({
        type: 'mechanic',
        name: 'ETB Effects',
        cards: [...etbCards, ...blinkCards],
        count: etbCards.reduce((sum, c) => sum + c.quantity, 0)
      });
    }

    // +1/+1 counters
    const counterCards = cards.filter(c =>
      c.data?.oracleText?.toLowerCase().includes('+1/+1 counter')
    );
    if (counterCards.length >= 3) {
      synergies.push({
        type: 'mechanic',
        name: '+1/+1 Counters',
        cards: counterCards,
        count: counterCards.reduce((sum, c) => sum + c.quantity, 0)
      });
    }

    // -1/-1 counters (blight)
    const blightCards = cards.filter(c =>
      c.data?.oracleText?.toLowerCase().includes('-1/-1 counter')
    );
    if (blightCards.length >= 2) {
      synergies.push({
        type: 'mechanic',
        name: 'Blight (-1/-1 Counters)',
        cards: blightCards,
        count: blightCards.reduce((sum, c) => sum + c.quantity, 0)
      });
    }

    return synergies.sort((a, b) => b.count - a.count);
  },

  /**
   * Analyze removal spells
   * @param {Array} cards
   * @returns {object}
   */
  analyzeRemoval(cards) {
    const removal = {
      creature: [],
      artifact: [],
      enchantment: [],
      any: [],
      instant: [],
      sorcery: []
    };

    const removalKeywords = [
      'destroy', 'exile', 'deal.*damage', 'gets -', 'return.*to.*hand',
      'put.*into.*graveyard', 'sacrifice', 'fight'
    ];

    for (const card of cards) {
      if (!card.data) continue;

      const text = card.data.oracleText?.toLowerCase() || '';
      const typeLine = card.data.typeLine?.toLowerCase() || '';

      // Check if it's removal
      const isRemoval = removalKeywords.some(kw => new RegExp(kw).test(text));
      if (!isRemoval) continue;

      // Categorize by target
      if (text.includes('creature')) {
        removal.creature.push(card);
      }
      if (text.includes('artifact')) {
        removal.artifact.push(card);
      }
      if (text.includes('enchantment')) {
        removal.enchantment.push(card);
      }
      if (text.includes('permanent') || text.includes('target nonland')) {
        removal.any.push(card);
      }

      // Categorize by speed
      if (typeLine.includes('instant')) {
        removal.instant.push(card);
      } else if (typeLine.includes('sorcery')) {
        removal.sorcery.push(card);
      }
    }

    const totalRemoval = new Set([
      ...removal.creature,
      ...removal.artifact,
      ...removal.enchantment,
      ...removal.any
    ]).size;

    return {
      ...removal,
      total: totalRemoval,
      hasEnoughRemoval: totalRemoval >= 3,
      instantSpeed: removal.instant.length,
      sorcerySpeed: removal.sorcery.length
    };
  },

  /**
   * Analyze set mechanics
   * @param {Array} cards
   * @returns {object}
   */
  analyzeMechanics(cards) {
    const mechanics = {};

    for (const mechanic of this.SET_MECHANICS) {
      const matchingCards = cards.filter(c => {
        const text = c.data?.oracleText?.toLowerCase() || '';
        const keywords = c.data?.keywords?.map(k => k.toLowerCase()) || [];
        return text.includes(mechanic) || keywords.includes(mechanic);
      });

      if (matchingCards.length > 0) {
        mechanics[mechanic] = {
          cards: matchingCards,
          count: matchingCards.reduce((sum, c) => sum + c.quantity, 0)
        };
      }
    }

    return mechanics;
  },

  /**
   * Analyze keywords
   * @param {Array} cards
   * @returns {object}
   */
  analyzeKeywords(cards) {
    const keywords = {};

    for (const keyword of this.KEYWORDS) {
      const matchingCards = cards.filter(c => {
        const cardKeywords = c.data?.keywords?.map(k => k.toLowerCase()) || [];
        return cardKeywords.includes(keyword);
      });

      if (matchingCards.length > 0) {
        keywords[keyword] = {
          cards: matchingCards,
          count: matchingCards.reduce((sum, c) => sum + c.quantity, 0)
        };
      }
    }

    return keywords;
  },

  /**
   * Get card tier
   * @param {string} cardName
   * @returns {string}
   */
  getCardTier(cardName) {
    const name = cardName?.toLowerCase().trim();
    return this.TIER_LIST[name] || 'B'; // Default to B tier
  },

  /**
   * Rank top cards in pool
   * @param {Array} cards
   * @returns {Array}
   */
  rankTopCards(cards) {
    const tierOrder = ['S', 'A+', 'A', 'A-', 'B+', 'B', 'C', 'F'];

    return cards
      .map(card => ({
        ...card,
        tier: this.getCardTier(card.data?.name)
      }))
      .sort((a, b) => {
        const aIndex = tierOrder.indexOf(a.tier);
        const bIndex = tierOrder.indexOf(b.tier);
        if (aIndex !== bIndex) return aIndex - bIndex;
        // Secondary sort by CMC
        return (a.data?.cmc || 0) - (b.data?.cmc || 0);
      })
      .slice(0, 10);
  },

  /**
   * Generate build recommendations
   * @param {Array} cards
   * @returns {Array}
   */
  generateRecommendations(cards) {
    const recommendations = [];
    const colors = this.analyzeColors(cards);
    const tribes = this.analyzeTribes(cards);
    const curve = this.analyzeManaCurve(cards);
    const removal = this.analyzeRemoval(cards);

    // Color recommendations
    if (colors.primary && colors.secondary) {
      recommendations.push({
        type: 'colors',
        priority: 'high',
        message: `Build ${colors.distribution[colors.primary].name}/${colors.distribution[colors.secondary].name} (${colors.primary}${colors.secondary})`
      });
    }

    // Tribal recommendations
    if (tribes.primaryTribe?.hasCriticalMass) {
      recommendations.push({
        type: 'tribal',
        priority: 'high',
        message: `Strong ${tribes.primaryTribe.tribe} tribal support (${tribes.primaryTribe.withChangelings} cards including changelings)`
      });
    }

    // Curve issues
    if (curve.deviations[2]?.status === 'under') {
      recommendations.push({
        type: 'curve',
        priority: 'medium',
        message: `Low on 2-drops (${curve.curve[2]} cards) - prioritize early plays`
      });
    }

    if (curve.averageCMC > 3.5) {
      recommendations.push({
        type: 'curve',
        priority: 'medium',
        message: `High average CMC (${curve.averageCMC}) - consider cutting expensive cards`
      });
    }

    // Removal
    if (!removal.hasEnoughRemoval) {
      recommendations.push({
        type: 'removal',
        priority: 'high',
        message: `Only ${removal.total} removal spells - look for more interaction`
      });
    }

    // Splash candidates
    if (colors.splashCandidates.length > 0) {
      const splash = colors.splashCandidates[0];
      if (splash.singlePip) {
        recommendations.push({
          type: 'splash',
          priority: 'low',
          message: `Consider splashing ${splash.card.data.name} (${splash.tier} tier, easy to cast)`
        });
      }
    }

    return recommendations;
  },

  /**
   * Get cards grouped by color for display
   * @param {Array} cards
   * @returns {object}
   */
  groupByColor(cards) {
    const groups = {
      W: [], U: [], B: [], R: [], G: [],
      multi: [], colorless: [], land: []
    };

    for (const card of cards) {
      if (!card.data) continue;

      const typeLine = card.data.typeLine?.toLowerCase() || '';
      const colors = card.data.colors || [];

      if (typeLine.includes('land')) {
        groups.land.push(card);
      } else if (colors.length === 0) {
        groups.colorless.push(card);
      } else if (colors.length > 1) {
        groups.multi.push(card);
      } else {
        groups[colors[0]].push(card);
      }
    }

    return groups;
  },

  /**
   * Sort cards by specified criteria
   * @param {Array} cards
   * @param {'tier' | 'color' | 'cmc' | 'type' | 'name'} sortBy
   * @returns {Array}
   */
  sortCards(cards, sortBy) {
    const tierOrder = ['S', 'A+', 'A', 'A-', 'B+', 'B', 'C', 'F'];
    const colorOrder = ['W', 'U', 'B', 'R', 'G'];

    return [...cards].sort((a, b) => {
      switch (sortBy) {
        case 'tier': {
          const aTier = this.getCardTier(a.data?.name);
          const bTier = this.getCardTier(b.data?.name);
          return tierOrder.indexOf(aTier) - tierOrder.indexOf(bTier);
        }
        case 'color': {
          const aColor = a.data?.colors?.[0] || 'Z';
          const bColor = b.data?.colors?.[0] || 'Z';
          const aIndex = colorOrder.indexOf(aColor);
          const bIndex = colorOrder.indexOf(bColor);
          return (aIndex === -1 ? 99 : aIndex) - (bIndex === -1 ? 99 : bIndex);
        }
        case 'cmc':
          return (a.data?.cmc || 0) - (b.data?.cmc || 0);
        case 'type': {
          const aType = a.data?.typeLine || '';
          const bType = b.data?.typeLine || '';
          return aType.localeCompare(bType);
        }
        case 'name':
        default:
          return (a.data?.name || '').localeCompare(b.data?.name || '');
      }
    });
  }
};

// Export for module usage
if (typeof module !== 'undefined' && module.exports) {
  module.exports = PoolAnalyzer;
}
