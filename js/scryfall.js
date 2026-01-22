/**
 * Scryfall API Integration
 * Handles card data fetching with rate limiting and caching
 */

const ScryfallAPI = {
  BASE_URL: 'https://api.scryfall.com',
  RATE_LIMIT_MS: 75,  // Scryfall asks for 50-100ms between requests
  CACHE_TTL: 24 * 60 * 60 * 1000, // 24 hours in milliseconds
  CACHE_KEY_PREFIX: 'scryfall_cache_',

  lastRequestTime: 0,
  requestQueue: [],
  isProcessingQueue: false,

  /**
   * Get cached card data
   * @param {string} key - Cache key
   * @returns {object | null}
   */
  getFromCache(key) {
    try {
      const cached = localStorage.getItem(this.CACHE_KEY_PREFIX + key);
      if (!cached) return null;

      const { data, timestamp } = JSON.parse(cached);
      if (Date.now() - timestamp > this.CACHE_TTL) {
        localStorage.removeItem(this.CACHE_KEY_PREFIX + key);
        return null;
      }
      return data;
    } catch {
      return null;
    }
  },

  /**
   * Save card data to cache
   * @param {string} key - Cache key
   * @param {object} data - Data to cache
   */
  saveToCache(key, data) {
    try {
      localStorage.setItem(this.CACHE_KEY_PREFIX + key, JSON.stringify({
        data,
        timestamp: Date.now()
      }));
    } catch (e) {
      // Cache full or unavailable, clear old entries
      this.clearOldCache();
    }
  },

  /**
   * Clear expired cache entries
   */
  clearOldCache() {
    try {
      const keys = Object.keys(localStorage).filter(k => k.startsWith(this.CACHE_KEY_PREFIX));
      for (const key of keys) {
        try {
          const { timestamp } = JSON.parse(localStorage.getItem(key));
          if (Date.now() - timestamp > this.CACHE_TTL) {
            localStorage.removeItem(key);
          }
        } catch {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore errors
    }
  },

  /**
   * Wait for rate limit
   */
  async waitForRateLimit() {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    if (timeSinceLastRequest < this.RATE_LIMIT_MS) {
      await new Promise(resolve => setTimeout(resolve, this.RATE_LIMIT_MS - timeSinceLastRequest));
    }
    this.lastRequestTime = Date.now();
  },

  /**
   * Make a rate-limited API request
   * @param {string} endpoint
   * @returns {Promise<object>}
   */
  async fetchAPI(endpoint) {
    await this.waitForRateLimit();

    const response = await fetch(`${this.BASE_URL}${endpoint}`, {
      headers: {
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      if (response.status === 404) {
        return null;
      }
      throw new Error(`Scryfall API error: ${response.status}`);
    }

    return response.json();
  },

  /**
   * Fetch a single card by name
   * @param {string} name - Card name
   * @param {string} [set] - Optional set code
   * @returns {Promise<object | null>}
   */
  async fetchCard(name, set = null) {
    const cacheKey = `card_${name.toLowerCase()}_${set || 'any'}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    try {
      // Try exact match with set first
      let endpoint = `/cards/named?exact=${encodeURIComponent(name)}`;
      if (set) {
        endpoint += `&set=${encodeURIComponent(set)}`;
      }

      let card = await this.fetchAPI(endpoint);

      // If not found with set, try without
      if (!card && set) {
        endpoint = `/cards/named?exact=${encodeURIComponent(name)}`;
        card = await this.fetchAPI(endpoint);
      }

      // If still not found, try fuzzy search
      if (!card) {
        endpoint = `/cards/named?fuzzy=${encodeURIComponent(name)}`;
        card = await this.fetchAPI(endpoint);
      }

      if (card) {
        const normalizedCard = this.normalizeCard(card);
        this.saveToCache(cacheKey, normalizedCard);
        return normalizedCard;
      }

      return null;
    } catch (error) {
      console.error(`Error fetching card "${name}":`, error);
      return null;
    }
  },

  /**
   * Fetch multiple cards with progress callback
   * @param {Array<{name: string, quantity: number, set?: string}>} cards
   * @param {function} [onProgress] - Progress callback (current, total)
   * @returns {Promise<Array>}
   */
  async fetchCards(cards, onProgress = null) {
    const results = [];
    const total = cards.length;

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const cardData = await this.fetchCard(card.name, card.set);

      results.push({
        ...card,
        data: cardData
      });

      if (onProgress) {
        onProgress(i + 1, total);
      }
    }

    return results;
  },

  /**
   * Normalize card data to a consistent format
   * @param {object} card - Raw Scryfall card data
   * @returns {object}
   */
  normalizeCard(card) {
    // Handle double-faced cards
    const frontFace = card.card_faces?.[0] || card;
    const imageUris = card.image_uris || frontFace.image_uris || {};

    return {
      id: card.id,
      name: card.name,
      manaCost: frontFace.mana_cost || card.mana_cost || '',
      cmc: card.cmc || 0,
      typeLine: frontFace.type_line || card.type_line || '',
      oracleText: frontFace.oracle_text || card.oracle_text || '',
      power: frontFace.power || card.power,
      toughness: frontFace.toughness || card.toughness,
      colors: card.colors || frontFace.colors || [],
      colorIdentity: card.color_identity || [],
      keywords: card.keywords || [],
      rarity: card.rarity,
      set: card.set,
      setName: card.set_name,
      collectorNumber: card.collector_number,
      imageUrl: imageUris.normal || imageUris.large || imageUris.small,
      imageUrlSmall: imageUris.small || imageUris.normal,
      imageUrlLarge: imageUris.large || imageUris.normal || imageUris.png,
      artCropUrl: imageUris.art_crop,
      scryfallUrl: card.scryfall_uri,
      prices: card.prices,
      legalities: card.legalities,
      isDoubleFaced: !!card.card_faces,
      layout: card.layout
    };
  },

  /**
   * Get the image URL for a card
   * @param {object} card - Normalized card data
   * @param {'small' | 'normal' | 'large'} size
   * @returns {string}
   */
  getImageUrl(card, size = 'normal') {
    if (!card?.data) return '';

    switch (size) {
      case 'small':
        return card.data.imageUrlSmall || card.data.imageUrl || '';
      case 'large':
        return card.data.imageUrlLarge || card.data.imageUrl || '';
      default:
        return card.data.imageUrl || '';
    }
  },

  /**
   * Parse mana cost string into color symbols
   * @param {string} manaCost - Mana cost string like "{2}{U}{B}"
   * @returns {Array<string>}
   */
  parseManaCost(manaCost) {
    if (!manaCost) return [];
    const symbols = manaCost.match(/\{[^}]+\}/g) || [];
    return symbols.map(s => s.replace(/[{}]/g, ''));
  },

  /**
   * Get color from mana cost
   * @param {string} manaCost
   * @returns {Array<string>}
   */
  getColorsFromManaCost(manaCost) {
    const symbols = this.parseManaCost(manaCost);
    const colors = new Set();

    for (const symbol of symbols) {
      if (symbol === 'W') colors.add('W');
      else if (symbol === 'U') colors.add('U');
      else if (symbol === 'B') colors.add('B');
      else if (symbol === 'R') colors.add('R');
      else if (symbol === 'G') colors.add('G');
      // Handle hybrid mana
      else if (symbol.includes('/')) {
        const parts = symbol.split('/');
        for (const part of parts) {
          if (['W', 'U', 'B', 'R', 'G'].includes(part)) {
            colors.add(part);
          }
        }
      }
    }

    return Array.from(colors);
  },

  /**
   * Extract creature types from type line
   * @param {string} typeLine
   * @returns {Array<string>}
   */
  getCreatureTypes(typeLine) {
    if (!typeLine || !typeLine.includes('Creature')) return [];

    // Split on em-dash to get subtypes
    const parts = typeLine.split('—');
    if (parts.length < 2) return [];

    const subtypes = parts[1].trim().split(/\s+/);
    return subtypes.filter(t => t.length > 0);
  },

  /**
   * Check if a card is a specific type
   * @param {object} cardData - Normalized card data
   * @param {string} type - Type to check (e.g., 'Creature', 'Instant')
   * @returns {boolean}
   */
  isType(cardData, type) {
    return cardData?.typeLine?.toLowerCase().includes(type.toLowerCase()) || false;
  },

  /**
   * Search cards by query
   * @param {string} query - Search query
   * @returns {Promise<Array>}
   */
  async search(query) {
    const cacheKey = `search_${query}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    try {
      const endpoint = `/cards/search?q=${encodeURIComponent(query)}`;
      const response = await this.fetchAPI(endpoint);

      if (response?.data) {
        const cards = response.data.map(c => this.normalizeCard(c));
        this.saveToCache(cacheKey, cards);
        return cards;
      }

      return [];
    } catch (error) {
      console.error('Search error:', error);
      return [];
    }
  },

  /**
   * Get all cards from a set
   * @param {string} setCode
   * @returns {Promise<Array>}
   */
  async getSet(setCode) {
    const cacheKey = `set_${setCode}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    try {
      const cards = [];
      let hasMore = true;
      let page = 1;

      while (hasMore) {
        const endpoint = `/cards/search?q=set:${setCode}&page=${page}`;
        const response = await this.fetchAPI(endpoint);

        if (response?.data) {
          cards.push(...response.data.map(c => this.normalizeCard(c)));
          hasMore = response.has_more;
          page++;
        } else {
          hasMore = false;
        }
      }

      if (cards.length > 0) {
        this.saveToCache(cacheKey, cards);
      }

      return cards;
    } catch (error) {
      console.error('Error fetching set:', error);
      return [];
    }
  }
};

// Export for module usage
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ScryfallAPI;
}
