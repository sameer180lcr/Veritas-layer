import express from 'express';
import cors from 'cors';
import { JSDOM } from 'jsdom';
import axios from 'axios';
import multer from 'multer';
import XLSX from 'xlsx';
import { existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { getRepo, getFileContent, getContents } from './services/githubService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const loadLocalEnv = () => {
  const envPath = join(__dirname, '.env');
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
};

loadLocalEnv();

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
app.use(express.json());
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
});

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const DEFAULT_MODEL = process.env.OLLAMA_MODEL || 'gemma3:1b';
const NEWSAPI_KEY = process.env.NEWSAPI_KEY || '';
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS) || 240000;

app.get('/', (req, res) => {
  res.json({
    name: 'Veritas API',
    status: 'OK',
    message: 'Backend is running. Use /api/health and /api/ai/health for checks.',
    timestamp: new Date().toISOString(),
  });
});

// ArXiv API endpoint
app.get('/api/arxiv/search', async (req, res) => {
  try {
    const { query, maxResults = 5 } = req.query;
    
    if (!query) {
      return res.status(400).json({ error: 'Query parameter is required' });
    }

    // Use ArXiv's API
    const arxivUrl = `http://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${maxResults}`;
    
    const response = await axios.get(arxivUrl);
    const dom = new JSDOM(response.data, { contentType: 'text/xml' });
    const document = dom.window.document;
    
    const entries = document.querySelectorAll('entry');
    const papers = [];
    
    entries.forEach(entry => {
      const title = entry.querySelector('title')?.textContent?.trim() || '';
      const summary = entry.querySelector('summary')?.textContent?.trim() || '';
      const published = entry.querySelector('published')?.textContent?.trim() || '';
      const authors = Array.from(entry.querySelectorAll('author name')).map(author => author.textContent?.trim() || '');
      const id = entry.querySelector('id')?.textContent?.trim() || '';
      const link = entry.querySelector('link')?.getAttribute('href') || '';
      
      papers.push({
        title,
        summary,
        published,
        authors,
        id,
        link,
        source: 'arxiv'
      });
    });
    
    res.json({ papers });
  } catch (error) {
    console.error('ArXiv search error:', error);
    res.status(500).json({ error: 'Failed to search ArXiv' });
  }
});

// Google Scholar scraping endpoint
app.get('/api/google-scholar/search', async (req, res) => {
  try {
    const { query, maxResults = 5 } = req.query;
    
    if (!query) {
      return res.status(400).json({ error: 'Query parameter is required' });
    }

    // Note: Google Scholar is difficult to scrape due to anti-bot measures
    // This is a simplified implementation that may need additional headers/proxies
    const scholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}&hl=en&num=${maxResults}`;
    
    const response = await axios.get(scholarUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      }
    });
    
    const dom = new JSDOM(response.data);
    const document = dom.window.document;
    
    const results = document.querySelectorAll('.gs_r.gs_or.gs_scl');
    const papers = [];
    
    results.forEach(result => {
      const titleElement = result.querySelector('.gs_rt a');
      const title = titleElement?.textContent?.trim() || '';
      const link = titleElement?.getAttribute('href') || '';
      
      const snippet = result.querySelector('.gs_rs')?.textContent?.trim() || '';
      const authorInfo = result.querySelector('.gs_a')?.textContent?.trim() || '';
      
      papers.push({
        title,
        summary: snippet,
        authorInfo,
        link,
        source: 'google-scholar'
      });
    });
    
    res.json({ papers });
  } catch (error) {
    console.error('Google Scholar search error:', error);
    res.status(500).json({ error: 'Failed to search Google Scholar' });
  }
});

// Wikipedia API endpoint - using official MediaWiki API
app.all(['/api/wikipedia/search'], async (req, res) => {
  try {
    let query, maxResults = 5;
    
    // Handle both GET and POST requests
    if (req.method === 'GET') {
      query = req.query.query;
      maxResults = parseInt(req.query.maxResults) || 5;
    } else if (req.method === 'POST') {
      const body = req.body;
      query = body.query;
      maxResults = parseInt(body.maxResults) || 5;
    }
    
    if (!query) {
      return res.status(400).json({ error: 'Query parameter is required' });
    }

    // Use Wikipedia's official API for search
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*&srlimit=${maxResults}`;
    
    const searchResponse = await axios.get(searchUrl, {
      headers: {
        'User-Agent': 'Veritas-Chat/1.0 (Educational Research Bot; contact@example.com)'
      }
    });
    
    const searchResults = searchResponse.data.query.search;
    const articles = [];
    
    // Get detailed summaries for each result using the REST API
    for (const result of searchResults) {
      try {
        // Use Wikipedia's REST API for clean summaries
        const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(result.title.replace(/ /g, '_'))}`;
        const summaryResponse = await axios.get(summaryUrl, {
          headers: {
            'User-Agent': 'Veritas-Chat/1.0 (Educational Research Bot; contact@example.com)'
          }
        });
        
        const summaryData = summaryResponse.data;
        
        articles.push({
          title: result.title,
          summary: summaryData.extract || 'No summary available',
          pageId: result.pageid,
          link: `https://en.wikipedia.org/wiki/${encodeURIComponent(result.title.replace(/ /g, '_'))}`,
          source: 'wikipedia'
        });
      } catch (error) {
        console.error(`Error fetching summary for ${result.title}:`, error.message);
        // Fallback to basic info
        articles.push({
          title: result.title,
          summary: result.snippet || 'No description available',
          pageId: result.pageid,
          link: `https://en.wikipedia.org/wiki/${encodeURIComponent(result.title.replace(/ /g, '_'))}`,
          source: 'wikipedia'
        });
      }
    }
    
    res.json({ articles });
  } catch (error) {
    console.error('Wikipedia API search error:', error);
    res.status(500).json({ error: 'Failed to search Wikipedia' });
  }
});

