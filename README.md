# Nadelio, AI Visibility Intelligence

> **A brand visibility score you can actually show your board, not noise.**

### [Try a brand on Nadelio](https://www.nadelio.com/?lang=fr)

In the French public search, enter a brand and select **Comparer**. Nadelio looks for a French Wikipedia entry with a matching name and a Wikidata item that identifies the official site and a product. If those records are incomplete, it looks for product terms on the official site. It uses that evidence to find buying questions in French, then sends each question and one rewording verbatim to Google France (desktop, via Litescrape) and Tavily Search. The customer's input is just the brand. Its name is excluded from all measured questions.

Open a result to inspect the organic positions and the full Tavily answer. The report links to the question's source and suggests a page to check. Download the JSON to keep the wording, sources and readings. A question reported by Google or printed in a guide establishes where the wording came from. Its monthly volume and the identity of the people who searched for it are unknown.

The French study also searches buying guides via DuckDuckGo. It links to the original headline and labels adaptations and generated questions. If Tavily has no answer, the visitor's browser sends the neutral question and a fixed language instruction to Llama 3.2 3B through [AI Horde's anonymous chat endpoint](https://haidra-org.github.io/AI-Horde/how-to/add_chat_to_a_frontend/). The report displays the answer and exports the model, instruction and finish reason. An interrupted answer and a Google AI Overview are excluded from the count of completed independent comparisons. Anonymous quotas and volunteer availability can leave a study incomplete. Each wording is sampled once per engine. The configured Flask audit below is a separate workflow.

![Nadelio demo](demo.gif)

When a buyer searches *"best tool for X"*, who shows up, you or your competitors? And when they ask the same question to an AI assistant, who gets recommended?

Nadelio answers both with live data. You type a single brand name; the system identifies your competitive set, runs live Google searches, checks AI engine recommendations, and renders a dual heatmap of SERP ranks against AI mentions, side by side. This is the measurable side of **GEO / AEO (Generative Engine Optimization)**.

The difference: most tools hand you a single number that is really a noisy sample of one on a non deterministic model. Nadelio measures across multiple runs and reports a **bounded score** (a value with its confidence), so you know whether a move is real or just noise.

---

## How the configured audit works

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

Enter a brand on the [public homepage](https://www.nadelio.com/?lang=en) and choose a published question. This first step does not run a Google ranking check or request an AI answer to a buyer question. You can also enter your own wording.

Each reader question links to the original discussion. Nadelio shows the author, per-post license, thread views, answer count and observation date. Outdoor footwear uses four selected [The Great Outdoors questions](web/assets/questions-outdoors.json), with credited French translations under the original per-post CC BY-SA license. Counts describe readership on that forum. They do not measure Google search volume. Salomon’s [dated product page and two guide titles](web/assets/brand-evidence.json) establish the connection to footwear without a discovery API call. No live rank or AI verdict is stored in this catalog.

For other brands, the browser checks a candidate website with [keyless Tavily](https://docs.tavily.com/documentation/keyless) and, when needed, Wikidata. It looks for question titles on the selected domain. A footwear product page can match the same outdoor corpus. Otherwise, Nadelio searches for discussions that name the brand, then checks their titles and counters via the [Stack Exchange API](https://api.stackexchange.com/docs/questions-by-ids). Coverage varies. An empty result offers a custom question. Guide titles come from the publisher and carry no readership estimate.

Selecting a question sends the displayed wording to Tavily and [Litescrape’s keyless Google Search](https://github.com/litescrape/litescrape-mcp-server#what-you-get-without-a-key) for French/France or English/US desktop results. A site gets its first observed organic position, including subdomains. A completed list, a missing domain, a failed request and a stopped request have separate outcomes. Readers can inspect or download a partial reading while the second source is pending. After eight seconds they can stop waiting for Google. A Google-only retry keeps the original Tavily answer.

The report links the first returned Google page and Tavily source, counts source pages on the selected domain and exports the question, attribution, timestamps, provider IDs, ranked pages and AI text. Anonymous quotas apply. Requests carry no account credentials and have no paid fallback. One Tavily answer describes that one observation.

The homepage also opens a [saved BlaBlaCar reading](https://www.nadelio.com/analyse.html?lang=fr&exemple=blablacar)
from 4 December 2026 at 15:00 UTC. Opening it makes no provider request. It contains nine
Google positions and the full Tavily answer with five source pages. Google redirect URLs
with opaque session parameters are omitted from this public archive. The titles, domains
and positions are retained. The question explicitly names the brand. Visitors can also
enter their own question on the homepage or edit the selected question on a live report.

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
