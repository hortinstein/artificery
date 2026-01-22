/**
 * MTG Pool Analyzer - Main Application
 * Orchestrates UI, parsing, fetching, and analysis
 */

const App = {
  // Configuration
  WORKER_URL: '', // Set this to your Cloudflare Worker URL for AI recommendations

  // State
  state: {
    cards: [],
    analysis: null,
    currentSet: 'ecl',
    sortBy: 'tier',
    isLoading: false,
    highlightedSynergy: null
  },

  // DOM Elements cache
  elements: {},

  /**
   * Initialize the application
   */
  async init() {
    this.cacheElements();
    this.bindEvents();
    await this.loadSets();
    this.setupDragDrop();

    console.log('MTG Pool Analyzer initialized');
  },

  /**
   * Cache DOM elements for performance
   */
  cacheElements() {
    this.elements = {
      setSelect: document.getElementById('set-select'),
      dropZone: document.getElementById('drop-zone'),
      deckInput: document.getElementById('deck-input'),
      analyzeBtn: document.getElementById('analyze-btn'),
      clearBtn: document.getElementById('clear-btn'),
      resultsSection: document.getElementById('results-section'),
      cardGrid: document.getElementById('card-grid'),
      sortButtons: document.querySelectorAll('.sort-btn'),
      topCardsList: document.getElementById('top-cards-list'),
      colorPie: document.getElementById('color-pie'),
      colorLegend: document.getElementById('color-legend'),
      synergyList: document.getElementById('synergy-list'),
      manaCurve: document.getElementById('mana-curve'),
      aiRecommendations: document.getElementById('ai-recommendations'),
      getAiBtn: document.getElementById('get-ai-btn'),
      cardPreview: document.getElementById('card-preview'),
      loadingOverlay: document.getElementById('loading-overlay'),
      loadingProgress: document.getElementById('loading-progress')
    };
  },

  /**
   * Bind event listeners
   */
  bindEvents() {
    // Analyze button
    this.elements.analyzeBtn?.addEventListener('click', () => this.analyzePool());

    // Clear button
    this.elements.clearBtn?.addEventListener('click', () => this.clearAll());

    // Set selector
    this.elements.setSelect?.addEventListener('change', (e) => {
      this.state.currentSet = e.target.value;
    });

    // Sort buttons
    this.elements.sortButtons.forEach(btn => {
      btn.addEventListener('click', (e) => this.handleSort(e.target.dataset.sort));
    });

    // AI recommendations
    this.elements.getAiBtn?.addEventListener('click', () => this.fetchAIRecommendations());

    // Deck input auto-resize
    this.elements.deckInput?.addEventListener('input', () => {
      this.autoResizeTextarea(this.elements.deckInput);
    });

    // Card preview on hover
    document.addEventListener('mousemove', (e) => this.handleCardPreview(e));
  },

  /**
   * Setup drag and drop functionality
   */
  setupDragDrop() {
    const dropZone = this.elements.dropZone;
    if (!dropZone) return;

    ['dragenter', 'dragover'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
      });
    });

    dropZone.addEventListener('drop', async (e) => {
      const file = e.dataTransfer.files[0];
      if (file) {
        try {
          const cards = await DeckParser.parseFile(file);
          this.elements.deckInput.value = DeckParser.stringify(cards, 'mtgo');
          this.autoResizeTextarea(this.elements.deckInput);
        } catch (err) {
          this.showError('Failed to parse file: ' + err.message);
        }
      }
    });

    // Also handle click to focus textarea
    dropZone.addEventListener('click', () => {
      this.elements.deckInput?.focus();
    });
  },

  /**
   * Load available sets
   */
  async loadSets() {
    try {
      const response = await fetch('data/sets.json');
      const data = await response.json();

      if (this.elements.setSelect) {
        this.elements.setSelect.innerHTML = data.sets.map(set =>
          `<option value="${set.code}" ${set.code === data.defaultSet ? 'selected' : ''}>
            ${set.fullName}
          </option>`
        ).join('');

        this.state.currentSet = data.defaultSet;
      }
    } catch (err) {
      console.error('Failed to load sets:', err);
    }
  },

  /**
   * Main analysis flow
   */
  async analyzePool() {
    const input = this.elements.deckInput?.value;
    if (!input?.trim()) {
      this.showError('Please enter a deck list');
      return;
    }

    this.setLoading(true);

    try {
      // Parse deck list
      const parsedCards = DeckParser.parse(input);
      const validation = DeckParser.validate(parsedCards);

      if (!validation.valid) {
        this.showError(validation.errors.join('\n'));
        return;
      }

      if (validation.warnings.length > 0) {
        console.warn('Parsing warnings:', validation.warnings);
      }

      // Fetch card data from Scryfall
      this.updateProgress(0, parsedCards.length);
      const cards = await ScryfallAPI.fetchCards(
        parsedCards,
        (current, total) => this.updateProgress(current, total)
      );

      // Filter out cards that couldn't be found
      const foundCards = cards.filter(c => c.data);
      const notFound = cards.filter(c => !c.data);

      if (notFound.length > 0) {
        console.warn('Cards not found:', notFound.map(c => c.name));
      }

      this.state.cards = foundCards;

      // Run analysis
      this.state.analysis = PoolAnalyzer.analyze(foundCards);

      // Render results
      this.renderResults();
      this.elements.resultsSection?.classList.add('visible');

    } catch (err) {
      console.error('Analysis error:', err);
      this.showError('Analysis failed: ' + err.message);
    } finally {
      this.setLoading(false);
    }
  },

  /**
   * Render all results
   */
  renderResults() {
    this.renderCardGrid();
    this.renderTopCards();
    this.renderColorDistribution();
    this.renderSynergies();
    this.renderManaCurve();
    this.renderRecommendations();
  },

  /**
   * Render card grid
   */
  renderCardGrid() {
    if (!this.elements.cardGrid) return;

    const sortedCards = PoolAnalyzer.sortCards(this.state.cards, this.state.sortBy);

    this.elements.cardGrid.innerHTML = sortedCards.map(card => {
      const tier = PoolAnalyzer.getCardTier(card.data?.name);
      const tierClass = this.getTierClass(tier);
      const imageUrl = ScryfallAPI.getImageUrl(card, 'normal');

      return `
        <div class="card-item"
             data-card-name="${this.escapeHtml(card.data?.name || card.name)}"
             data-image-url="${imageUrl}">
          <img class="card-image"
               src="${imageUrl}"
               alt="${this.escapeHtml(card.data?.name || card.name)}"
               loading="lazy"
               onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 488 680%22><rect fill=%22%231a1a2e%22 width=%22488%22 height=%22680%22/><text x=%22244%22 y=%22340%22 fill=%22%238b8b9e%22 text-anchor=%22middle%22>Card not found</text></svg>'">
          <span class="tier-badge ${tierClass}">${tier}</span>
          ${card.quantity > 1 ? `<span class="card-quantity">x${card.quantity}</span>` : ''}
        </div>
      `;
    }).join('');

    // Add highlight listeners
    this.elements.cardGrid.querySelectorAll('.card-item').forEach(item => {
      item.addEventListener('mouseenter', (e) => this.showCardPreview(e, item));
      item.addEventListener('mouseleave', () => this.hideCardPreview());
    });
  },

  /**
   * Render top cards list
   */
  renderTopCards() {
    if (!this.elements.topCardsList || !this.state.analysis) return;

    const topCards = this.state.analysis.topCards;

    this.elements.topCardsList.innerHTML = topCards.map(card => `
      <li>
        <span class="card-name">${this.escapeHtml(card.data?.name || card.name)}</span>
        <span class="tier-badge ${this.getTierClass(card.tier)}">${card.tier}</span>
      </li>
    `).join('');
  },

  /**
   * Render color distribution pie chart
   */
  renderColorDistribution() {
    if (!this.elements.colorPie || !this.state.analysis) return;

    const colors = this.state.analysis.colorDistribution;
    const colorValues = {
      W: '#f9faf4',
      U: '#0e68ab',
      B: '#150b00',
      R: '#d3202a',
      G: '#00733e',
      C: '#ccc2c0',
      multi: '#c9a85d'
    };

    // Create conic gradient for pie chart
    const distribution = colors.distribution;
    const entries = Object.entries(distribution)
      .filter(([_, data]) => data.count > 0)
      .sort((a, b) => b[1].count - a[1].count);

    let gradient = '';
    let currentAngle = 0;

    entries.forEach(([color, data], index) => {
      const angle = (data.percentage / 100) * 360;
      const colorHex = colorValues[color] || '#666';
      gradient += `${colorHex} ${currentAngle}deg ${currentAngle + angle}deg${index < entries.length - 1 ? ',' : ''}`;
      currentAngle += angle;
    });

    this.elements.colorPie.style.background = `conic-gradient(${gradient})`;

    // Render legend
    if (this.elements.colorLegend) {
      this.elements.colorLegend.innerHTML = entries.map(([color, data]) => `
        <div class="color-legend-item">
          <span class="color-dot ${color.toLowerCase()}"></span>
          <span>${data.name}: ${data.count} (${data.percentage}%)</span>
        </div>
      `).join('');
    }
  },

  /**
   * Render synergies
   */
  renderSynergies() {
    if (!this.elements.synergyList || !this.state.analysis) return;

    const { tribalGroups, synergies, keywords } = this.state.analysis;

    let html = '';

    // Tribal synergies
    tribalGroups.tribes.slice(0, 5).forEach(tribe => {
      if (tribe.count >= 2) {
        html += `
          <span class="synergy-tag ${tribe.hasCriticalMass ? 'active' : ''}"
                data-synergy-type="tribal"
                data-synergy-value="${tribe.tribe}">
            ${tribe.tribe}
            <span class="synergy-count">${tribe.withChangelings}</span>
          </span>
        `;
      }
    });

    // Mechanic synergies
    synergies.forEach(synergy => {
      html += `
        <span class="synergy-tag"
              data-synergy-type="${synergy.type}"
              data-synergy-value="${synergy.name}">
          ${synergy.name}
          <span class="synergy-count">${synergy.count}</span>
        </span>
      `;
    });

    // Keyword synergies
    Object.entries(keywords).forEach(([keyword, data]) => {
      if (data.count >= 3) {
        html += `
          <span class="synergy-tag"
                data-synergy-type="keyword"
                data-synergy-value="${keyword}">
            ${keyword}
            <span class="synergy-count">${data.count}</span>
          </span>
        `;
      }
    });

    this.elements.synergyList.innerHTML = html;

    // Add click handlers for highlighting
    this.elements.synergyList.querySelectorAll('.synergy-tag').forEach(tag => {
      tag.addEventListener('click', () => this.toggleSynergyHighlight(tag));
    });
  },

  /**
   * Render mana curve chart
   */
  renderManaCurve() {
    if (!this.elements.manaCurve || !this.state.analysis) return;

    const { curve, deviations } = this.state.analysis.manaCurve;
    const maxCount = Math.max(...Object.values(curve), 8);

    const cmcLabels = ['0', '1', '2', '3', '4', '5', '6', '7+'];

    this.elements.manaCurve.innerHTML = cmcLabels.map(cmc => {
      const count = curve[cmc] || 0;
      const deviation = deviations[cmc];
      const heightPercent = maxCount > 0 ? (count / maxCount) * 100 : 0;
      const idealHeightPercent = deviation ? (deviation.ideal / maxCount) * 100 : 0;
      const statusClass = deviation?.status === 'over' ? 'over-ideal' :
                          deviation?.status === 'under' ? 'under-ideal' : '';

      return `
        <div class="curve-bar-container">
          <div class="curve-bar ${statusClass}" style="height: ${heightPercent}%">
            ${idealHeightPercent > 0 ? `<div class="curve-ideal" style="bottom: ${idealHeightPercent}%"></div>` : ''}
          </div>
          <span class="curve-label">${cmc}</span>
          <span class="curve-count">${count}</span>
        </div>
      `;
    }).join('');
  },

  /**
   * Render basic recommendations (before AI)
   */
  renderRecommendations() {
    if (!this.elements.aiRecommendations || !this.state.analysis) return;

    const recs = this.state.analysis.recommendations;

    if (recs.length === 0) {
      this.elements.aiRecommendations.innerHTML = '<p class="placeholder">Click "Get AI Analysis" for detailed recommendations</p>';
      return;
    }

    this.elements.aiRecommendations.innerHTML = `
      <div class="recommendations-list">
        ${recs.map(rec => `
          <p><strong>${rec.type}:</strong> ${rec.message}</p>
        `).join('')}
      </div>
      <p class="placeholder" style="margin-top: 1rem;">Click "Get AI Analysis" for more detailed build advice</p>
    `;
  },

  /**
   * Fetch AI recommendations from Cloudflare Worker
   */
  async fetchAIRecommendations() {
    if (!this.WORKER_URL) {
      this.elements.aiRecommendations.innerHTML = `
        <p class="placeholder">AI recommendations require a Cloudflare Worker setup.</p>
        <p class="placeholder">See README.md for configuration instructions.</p>
      `;
      return;
    }

    this.elements.aiRecommendations.classList.add('loading');
    this.elements.aiRecommendations.innerHTML = '<div class="spinner"></div>';

    try {
      const response = await fetch(this.WORKER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          cards: this.state.cards.map(c => ({
            name: c.data?.name,
            quantity: c.quantity,
            colors: c.data?.colors,
            cmc: c.data?.cmc,
            typeLine: c.data?.typeLine,
            tier: PoolAnalyzer.getCardTier(c.data?.name)
          })),
          analysis: {
            colorDistribution: this.state.analysis.colorDistribution,
            tribalGroups: this.state.analysis.tribalGroups,
            manaCurve: this.state.analysis.manaCurve,
            removal: this.state.analysis.removal
          },
          set: this.state.currentSet
        })
      });

      if (!response.ok) {
        throw new Error('AI service unavailable');
      }

      const data = await response.json();
      this.elements.aiRecommendations.innerHTML = `<p>${this.escapeHtml(data.recommendation)}</p>`;

    } catch (err) {
      console.error('AI recommendation error:', err);
      this.elements.aiRecommendations.innerHTML = `
        <p class="placeholder">Failed to get AI recommendations. Please try again later.</p>
      `;
    } finally {
      this.elements.aiRecommendations.classList.remove('loading');
    }
  },

  /**
   * Handle sort button click
   * @param {string} sortBy
   */
  handleSort(sortBy) {
    this.state.sortBy = sortBy;

    // Update active button
    this.elements.sortButtons.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.sort === sortBy);
    });

    // Re-render grid
    this.renderCardGrid();
  },

  /**
   * Toggle synergy highlight
   * @param {HTMLElement} tag
   */
  toggleSynergyHighlight(tag) {
    const type = tag.dataset.synergyType;
    const value = tag.dataset.synergyValue;
    const key = `${type}:${value}`;

    if (this.state.highlightedSynergy === key) {
      // Turn off highlight
      this.state.highlightedSynergy = null;
      tag.classList.remove('active');
      document.querySelectorAll('.card-item.highlighted').forEach(el => {
        el.classList.remove('highlighted');
      });
    } else {
      // Turn on highlight
      this.state.highlightedSynergy = key;
      document.querySelectorAll('.synergy-tag').forEach(t => t.classList.remove('active'));
      tag.classList.add('active');

      // Find matching cards
      const matchingCards = this.findCardsForSynergy(type, value);
      const matchingNames = new Set(matchingCards.map(c => c.data?.name?.toLowerCase()));

      document.querySelectorAll('.card-item').forEach(el => {
        const cardName = el.dataset.cardName?.toLowerCase();
        el.classList.toggle('highlighted', matchingNames.has(cardName));
      });
    }
  },

  /**
   * Find cards matching a synergy
   * @param {string} type
   * @param {string} value
   * @returns {Array}
   */
  findCardsForSynergy(type, value) {
    switch (type) {
      case 'tribal':
        return this.state.cards.filter(c => {
          const typeLine = c.data?.typeLine || '';
          const hasChangeling = c.data?.keywords?.includes('Changeling') ||
                               c.data?.oracleText?.toLowerCase().includes('changeling');
          return typeLine.includes(value) || hasChangeling;
        });

      case 'keyword':
        return this.state.cards.filter(c =>
          c.data?.keywords?.map(k => k.toLowerCase()).includes(value.toLowerCase())
        );

      default:
        return this.state.analysis?.synergies
          .find(s => s.name === value)?.cards || [];
    }
  },

  /**
   * Show card preview on hover
   * @param {MouseEvent} e
   * @param {HTMLElement} cardItem
   */
  showCardPreview(e, cardItem) {
    const preview = this.elements.cardPreview;
    if (!preview) return;

    const imageUrl = cardItem.dataset.imageUrl;
    if (!imageUrl) return;

    preview.src = imageUrl;
    preview.classList.add('visible');

    this.updatePreviewPosition(e);
  },

  /**
   * Handle card preview positioning
   * @param {MouseEvent} e
   */
  handleCardPreview(e) {
    const preview = this.elements.cardPreview;
    if (!preview?.classList.contains('visible')) return;

    this.updatePreviewPosition(e);
  },

  /**
   * Update preview position based on mouse
   * @param {MouseEvent} e
   */
  updatePreviewPosition(e) {
    const preview = this.elements.cardPreview;
    if (!preview) return;

    const padding = 20;
    const previewWidth = 250;
    const previewHeight = 350;

    let x = e.clientX + padding;
    let y = e.clientY - previewHeight / 2;

    // Keep within viewport
    if (x + previewWidth > window.innerWidth) {
      x = e.clientX - previewWidth - padding;
    }
    if (y < padding) {
      y = padding;
    }
    if (y + previewHeight > window.innerHeight - padding) {
      y = window.innerHeight - previewHeight - padding;
    }

    preview.style.left = `${x}px`;
    preview.style.top = `${y}px`;
  },

  /**
   * Hide card preview
   */
  hideCardPreview() {
    this.elements.cardPreview?.classList.remove('visible');
  },

  /**
   * Clear all state and UI
   */
  clearAll() {
    this.state.cards = [];
    this.state.analysis = null;
    this.state.highlightedSynergy = null;

    if (this.elements.deckInput) {
      this.elements.deckInput.value = '';
    }

    this.elements.resultsSection?.classList.remove('visible');
  },

  /**
   * Set loading state
   * @param {boolean} isLoading
   */
  setLoading(isLoading) {
    this.state.isLoading = isLoading;

    if (this.elements.analyzeBtn) {
      this.elements.analyzeBtn.disabled = isLoading;
      this.elements.analyzeBtn.textContent = isLoading ? 'Analyzing...' : 'Analyze Pool';
    }

    if (this.elements.loadingOverlay) {
      this.elements.loadingOverlay.classList.toggle('visible', isLoading);
    }
  },

  /**
   * Update loading progress
   * @param {number} current
   * @param {number} total
   */
  updateProgress(current, total) {
    if (this.elements.loadingProgress) {
      const percent = Math.round((current / total) * 100);
      this.elements.loadingProgress.textContent = `Loading cards: ${current}/${total} (${percent}%)`;
    }
  },

  /**
   * Show error message
   * @param {string} message
   */
  showError(message) {
    // Create error element if needed
    let errorEl = document.querySelector('.error-message');
    if (!errorEl) {
      errorEl = document.createElement('div');
      errorEl.className = 'error-message';
      this.elements.dropZone?.parentNode?.insertBefore(
        errorEl,
        this.elements.dropZone.nextSibling
      );
    }

    errorEl.innerHTML = `
      <div class="error-title">Error</div>
      <div>${this.escapeHtml(message)}</div>
    `;

    // Auto-hide after 5 seconds
    setTimeout(() => {
      errorEl.remove();
    }, 5000);
  },

  /**
   * Auto-resize textarea
   * @param {HTMLTextAreaElement} textarea
   */
  autoResizeTextarea(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 400) + 'px';
  },

  /**
   * Get CSS class for tier badge
   * @param {string} tier
   * @returns {string}
   */
  getTierClass(tier) {
    const classMap = {
      'S': 'tier-s',
      'A+': 'tier-a-plus',
      'A': 'tier-a',
      'A-': 'tier-a-minus',
      'B+': 'tier-b-plus',
      'B': 'tier-b',
      'C': 'tier-c',
      'F': 'tier-f'
    };
    return classMap[tier] || 'tier-b';
  },

  /**
   * Escape HTML entities
   * @param {string} str
   * @returns {string}
   */
  escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
};

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => App.init());