const normalizeTicker = (symbol = '') => {
  const upper = String(symbol).toUpperCase().trim();
  if (!upper) return '';
  if (upper.includes(':')) return upper.split(':')[1] || '';
  return upper.replace(/[^A-Z0-9.-]/g, '');
};

// Market news endpoint (Google News RSS)
app.get('/api/markets/news', async (req, res) => {
  try {
    const { symbol = '', maxResults = 5 } = req.query;
    const ticker = normalizeTicker(symbol);
    if (!ticker) {
      return res.status(400).json({ error: 'symbol query parameter is required' });
    }

    const limit = Math.max(1, Math.min(10, Number(maxResults) || 5));
    const rssQuery = `${ticker} stock market news`;
    if (NEWSAPI_KEY) {
      try {
        const newsApiUrl = `https://newsapi.org/v2/everything?q=${encodeURIComponent(
          `${ticker} stock`
        )}&sortBy=publishedAt&language=en&pageSize=${limit}&apiKey=${NEWSAPI_KEY}`;
        const newsApiResp = await axios.get(newsApiUrl, { timeout: 10000 });
        const news = (newsApiResp.data?.articles || []).slice(0, limit).map((item) => ({
          title: item.title || 'Untitled',
          link: item.url || '#',
          publishedAt: item.publishedAt || '',
          source: item.source?.name || 'NewsAPI',
          summary: item.description || item.title || '',
        }));
        if (news.length > 0) return res.json({ symbol: ticker, news });
      } catch (newsApiError) {
        console.error('NewsAPI failed:', newsApiError.message);
      }
    }

    // Primary source: Yahoo Finance Search API (JSON, usually more reliable than RSS in constrained environments)
    try {
      const yahooSearchUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
        ticker
      )}&quotesCount=1&newsCount=${limit}`;
      const yahooResponse = await axios.get(yahooSearchUrl, {
        timeout: 10000,
        headers: {
          'User-Agent': 'Veritas-Chat/1.0 (Market News Bot)',
        },
      });

      const news = (yahooResponse.data?.news || []).slice(0, limit).map((item) => {
        const title = item.title || 'Untitled';
        const link = item.link || '#';
        const publishedAt = item.providerPublishTime
          ? new Date(item.providerPublishTime * 1000).toUTCString()
          : '';
        const source = item.publisher || 'Yahoo Finance';
        const summary = item.summary || item.title || '';
        return { title, link, publishedAt, source, summary };
      });

      if (news.length > 0) {
        return res.json({ symbol: ticker, news });
      }
    } catch (yahooError) {
      console.error('Yahoo Finance news API failed:', yahooError.message);
    }

    const feedUrls = [
      `https://news.google.com/rss/search?q=${encodeURIComponent(rssQuery)}&hl=en-US&gl=US&ceid=US:en`,
      `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(ticker)}&region=US&lang=en-US`,
    ];

    for (const feedUrl of feedUrls) {
      try {
        const response = await axios.get(feedUrl, {
          timeout: 10000,
          headers: {
            'User-Agent': 'Veritas-Chat/1.0 (Market News Bot)',
          },
        });

        const dom = new JSDOM(response.data, { contentType: 'text/xml' });
        const document = dom.window.document;
        const items = Array.from(document.querySelectorAll('item')).slice(0, limit);
        if (!items.length) continue;

        const news = items.map((item) => {
          const title = item.querySelector('title')?.textContent?.trim() || 'Untitled';
          const link = item.querySelector('link')?.textContent?.trim() || '#';
          const publishedAt = item.querySelector('pubDate')?.textContent?.trim() || '';
          const source = item.querySelector('source')?.textContent?.trim() || 'Market Feed';
          const rawDescription = item.querySelector('description')?.textContent || '';
          const descriptionDom = new JSDOM(rawDescription);
          const summary = descriptionDom.window.document.body.textContent?.trim() || '';
          return { title, link, publishedAt, source, summary };
        });

        return res.json({ symbol: ticker, news });
      } catch (feedError) {
        console.error(`Market feed failed (${feedUrl}):`, feedError.message);
      }
    }

    // Final fallback: Wikipedia summaries around ticker/company keyword
    try {
      const wikiSearchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        `${ticker} company stock`
      )}&format=json&origin=*&srlimit=${limit}`;
      const wikiResp = await axios.get(wikiSearchUrl, {
        timeout: 10000,
        headers: { 'User-Agent': 'Veritas-Chat/1.0 (Market News Bot)' },
      });
      const results = wikiResp.data?.query?.search || [];
      const news = results.map((item) => ({
        title: item.title || 'Untitled',
        link: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(item.title || '').replace(/ /g, '_'))}`,
        publishedAt: '',
        source: 'Wikipedia',
        summary: String(item.snippet || '').replace(/<[^>]*>/g, ''),
      }));
      return res.json({ symbol: ticker, news });
    } catch (wikiError) {
      console.error('Wikipedia fallback failed:', wikiError.message);
    }

    res.json({ symbol: ticker, news: [] });
  } catch (error) {
    console.error('Market news fetch error:', error.message);
    res.json({ symbol: normalizeTicker(req.query.symbol), news: [] });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

const chatWithOllama = async ({
  prompt,
  model = DEFAULT_MODEL,
  options = { temperature: 0.2 },
}) => {
  try {
    const response = await axios.post(
      `${OLLAMA_BASE_URL}/api/chat`,
      {
        model,
        stream: false,
        messages: [{ role: 'user', content: prompt }],
        options,
      },
      { timeout: OLLAMA_TIMEOUT_MS }
    );
    return response.data?.message?.content || '';
  } catch (error) {
    if (error?.code === 'ECONNABORTED' || String(error?.message || '').includes('timeout')) {
      const e = new Error(`Ollama timeout after ${OLLAMA_TIMEOUT_MS}ms`);
      e.status = 504;
      throw e;
    }
    throw error;
  }
};

// Ollama health check endpoint
app.get('/api/ai/health', async (req, res) => {
  try {
    const response = await axios.get(`${OLLAMA_BASE_URL}/api/tags`, { timeout: 5000 });
    const models = response.data?.models || [];
    const normalizedDefaultModel = String(DEFAULT_MODEL || '').toLowerCase();
    const defaultModelBase = normalizedDefaultModel.split(':')[0];
    const modelAvailable = models.some((m) => {
      const name = String(m?.name || '').toLowerCase();
      return (
        name === normalizedDefaultModel ||
        name === defaultModelBase ||
        name.startsWith(`${defaultModelBase}:`)
      );
    });
    res.json({
      status: 'OK',
      ollamaReachable: true,
      model: DEFAULT_MODEL,
      modelAvailable,
      models: models.map((m) => m.name),
    });
  } catch (error) {
    res.status(503).json({
      status: 'ERROR',
      ollamaReachable: false,
      model: DEFAULT_MODEL,
      modelAvailable: false,
      error: 'Failed to reach local Ollama',
    });
  }
});

// Ollama chat proxy endpoint
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { prompt, model = DEFAULT_MODEL, options } = req.body || {};
    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'prompt is required' });
    }

    const content = await chatWithOllama({ prompt, model, options: options || { temperature: 0.2 } });
    res.json({ content, model });
  } catch (error) {
    console.error('Ollama chat proxy error:', error.message);
    res.status(500).json({ error: 'Failed to get response from Ollama' });
  }
});

