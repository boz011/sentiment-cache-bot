# Quick Start — Sentiment Cache Bot

Get the bot running in 5 minutes on any PC.

## 1. Prerequisites

- **Node.js v18+** → [Download](https://nodejs.org/)
- **Finnhub API key** → [Get free here](https://finnhub.io/dashboard)

## 2. Setup

```bash
# Clone or copy this folder to your PC
cd sentiment-bot

# Install dependencies (one-time, downloads ~250MB ML model)
npm install

# Create .env file
cp .env.example .env

# Edit .env and add your Finnhub key
# (Open .env in a text editor, replace YOUR_KEY)
```

## 3. Run

```bash
npm start
```

You'll see:
```
✓ Model loaded.
✓ Sentiment Cache Bot running
📊 Dashboard: http://localhost:3000
```

## 4. Open Dashboard

```
http://localhost:3000
```

Articles will appear as news streams in. Green = bullish, red = bearish.

## 5. Stop

Press `Ctrl+C` in the terminal.

---

## Customization

### Change which stocks to monitor

Edit `sentiment-cache-bot.js`, find this line:
```javascript
const SYMBOLS = ['AAPL', 'TSLA', 'GOOGL', 'MSFT', 'AMZN'];
```

Replace with whatever symbols you want. Examples: `'TSLA'`, `'BTC'`, `'SPY'`, etc.

### Change poll interval

Same file, find:
```javascript
const POLL_INTERVAL = 30 * 1000; // 30 seconds
```

Set to whatever you want (in milliseconds). Lower = more updates, higher = fewer API calls.

### Change cache duration

Find:
```javascript
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
```

Adjust as needed.

---

## Troubleshooting

**"FINNHUB_KEY not set"**
- Edit `.env` and make sure `FINNHUB_KEY=your_actual_key` (no spaces, no quotes)
- Restart the bot

**"Port 3000 already in use"**
- Kill whatever's using port 3000, or edit the PORT in the code
- On Windows: `netstat -ano | findstr :3000`

**Dashboard shows 0 articles**
- Check the bot console for errors
- Make sure Finnhub key is valid
- Sometimes news is sparse on weekends

**Slow first start**
- Normal — downloads ~250MB ML model on first run only
- Subsequent runs are instant

---

## API

### Get latest articles (JSON)
```bash
curl http://localhost:3000/api/articles?limit=20
```

### Get cache stats
```bash
curl http://localhost:3000/api/cache
```

---

Done! The bot runs in the background. Just keep the terminal open.
