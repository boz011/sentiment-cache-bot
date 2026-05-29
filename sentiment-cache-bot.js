import { pipeline } from '@xenova/transformers';
import axios from 'axios';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load config
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

// API Keys
const FINNHUB_KEY = process.env.FINNHUB_KEY;
const ALPHA_VANTAGE_KEY = process.env.ALPHA_VANTAGE_KEY;
const EODHD_KEY = process.env.EODHD_KEY;
const TIINGO_KEY = process.env.TIINGO_KEY;

// API Endpoints
const FINNHUB_API = 'https://finnhub.io/api/v1';
const ALPHA_VANTAGE_API = 'https://www.alphavantage.co/query';
const EODHD_API = 'https://eodhd.com/api';
const TIINGO_API = 'https://api.tiingo.com';

if (!FINNHUB_KEY) {
  console.error('ERROR: FINNHUB_KEY not set in .env file');
  process.exit(1);
}

// Load sentiment model
let sentimentPipeline;
async function initModel() {
  console.log('Loading sentiment model (first run downloads ~250MB, cached after)...');
  sentimentPipeline = await pipeline(
    'sentiment-analysis',
    'Xenova/distilbert-base-uncased-finetuned-sst-2-english'
  );
  console.log('✓ Model loaded.');
}

// In-memory cache with TTL
class TTLCache {
  constructor() {
    this.cache = new Map();
  }

  set(key, value, ttl = config.cache.ttl) {
    if (this.cache.has(key)) {
      clearTimeout(this.cache.get(key).timeout);
    }

    const timeout = setTimeout(() => {
      this.cache.delete(key);
    }, ttl);

    this.cache.set(key, { value, timeout, addedAt: Date.now() });
  }

  get(key) {
    return this.cache.has(key) ? this.cache.get(key).value : null;
  }

  getAll() {
    return Array.from(this.cache.values()).map(item => item.value);
  }

  size() {
    return this.cache.size;
  }
}

const finnhubCache = new TTLCache();
const globalCache = new TTLCache();
const seenIds = new Set();

// Score sentiment
async function scoreSentiment(headline) {
  try {
    const result = await sentimentPipeline(headline.substring(0, 512));
    const label = result[0].label;
    const score = result[0].score;

    return {
      score: label === 'POSITIVE' ? score : -score,
      label: label === 'POSITIVE' ? 'Bullish' : 'Bearish'
    };
  } catch (err) {
    return { score: 0, label: 'Neutral' };
  }
}

// Determine target market
function getTargetMarket(tickerSentiment, source, headline) {
  const sourceStr = (source || '').toLowerCase();
  const headlineStr = (headline || '').toLowerCase();
  
  const asiaSources = ['nikkei', 'hang seng', 'shanghai', 'hongkong', 'asian', 'tokyo', 'bangkok', 'mumbai', 'singapore', 'korea', 'taiwan', 'vietnam', 'eodhd', 'tiingo'];
  if (asiaSources.some(s => sourceStr.includes(s))) {
    return 'Asia Markets';
  }
  
  const asiaHeadlineIndicators = ['hong kong', 'shanghai', 'tokyo', 'nikkei', 'hang seng', 'india', 'china', 'asian', 'korea', 'bangkok', 'singapore', 'taiwan', 'mumbai', 'reliance', 'tata', 'infosys', 'alibaba', 'tencent', 'baidu'];
  if (asiaHeadlineIndicators.some(keyword => headlineStr.includes(keyword))) {
    return 'Asia Markets';
  }
  
  return 'US Markets';
}

// Process articles
async function processArticle(article, source, scoreHeadline = true) {
  try {
    const headline = article.headline || article.title || article.name;
    if (!headline) return null;

    const url = article.url || article.link || '#';
    const articleId = `${source}-${url}`;
    
    if (seenIds.has(articleId)) return null;
    seenIds.add(articleId);

    const score = scoreHeadline ? await scoreSentiment(headline) : { score: parseFloat(article.sentiment_score || 0), label: article.sentiment_label || 'Neutral' };
    
    let timestamp = new Date().toISOString();
    if (article.datetime) {
      timestamp = new Date(article.datetime * 1000).toISOString();
    } else if (article.published_utc) {
      timestamp = new Date(article.published_utc).toISOString();
    } else if (article.publishedDate) {
      timestamp = new Date(article.publishedDate).toISOString();
    }

    return {
      id: articleId,
      timestamp,
      source: article.source || source,
      headline,
      summary: article.summary || article.description || '(no summary)',
      sentiment_score: parseFloat(score.score.toFixed(3)),
      sentiment_label: score.label,
      url,
      target_market: getTargetMarket(article.ticker_sentiment, source, headline),
      api_source: source
    };
  } catch (err) {
    return null;
  }
}

// Poll Finnhub
async function pollFinnhub() {
  if (!config.finnhub.enabled || !FINNHUB_KEY) return;

  try {
    console.log(`[${new Date().toISOString()}] Polling Finnhub...`);
    
    const toDate = new Date();
    const fromDate = new Date(toDate.getTime() - 7 * 24 * 60 * 60 * 1000);
    
    const to = toDate.toISOString().split('T')[0];
    const from = fromDate.toISOString().split('T')[0];
    
    for (const symbol of config.finnhub.symbols) {
      try {
        const response = await axios.get(`${FINNHUB_API}/company-news`, {
          params: { symbol, from, to, token: FINNHUB_KEY },
          timeout: 10000
        });
        
        const news = response.data || [];
        let count = 0;

        for (const article of news.slice(0, config.finnhub.limit)) {
          const processed = await processArticle(article, 'Finnhub', true);
          if (processed) {
            finnhubCache.set(processed.id, processed);
            globalCache.set(processed.id, processed);
            count++;
          }
        }

        if (count > 0) console.log(`  ✓ ${symbol}: ${count} articles`);
      } catch (err) {
        console.error(`  ❌ ${symbol}: ${err.message}`);
      }
      
      await new Promise(r => setTimeout(r, 500));
    }
    
    console.log(`✓ Finnhub complete. Cache: ${finnhubCache.size()}\n`);
  } catch (err) {
    console.error(`Finnhub poll failed: ${err.message}`);
  }
}