// GitHub token status (no token value exposed)
app.get('/api/github/status', (req, res) => {
  res.json({
    configured: Boolean(process.env.GITHUB_TOKEN),
    timestamp: new Date().toISOString(),
  });
});

// Fetch repository metadata from GitHub
app.get('/api/github/repo', async (req, res) => {
  try {
    const { owner, repo } = req.query;
    if (!owner || !repo) {
      return res.status(400).json({ error: 'owner and repo are required' });
    }
    const data = await getRepo(String(owner), String(repo));
    res.json(data);
  } catch (error) {
    console.error('GitHub repo fetch error:', error.message);
    res.status(error.status || 500).json({
      error: error.message || 'Failed to fetch repository data',
      details: error.details || null,
    });
  }
});

// Fetch repository file content from GitHub
app.get('/api/github/file', async (req, res) => {
  try {
    const { owner, repo, path } = req.query;
    if (!owner || !repo || !path) {
      return res.status(400).json({ error: 'owner, repo, and path are required' });
    }
    const file = await getFileContent(String(owner), String(repo), String(path));
    res.json(file);
  } catch (error) {
    console.error('GitHub file fetch error:', error.message);
    res.status(error.status || 500).json({
      error: error.message || 'Failed to fetch file content',
      details: error.details || null,
    });
  }
});

