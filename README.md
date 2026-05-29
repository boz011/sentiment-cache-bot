# Sentiment Cache Bot

Real-time financial news sentiment analysis with local ML model. Streams news from Finnhub WebSocket, scores sentiment locally using DistilBERT, and serves a live dashboard.

## Quick Start

### 1. Setup

```bash
# Install Node.js v18+ if you haven't already

# Copy .env.example to .env
cp .env.example .env

# Edit .env with your Finnhub API key
# (Get free key: https://finnhub.io/dashboard)
```

### 2. Install Dependencies

```bash
npm install
```

First run will download ~250MB ML model (cached after).

### 3. Run

```bash
npm start
```

Output:
```
✓ Model loaded.
✓ Sentiment Cache Bot running
📊 Dashboard: http://localhost:3000
📡 API: http://localhost:3000/api/articles
⏱️  Cache TTL: 300s
📡 Subscribed symbols: AAPL, TSLA, GOOGL, MSFT, AMZN, ^GSPC, SPY, QQQ
```

### 4. Access

Open browser → **http://localhost:3000**

## How It Works

1. **Poll REST API:** Every 30 seconds, fetch latest news for monitored symbols
2. **Deduplicate:** Track articles we've seen to avoid processing duplicates
3. **Score sentiment:** Local DistilBERT model (no API calls, no cost)
4. **Cache results:** Keep articles for 5 minutes, auto-expire
5. **Serve dashboard:** Live UI with sentiment breakdown

## Configuration

### Change monitored symbols

Edit the `SYMBOLS` array in `sentiment-cache-bot.js`:

```javascript
const SYMBOLS = ['AAPL', 'TSLA', 'GOOGL', 'MSFT', 'AMZN'];
```

Add or remove any stock symbols. Examples:
- `'AAPL'` - Apple
- `'TSLA'` - Tesla
- `'GOOGL'` - Google
- `'MSFT'` - Microsoft
- `'AMZN'` - Amazon

### Change poll interval

Edit `POLL_INTERVAL` in `sentiment-cache-bot.js`:

```javascript
const POLL_INTERVAL = 30 * 1000; // Poll every 30 seconds
```

Lower = more frequent updates but more API calls. Finnhub free tier allows 60 calls/minute.

### Cache TTL

Edit the top of `sentiment-cache-bot.js`:

```javascript
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
```

## API Endpoints

### Dashboard
```
http://localhost:3000
```

### Get latest articles (API)
```bash
curl http://localhost:3000/api/articles?limit=20
```

### Get cache stats (API)
```bash
curl http://localhost:3000/api/cache
```

Returns JSON with:
- Cache size (number of articles)
- Article list
- WebSocket connection status

## Notes

- **REST API polling:** Efficient, respects rate limits
- **Local inference:** No calls to paid sentiment APIs
- **First run:** Downloads ~250MB model, then cached
- **Deduplication:** Tracks seen articles to avoid reprocessing
- **Dashboard:** Auto-refreshes every 3s

## Sentiment Scoring

Uses **DistilBERT** (fine-tuned on SST-2 sentiment):
- **Bullish** (green): Positive sentiment
- **Bearish** (red): Negative sentiment  
- **Neutral** (yellow): Neutral sentiment

Score range: -1.0 (most bearish) to +1.0 (most bullish)

## Troubleshooting

**"FINNHUB_KEY not set"**
- Copy `.env.example` to `.env`
- Add your key from https://finnhub.io/dashboard

**"Failed to fetch data" on dashboard**
- Check if bot is running (`npm start`)
- Verify http://localhost:3000 in browser
- Check bot terminal for WebSocket errors

**WebSocket keeps disconnecting**
- Normal behavior: bot will auto-reconnect
- Check your internet connection
- Verify Finnhub API key is valid

**Slow first start**
- Normal: downloading ~250MB ML model on first run
- Subsequent runs are instant

## Development

Watch mode (auto-restart on file changes):
```bash
npm run dev
```

## Stack

- **Node.js** - Runtime
- **Finnhub REST API** - News polling
- **Transformers.js** - Local sentiment model (DistilBERT)
- **Express** - Web server
- **Vanilla HTML/JS** - Dashboard (no build required)