// Poll EODHD
async function pollEODHD() {
  if (!config.eodhd.enabled || !EODHD_KEY) return;

  try {
    console.log(`[${new Date().toISOString()}] Polling EODHD...`);

    const response = await axios.get(`${EODHD_API}/news`, {
      params: {
        api_token: EODHD_KEY,
        limit: config.eodhd.limit
      },
      timeout: 10000
    });

    const news = response.data || [];
    let count = 0;

    for (const article of news) {
      const processed = await processArticle(article, 'EODHD', true);
      if (processed) {
        globalCache.set(processed.id, processed);
        count++;
      }
    }

    console.log(`  ✓ EODHD: ${count} articles`);
    console.log(`✓ EODHD complete. Global cache: ${globalCache.size()}\n`);
  } catch (err) {
    console.error(`EODHD poll failed: ${err.message}`);
  }
}

// Poll Tiingo
async function pollTiingo() {
  if (!config.tiingo.enabled || !TIINGO_KEY) return;

  try {
    console.log(`[${new Date().toISOString()}] Polling Tiingo...`);

    const response = await axios.get(`${TIINGO_API}/tiingo/news`, {
      params: {
        limit: config.tiingo.limit
      },
      headers: {
        'Authorization': `Token ${TIINGO_KEY}`,
        'Content-Type': 'application/json'
      },
      timeout: 10000
    });

    const news = response.data || [];
    let count = 0;

    for (const article of news) {
      const processed = await processArticle(article, 'Tiingo', true);
      if (processed) {
        globalCache.set(processed.id, processed);
        count++;
      }
    }

    if (count > 0) console.log(`  ✓ Tiingo: ${count} articles`);
    console.log(`✓ Tiingo complete. Global cache: ${globalCache.size()}\n`);
  } catch (err) {
    console.error(`Tiingo poll failed: ${err.response?.status || err.message}`);
  }
}

// Poll Alpha Vantage
async function pollAlphaVantage() {
  if (!config.alphavantage.enabled || !ALPHA_VANTAGE_KEY) return;

  try {
    console.log(`[${new Date().toISOString()}] Polling Alpha Vantage...`);

    const response = await axios.get(ALPHA_VANTAGE_API, {
      params: {
        function: 'NEWS_SENTIMENT',
        sort: 'LATEST',
        limit: config.alphavantage.limit,
        apikey: ALPHA_VANTAGE_KEY
      },
      timeout: 10000
    });

    const feed = response.data.feed || [];
    let count = 0;

    for (const article of feed) {
      const processed = await processArticle(article, 'Alpha Vantage', false);
      if (processed) {
        globalCache.set(processed.id, processed);
        count++;
      }
    }

    console.log(`  ✓ Alpha Vantage: ${count} articles`);
    console.log(`✓ Alpha Vantage complete. Global cache: ${globalCache.size()}\n`);
  } catch (err) {
    console.error(`Alpha Vantage poll failed: ${err.message}`);
  }
}

// API handlers
function getLatestFinnhubArticles(limit = 100) {
  return finnhubCache.getAll().sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, limit);
}

function getLatestGlobalArticles(limit = 100) {
  return globalCache.getAll().sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, limit);
}

// Express setup
const app = express();
const PORT = 3000;

app.use(express.json());

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/api/finnhub', (req, res) => {
  res.json(getLatestFinnhubArticles(req.query.limit || 100));
});

app.get('/api/global', (req, res) => {
  res.json(getLatestGlobalArticles(req.query.limit || 100));
});

app.get('/api/config', (req, res) => {
  res.json(config);
});

// Start
(async () => {
  await initModel();

  app.listen(PORT, () => {
    console.log(`\n✓ Sentiment Cache Bot running`);
    console.log(`📊 Dashboard: http://localhost:${PORT}`);
    console.log(`📡 Finnhub API: http://localhost:${PORT}/api/finnhub`);
    console.log(`📡 Global Feed API: http://localhost:${PORT}/api/global`);
    console.log(`📡 Config: http://localhost:${PORT}/api/config`);
    console.log(`⏱️  Cache TTL: ${config.cache.ttl / 1000}s\n`);
    console.log(`📋 Sources enabled:`);
    console.log(`   Finnhub: ${config.finnhub.enabled ? '✓' : '✗'}`);
    console.log(`   EODHD: ${config.eodhd.enabled ? '✓' : '✗'}`);
    console.log(`   Tiingo: ${config.tiingo.enabled ? '✓' : '✗'}`);
    console.log(`   Alpha Vantage: ${config.alphavantage.enabled ? '✓' : '✗'}\n`);
  });

  // Start polling all sources
  pollFinnhub();
  pollEODHD();
  pollTiingo();
  pollAlphaVantage();
  
  setInterval(pollFinnhub, config.finnhub.pollInterval);
  setInterval(pollEODHD, config.eodhd.pollInterval);
  setInterval(pollTiingo, config.tiingo.pollInterval);
  setInterval(pollAlphaVantage, config.alphavantage.pollInterval);
})();