// Fetch file -> analyze with Ollama -> return analysis
app.post('/api/github/analyze-file', async (req, res) => {
  try {
    const { owner, repo, path, question } = req.body || {};
    if (!owner || !repo || !path) {
      return res.status(400).json({ error: 'owner, repo, and path are required' });
    }

    const file = await getFileContent(String(owner), String(repo), String(path));
    if (file.size > 200000) {
      return res.status(413).json({ error: 'File too large. Limit is 200KB for analysis.' });
    }

    const truncated = file.content.slice(0, 20000);
    const prompt = `
You are a senior repository analyst.
Use ONLY the provided file content. Do not invent facts about project setup, versions, tooling, or workflow.

Repository: ${owner}/${repo}
File: ${path}
User task: ${question || 'Analyze this file and suggest improvements.'}

Return clean markdown in this exact structure:

## Verdict
One short paragraph (max 3 lines).

## Key Findings
- [High|Medium|Low] finding text. Evidence: "exact short quote from file"
- Up to 6 bullets total.

## Actionable Changes
1. Specific change
2. Specific change
3. Specific change

Rules:
- Be specific and grounded in the file.
- No generic preface (no "Okay, here's...").
- If information is missing, explicitly say "Not enough evidence in this file".
- Keep response under 220 words.

File content:
${truncated}
`;

    const analysis = await chatWithOllama({ prompt, model: DEFAULT_MODEL, options: { temperature: 0.1 } });
    res.json({
      owner,
      repo,
      path,
      size: file.size,
      truncated: file.content.length > truncated.length,
      analysis,
    });
  } catch (error) {
    console.error('GitHub file analysis error:', error.message);
    res.status(error.status || 500).json({
      error: error.message || 'Failed to analyze file',
      details: error.details || null,
    });
  }
});

