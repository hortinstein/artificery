/**
 * MTG Deck List Parser
 * Supports MTGO, Arena, and simple formats
 */

const DeckParser = {
  /**
   * Parse a deck list string into an array of card objects
   * @param {string} input - Raw deck list text
   * @returns {Array<{name: string, quantity: number, set?: string, collectorNumber?: string}>}
   */
  parse(input) {
    if (!input || typeof input !== 'string') {
      return [];
    }

    const lines = input
      .split('\n')
      .map(line => line.trim())
      .filter(line => line && !this.isIgnoredLine(line));

    const cards = [];
    const cardMap = new Map();

    for (const line of lines) {
      const parsed = this.parseLine(line);
      if (parsed) {
        const key = parsed.name.toLowerCase();
        if (cardMap.has(key)) {
          cardMap.get(key).quantity += parsed.quantity;
        } else {
          cardMap.set(key, parsed);
          cards.push(parsed);
        }
      }
    }

    return cards;
  },

  /**
   * Check if a line should be ignored (comments, headers, empty)
   * @param {string} line
   * @returns {boolean}
   */
  isIgnoredLine(line) {
    const ignoredPatterns = [
      /^\/\//,           // Comments
      /^#/,              // Hash comments
      /^deck$/i,         // "Deck" header
      /^sideboard$/i,    // "Sideboard" header
      /^companion$/i,    // "Companion" header
      /^commander$/i,    // "Commander" header
      /^maybeboard$/i,   // "Maybeboard" header
      /^\s*$/,           // Empty lines
    ];

    return ignoredPatterns.some(pattern => pattern.test(line));
  },

  /**
   * Parse a single line into a card object
   * @param {string} line
   * @returns {{name: string, quantity: number, set?: string, collectorNumber?: string} | null}
   */
  parseLine(line) {
    // Try each format in order of specificity

    // Arena format: "1 Card Name (SET) 123" or "1x Card Name (SET) 123"
    const arenaMatch = line.match(/^(\d+)x?\s+(.+?)\s+\(([A-Z0-9]+)\)\s*(\d+)?$/i);
    if (arenaMatch) {
      return {
        quantity: parseInt(arenaMatch[1], 10),
        name: this.cleanCardName(arenaMatch[2]),
        set: arenaMatch[3].toLowerCase(),
        collectorNumber: arenaMatch[4] || undefined
      };
    }

    // MTGO format: "1 Card Name" or "1x Card Name"
    const mtgoMatch = line.match(/^(\d+)x?\s+(.+)$/i);
    if (mtgoMatch) {
      return {
        quantity: parseInt(mtgoMatch[1], 10),
        name: this.cleanCardName(mtgoMatch[2])
      };
    }

    // Simple format: just card name (assume quantity 1)
    const simpleName = this.cleanCardName(line);
    if (simpleName && !simpleName.match(/^\d+$/)) {
      return {
        quantity: 1,
        name: simpleName
      };
    }

    return null;
  },

  /**
   * Clean up card name
   * @param {string} name
   * @returns {string}
   */
  cleanCardName(name) {
    return name
      .trim()
      // Remove trailing set/number in parentheses that wasn't caught by Arena format
      .replace(/\s*\([A-Z0-9]+\)\s*\d*$/i, '')
      // Remove collector number at end
      .replace(/\s+\d+$/, '')
      // Clean up extra whitespace
      .replace(/\s+/g, ' ')
      .trim();
  },

  /**
   * Detect the format of a deck list
   * @param {string} input
   * @returns {'arena' | 'mtgo' | 'simple' | 'unknown'}
   */
  detectFormat(input) {
    const lines = input.split('\n').filter(l => l.trim());

    let arenaCount = 0;
    let mtgoCount = 0;
    let simpleCount = 0;

    for (const line of lines.slice(0, 10)) {
      if (/^\d+x?\s+.+\s+\([A-Z0-9]+\)/i.test(line)) {
        arenaCount++;
      } else if (/^\d+x?\s+.+$/i.test(line)) {
        mtgoCount++;
      } else if (line.trim() && !this.isIgnoredLine(line)) {
        simpleCount++;
      }
    }

    if (arenaCount > mtgoCount && arenaCount > simpleCount) {
      return 'arena';
    }
    if (mtgoCount > simpleCount) {
      return 'mtgo';
    }
    if (simpleCount > 0) {
      return 'simple';
    }
    return 'unknown';
  },

  /**
   * Validate a parsed deck list
   * @param {Array} cards
   * @returns {{valid: boolean, errors: string[], warnings: string[]}}
   */
  validate(cards) {
    const errors = [];
    const warnings = [];

    if (!cards || cards.length === 0) {
      errors.push('No cards found in deck list');
      return { valid: false, errors, warnings };
    }

    const totalCards = cards.reduce((sum, c) => sum + c.quantity, 0);

    if (totalCards < 40) {
      warnings.push(`Pool has ${totalCards} cards. Limited pools typically have 40+ cards.`);
    }

    if (totalCards > 100) {
      warnings.push(`Pool has ${totalCards} cards. This seems unusually large.`);
    }

    // Check for potential parsing issues
    for (const card of cards) {
      if (card.name.length < 2) {
        warnings.push(`Card name "${card.name}" seems too short`);
      }
      if (card.quantity > 10) {
        warnings.push(`${card.name} has quantity ${card.quantity}, which is unusual`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  },

  /**
   * Parse deck list from a file
   * @param {File} file
   * @returns {Promise<Array>}
   */
  async parseFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e) => {
        try {
          const content = e.target.result;
          const cards = this.parse(content);
          resolve(cards);
        } catch (err) {
          reject(new Error(`Failed to parse file: ${err.message}`));
        }
      };

      reader.onerror = () => {
        reject(new Error('Failed to read file'));
      };

      reader.readAsText(file);
    });
  },

  /**
   * Convert parsed cards back to a formatted string
   * @param {Array} cards
   * @param {'arena' | 'mtgo' | 'simple'} format
   * @returns {string}
   */
  stringify(cards, format = 'mtgo') {
    return cards.map(card => {
      switch (format) {
        case 'arena':
          const setStr = card.set ? ` (${card.set.toUpperCase()})` : '';
          const numStr = card.collectorNumber ? ` ${card.collectorNumber}` : '';
          return `${card.quantity} ${card.name}${setStr}${numStr}`;
        case 'simple':
          return card.quantity === 1
            ? card.name
            : `${card.quantity} ${card.name}`;
        case 'mtgo':
        default:
          return `${card.quantity} ${card.name}`;
      }
    }).join('\n');
  }
};

// Export for module usage
if (typeof module !== 'undefined' && module.exports) {
  module.exports = DeckParser;
}
