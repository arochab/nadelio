# Nadelio, AI Visibility Intelligence

> **A brand visibility score you can actually show your board, not noise.**

### [**Try Nadelio**](https://nadelio.com)

![Nadelio demo](demo.gif)

When a buyer searches *"best tool for X"*, who shows up, you or your competitors? And when they ask the same question to an AI assistant, who gets recommended?

Nadelio answers both with live data. You type a single brand name; the system identifies your competitive set, runs live Google searches, checks AI engine recommendations, and renders a dual heatmap of SERP ranks against AI mentions, side by side. This is the measurable side of **GEO / AEO (Generative Engine Optimization)**.

The difference: most tools hand you a single number that is really a noisy sample of one on a non deterministic model. Nadelio measures across multiple runs and reports a **bounded score** (a value with its confidence), so you know whether a move is real or just noise.

---

## How it works

A 4-step pipeline:

```
  "Notion"  ->  Claude  ->  competitors + buyer-intent queries
                                  |
                                  v
                          Bright Data SERP API  ->  live Google results
                                  |
                                  v
                          Claude AI check  ->  AI engine recommendations
                                  |
                                  v
                    dual heatmap, share of voice, AI engine leader
```

1. **Competitive intelligence.** A single brand name goes to Claude, which infers the sector, real competitors, and the buyer-intent queries a customer would search.
2. **Live SERP data.** Each query runs against Google via Bright Data. The app finds where every brand ranks.
3. **AI engine check.** Claude checks how an AI assistant would answer the same buyer questions, revealing which brands get recommended in AI-powered search.
4. **Dual heatmap.** Green cells for SERP ranks, purple cells for AI mention order, plus share of voice, coverage, average rank, and clickable evidence.

## Key features

- **Bounded score.** A visibility score reported with its confidence across multiple runs, not a single noisy number.
- **Dual visibility.** SERP and AI recommendations in one view. See the gap between traditional and AI-powered search.
- **Zero configuration.** Type one brand name, get a full competitive analysis in about 10 seconds.
- **Persistent cache.** Analyses are cached for instant re-access.
- **Pro plans coming soon.** Ongoing monitoring, alerts, and expanded analysis.

## Run locally

```bash
git clone https://github.com/arochab/nadelio.git
cd nadelio
pip install -r requirements.txt

export BRIGHTDATA_API_KEY="your_bright_data_key"
export ANTHROPIC_API_KEY="your_anthropic_key"
python app.py
# open http://localhost:5000
```

Without API keys, the app runs in **sample mode** with precomputed data.

Enter a brand on the [public homepage](https://www.nadelio.com/?lang=en) to run a
new reading. The browser uses [Tavily keyless search](https://docs.tavily.com/documentation/keyless)
to identify the brand and propose a buyer's question. It sends exactly that question
to Tavily for a sourced AI answer and to [Litescrape's keyless Google Search](https://github.com/litescrape/litescrape-mcp-server#what-you-get-without-a-key)
for desktop organic positions (French/France or English/US). The visitor sees the
actual answer and ranked pages together. The site domain is suggested when a
brand-matching hostname is found. If needed, a separate keyless lookup asks for the brand’s website and checks the proposed domain against the returned pages. An unresolved brand gets one exact-name Wikidata lookup for its official website (P856). Other matching brand names on national domains appear with their own observed positions. Correct the selected domain to recalculate the rank
from the same results. The first matching domain or subdomain counts. A missing
response is reported separately from a site absent from the returned positions.
Export includes the question, timestamps, provider IDs, positions, URLs and answer.
Anonymous limits apply per provider; Litescrape lists 25 Google calls per network
per UTC day. Requests send no account credentials and have no paid fallback.
Tavily produces one answer per question; ChatGPT, Claude and Gemini are separate services.

The homepage also opens a [saved BlaBlaCar reading](https://www.nadelio.com/analyse.html?lang=fr&exemple=blablacar)
from 4 December 2026 at 15:00 UTC. Opening it makes no provider request. It contains nine
Google positions and the full Tavily answer with five source pages. Google redirect URLs
with opaque session parameters are omitted from this public archive. The titles, domains
and positions are retained. The question explicitly names the brand. Visitors can also
enter their own question on the homepage or edit the suggested one on a live report.

The [Notion example](https://www.nadelio.com/exemple/) preserves two searches with
recorded Google positions and Claude mention order. It has no collection date or full
transcript. The [manual comparison](https://www.nadelio.com/releve.html?lang=en) still
works offline after loading, using the visitor's ordered Google links and AI answer.

The [interactive print](https://www.nadelio.com/atlas.html?lang=en) exports either side
of that example as a PNG. [Before and after](https://www.nadelio.com/avant-apres.html).

The credentialed automatic audit stays paused on public Nadelio hostnames.
On other hosts it retains the existing flow. Set `NADELIO_HOME_AUTO_AUDIT=0`
to serve the keyless public homepage, or `1` for the configured audit homepage.

## Also in this repo

Command-line tools the web app builds on:

```bash
# Single Google query to structured JSON / CSV
python serp_scraper.py "your keyword" --csv

# Multi-brand visibility report from the terminal
python ai_visibility.py --config visibility_config.example.json
```

## License

[MIT](LICENSE) · Built by [Adam Chabbi](https://github.com/arochab)