// Analyze repository using a multi-file snapshot
app.post('/api/github/analyze-repo', async (req, res) => {
  try {
    const { owner, repo, question } = req.body || {};
    if (!owner || !repo) {
      return res.status(400).json({ error: 'owner and repo are required' });
    }

    const rootItems = await getContents(String(owner), String(repo), '');
    const rootFiles = Array.isArray(rootItems) ? rootItems.filter((i) => i.type === 'file') : [];
    const rootDirs = Array.isArray(rootItems) ? rootItems.filter((i) => i.type === 'dir') : [];

    const preferred = [
      'README.md',
      'package.json',
      'pyproject.toml',
      'requirements.txt',
      'go.mod',
      'Cargo.toml',
      'pom.xml',
      'build.gradle',
      'tsconfig.json',
      'Dockerfile',
    ];

    const filePaths = [];
    for (const name of preferred) {
      const hit = rootFiles.find((f) => String(f.name).toLowerCase() === name.toLowerCase());
      if (hit) filePaths.push(hit.path);
    }

    // Sample entry-like files from common source dirs
    const sourceDirs = ['src', 'app', 'lib'];
    for (const dir of sourceDirs) {
      const exists = rootDirs.find((d) => d.name === dir);
      if (!exists) continue;
      try {
        const dirItems = await getContents(String(owner), String(repo), dir);
        const fileCandidates = (Array.isArray(dirItems) ? dirItems : [])
          .filter((i) => i.type === 'file')
          .filter((i) => /\.(ts|tsx|js|jsx|py|go|rs|java|md)$/i.test(i.name))
          .slice(0, 3);
        for (const f of fileCandidates) filePaths.push(f.path);
      } catch {
        // Ignore directory listing failures; continue with available files
      }
    }

    const uniquePaths = [...new Set(filePaths)].slice(0, 6);
    if (uniquePaths.length === 0) {
      return res.status(404).json({ error: 'No analyzable files found at repository root/common dirs' });
    }

    const fileSnippets = [];
    for (const path of uniquePaths) {
      try {
        const file = await getFileContent(String(owner), String(repo), path);
        const snippet = file.content.slice(0, 4000);
        fileSnippets.push(`### ${path}\n${snippet}`);
      } catch {
        // Skip files that can't be read
      }
    }

    if (fileSnippets.length === 0) {
      return res.status(404).json({ error: 'Unable to fetch any target file content for analysis' });
    }

    const combined = fileSnippets.join('\n\n');
    const prompt = `
You are a senior codebase reviewer.
Repository: ${owner}/${repo}
User task: ${question || 'Analyze this repository and suggest improvements.'}

You are given a partial repository snapshot from multiple files.
Do NOT claim to have reviewed the whole repo.

Return markdown:
## Repo Snapshot Verdict
## Architecture Notes
## Risks and Gaps
## Priority Improvements (numbered)

Rules:
- Ground every point in provided file snippets.
- Keep concise and actionable.
- Max 320 words.

Snapshot:
${combined.slice(0, 24000)}
`;

    const analysis = await chatWithOllama({ prompt, model: DEFAULT_MODEL, options: { temperature: 0.1 } });
    res.json({
      owner,
      repo,
      filesAnalyzed: fileSnippets.length,
      filePaths: uniquePaths,
      analysis,
    });
  } catch (error) {
    console.error('GitHub repo analysis error:', error.message);
    res.status(error.status || 500).json({
      error: error.message || 'Failed to analyze repository',
      details: error.details || null,
    });
  }
});

// Excel file upload + analysis endpoint
app.post('/api/excel/analyze', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    const question = req.body?.question || 'Analyze spreadsheet trends and anomalies.';

    if (!file) {
      return res.status(400).json({ error: 'Excel file is required in "file" form field' });
    }

    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const sheetNames = workbook.SheetNames || [];
    if (sheetNames.length === 0) {
      return res.status(400).json({ error: 'No sheets found in workbook' });
    }

    const sheetSummaries = [];
    let totalRows = 0;
    let totalCols = 0;

    for (const sheetName of sheetNames.slice(0, 10)) {
      const ws = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      const rowCount = rows.length;
      const colCount = rows.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 0);
      totalRows += rowCount;
      totalCols = Math.max(totalCols, colCount);

      const headers = (rows[0] || []).slice(0, 12);
      const sampleRows = rows.slice(1, 6).map((r) => (Array.isArray(r) ? r.slice(0, 12) : []));

      sheetSummaries.push({
        sheet: sheetName,
        rowCount,
        colCount,
        headers,
        sampleRows,
      });
    }

    const snapshot = sheetSummaries
      .map((s) => {
        return `Sheet: ${s.sheet}
Rows: ${s.rowCount}, Cols: ${s.colCount}
Headers: ${JSON.stringify(s.headers)}
Samples: ${JSON.stringify(s.sampleRows)}
`;
      })
      .join('\n');

    let aiAnalysis = '';
    try {
      aiAnalysis = await chatWithOllama({
        model: DEFAULT_MODEL,
        options: { temperature: 0.1 },
        prompt: `
You are a data analyst. Analyze this spreadsheet snapshot and answer the user question.
Question: ${question}

Return markdown:
## Findings
- bullet points
## Potential Issues
- bullet points
## Suggested Next Checks
1. ...

Keep concise and evidence-based.

Spreadsheet snapshot:
${snapshot.slice(0, 30000)}
`,
      });
    } catch (error) {
      aiAnalysis = 'AI analysis unavailable right now. Parsed spreadsheet metadata is still returned.';
    }

    res.json({
      fileName: file.originalname,
      mimeType: file.mimetype,
      sheetCount: sheetNames.length,
      totalRows,
      maxColumns: totalCols,
      sheetSummaries,
      analysis: aiAnalysis,
    });
  } catch (error) {
    console.error('Excel analysis error:', error.message);
    res.status(error.status || 500).json({
      error: error.message || 'Failed to analyze Excel file',
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
