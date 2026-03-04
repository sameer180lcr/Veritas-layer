import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send,
  ChevronDown,
  Plus,
  Clock,
  MoreHorizontal,
  Settings,
  Trash2,
  X,
  ExternalLink,
  Search,
  CheckCircle2,
  Loader2,
  Puzzle,
  Check,
  FileSpreadsheet,
  Eye,
  Paperclip,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import * as XLSX from "xlsx";
import { IntegrationService, SearchResult, CriticalActionPlan, MarketNewsItem, ChatTurn } from "@/services/integrationService";

// ─── Types ───────────────────────────────────────────────────────────────────

type AgentMode = "agent" | "plan";
type TextFormat = "light" | "dark" | "simple";

interface Integration {
  id: string;
  name: string;
  logo: string; // URL
  enabled: boolean;
  description: string;
}

interface RichBlock {
  type: "status" | "tool" | "chart" | "text" | "search" | "critical-plan" | "news";
  label: string;
  detail?: string;
  done?: boolean;
  chartData?: { label: string; value: number }[];
  chartTitle?: string;
  chartSymbol?: string;
  chartInterval?: string;
  criticalPlan?: CriticalActionPlan;
  newsItems?: MarketNewsItem[];
  expandable?: boolean;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  blocks?: RichBlock[];
  textFormat?: TextFormat;
}

interface Conversation {
  id: string;
  title: string;
  updatedAt: Date;
  messages: Message[];
}

type ExcelSheetGrid = string[][];

// ─── Integrations Data ───────────────────────────────────────────────────────

const DEFAULT_INTEGRATIONS: Integration[] = [
  {
    id: "slack",
    name: "Slack",
    logo: "https://cdn.worldvectorlogo.com/logos/slack-new-logo.svg",
    enabled: false,
    description: "Team messaging & notifications",
  },
  {
    id: "github",
    name: "GitHub",
    logo: "https://cdn.worldvectorlogo.com/logos/github-icon-1.svg",
    enabled: false,
    description: "Code repositories & version control",
  },
  {
    id: "notion",
    name: "Notion",
    logo: "https://cdn.worldvectorlogo.com/logos/notion-2.svg",
    enabled: false,
    description: "Docs, wikis & project management",
  },
  {
    id: "arxiv",
    name: "ArXiv",
    logo: "https://www.google.com/s2/favicons?domain=arxiv.org&sz=64",
    enabled: false,
    description: "Scientific papers & preprints",
  },
  {
    id: "google-scholar",
    name: "Google Scholar",
    logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c7/Google_Scholar_logo.svg/120px-Google_Scholar_logo.svg.png",
    enabled: false,
    description: "Academic research & citations",
  },
  {
    id: "wikipedia",
    name: "Wikipedia",
    logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/8/80/Wikipedia-logo-v2.svg/120px-Wikipedia-logo-v2.svg.png",
    enabled: false,
    description: "Encyclopedia & general knowledge",
  },
  {
    id: "stripe",
    name: "Stripe",
    logo: "https://cdn.worldvectorlogo.com/logos/stripe-4.svg",
    enabled: false,
    description: "Payments & billing analytics",
  },
  {
    id: "excel",
    name: "Excel",
    logo: "https://cdn.worldvectorlogo.com/logos/microsoft-excel-2013.svg",
    enabled: false,
    description: "Spreadsheet analysis & tabular data insights",
  },
  {
    id: "figma",
    name: "Figma",
    logo: "https://cdn.worldvectorlogo.com/logos/figma-icon.svg",
    enabled: false,
    description: "Design files & prototypes",
  },
  {
    id: "jira",
    name: "Jira",
    logo: "https://cdn.worldvectorlogo.com/logos/jira-3.svg",
    enabled: false,
    description: "Issue tracking & project management",
  },
];

// ─── Mock Responses ──────────────────────────────────────────────────────────

const RICH_RESPONSES: { content: string; blocks: RichBlock[] }[] = [
  {
    content: "",
    blocks: [
      { type: "status", label: "Planning chart query details", done: true },
      { type: "tool", label: "Ran Query Chart in Amplitude", expandable: true, done: true },
      {
        type: "chart",
        label: "Sign-up funnel",
        chartTitle: "Sign-up funnel",
        chartData: [
          { label: "Form Started", value: 100 },
          { label: "Form Submitted", value: 87 },
        ],
      },
      { type: "status", label: "Planning single app render", done: true },
      { type: "text", label: "Read `chart.html`", done: true },
      { type: "status", label: "Planning next moves", done: true },
    ],
  },
  {
    content: "The analysis indicates a **23.7% deviation** from the baseline metrics. Recommend immediate recalibration of the upstream parameters.",
    blocks: [
      { type: "status", label: "Analyzing baseline metrics", done: true },
      { type: "tool", label: "Queried metrics database", expandable: true, done: true },
    ],
  },
  {
    content: "Cross-referencing against **14,200 data points**. The confidence interval narrows to ±0.3% at the 99th percentile.",
    blocks: [{ type: "status", label: "Cross-referencing data points", done: true }],
  },
  {
    content: "Veritas has completed the audit trail. **All assertions verified.** Zero discrepancies found in the current dataset.",
    blocks: [
      { type: "status", label: "Running audit trail", done: true },
      { type: "tool", label: "Verified 847 assertions", expandable: true, done: true },
      { type: "status", label: "Finalizing report", done: true },
    ],
  },
];

const PLAN_RESPONSES: { content: string; blocks: RichBlock[] }[] = [
  {
    content: "## Execution Plan\n\n1. **Retrieve** current funnel metrics from data warehouse\n2. **Compare** against last 30-day baseline\n3. **Identify** drop-off points exceeding 5% threshold\n4. **Generate** recommendations with confidence scores\n5. **Render** visualization with interactive breakdown",
    blocks: [{ type: "status", label: "Generating execution plan", done: true }],
  },
  {
    content: "## Analysis Plan\n\n- **Step 1:** Parse input query for intent classification\n- **Step 2:** Route to appropriate data connector\n- **Step 3:** Execute aggregation pipeline\n- **Step 4:** Apply statistical validation\n- **Step 5:** Format and present results\n\n> Estimated completion: 3 tool invocations",
    blocks: [{ type: "status", label: "Planning analysis steps", done: true }],
  },
];

const TRADINGVIEW_PROMPT_RE = /\b(tradingview|trading view|chart|candlestick|ticker|stock|crypto|price)\b/i;
const CRITICAL_PLAN_PROMPT_RE = /\b(urgent|important|critical|priority|risk|action plan|mitigation|incident|deadline|roadmap)\b/i;
const SIMPLE_TICKER_STOPWORDS = new Set(["I", "A", "AN", "THE", "AND", "OR", "FOR", "WITH", "SHOW", "VIEW", "CHART", "PRICE", "ON", "IN"]);
const GITHUB_REPO_RE = /\b([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\b/;

const buildTradingViewUrl = (symbol: string, interval: string, theme: "light" | "dark") => {
  const params = new URLSearchParams({
    symbol,
    interval,
    theme,
    style: "1",
    locale: "en",
    timezone: "Etc/UTC",
    withdateranges: "1",
    hide_side_toolbar: "0",
    hide_top_toolbar: "0",
    allow_symbol_change: "1",
    saveimage: "1",
    details: "0",
    hotlist: "0",
    calendar: "0",
  });
  return `https://s.tradingview.com/widgetembed/?${params.toString()}`;
};

const extractTradingSymbol = (prompt: string) => {
  const exchangeSymbol = prompt.toUpperCase().match(/\b([A-Z]{2,12}):([A-Z0-9]{1,12})\b/);
  if (exchangeSymbol) return `${exchangeSymbol[1]}:${exchangeSymbol[2]}`;

  const dollarTicker = prompt.toUpperCase().match(/\$([A-Z]{1,5})\b/);
  if (dollarTicker) return `NASDAQ:${dollarTicker[1]}`;

  const plainUpper = prompt.toUpperCase().match(/\b[A-Z]{1,5}\b/g) ?? [];
  const candidate = plainUpper.find((token) => !SIMPLE_TICKER_STOPWORDS.has(token));
  return candidate ? `NASDAQ:${candidate}` : "NASDAQ:AAPL";
};

const createTradingViewResponse = (prompt: string) => {
  if (!TRADINGVIEW_PROMPT_RE.test(prompt)) return null;
  const symbol = extractTradingSymbol(prompt);
  return {
    content: "",
    blocks: [
      {
        type: "chart",
        label: `${symbol} live chart`,
        chartTitle: `${symbol} Live Market Chart`,
        chartSymbol: symbol,
        chartInterval: "60",
      },
    ],
  } as { content: string; blocks: RichBlock[] };
};

const extractTicker = (symbol: string) => {
  const upper = symbol.toUpperCase();
  if (upper.includes(":")) return upper.split(":")[1] || upper;
  return upper;
};

const extractGithubTarget = (prompt: string) => {
  const urlMatch = prompt.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  const repoMatch = urlMatch || prompt.match(GITHUB_REPO_RE);
  if (!repoMatch) return null;
  const owner = repoMatch[1];
  const repo = repoMatch[2];
  const fileMatch = prompt.match(/\bfile[:\s]+([^\s]+)/i);
  const path = fileMatch?.[1];
  return { owner, repo, path };
};

const cellRefToIndexes = (cellRef: string) => {
  const match = cellRef.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!match) return null;
  const colLetters = match[1];
  const rowNumber = Number(match[2]);
  if (!Number.isFinite(rowNumber) || rowNumber < 1) return null;

  let col = 0;
  for (let i = 0; i < colLetters.length; i++) {
    col = col * 26 + (colLetters.charCodeAt(i) - 64);
  }
  return { rowIdx: rowNumber - 1, colIdx: col - 1 };
};

const shouldGenerateCriticalPlan = (prompt: string, agentMode: AgentMode) => {
  return agentMode === "agent" && CRITICAL_PLAN_PROMPT_RE.test(prompt);
};

// ─── Main Component ──────────────────────────────────────────────────────────

const VeritasChat = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [agentMode, setAgentMode] = useState<AgentMode>("agent");
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showIntegrations, setShowIntegrations] = useState(false);
  const [integrations, setIntegrations] = useState<Integration[]>(DEFAULT_INTEGRATIONS);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [currentResearchIntegration, setCurrentResearchIntegration] = useState<string | null>(null);
  const [isAIAvailable, setIsAIAvailable] = useState(false);
  const [textFormat, setTextFormat] = useState<TextFormat>("light");
  const [bypassAI, setBypassAI] = useState(false);
  const [showExcelEditor, setShowExcelEditor] = useState(false);
  const [excelFileName, setExcelFileName] = useState("");
  const [excelSheetOrder, setExcelSheetOrder] = useState<string[]>([]);
  const [excelActiveSheet, setExcelActiveSheet] = useState("");
  const [excelSheetData, setExcelSheetData] = useState<Record<string, ExcelSheetGrid>>({});
  const [excelSessionActive, setExcelSessionActive] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const excelFileInputRef = useRef<HTMLInputElement>(null);
  const modeRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  const activeConv = conversations.find((c) => c.id === activeConvId);
  const messages = activeConv?.messages ?? [];
  const enabledIntegrations = integrations.filter((i) => i.enabled);
  const isExcelEnabled = enabledIntegrations.some((i) => i.id === "excel");

  const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  useEffect(() => { scrollToBottom(); }, [messages, isTyping]);

  // Check AI availability on component mount
  useEffect(() => {
    const checkAIAvailability = async () => {
      const available = await IntegrationService.checkAIAvailability();
      setIsAIAvailable(available);
    };
    checkAIAvailability();
  }, []);

  // Update current research integration when integrations change
  useEffect(() => {
    const researchIntegrations = enabledIntegrations.filter(i => ['arxiv', 'google-scholar', 'wikipedia'].includes(i.id));
    if (researchIntegrations.length > 0) {
      // If current integration is not enabled, pick the first one
      if (!currentResearchIntegration || !researchIntegrations.find(i => i.id === currentResearchIntegration)) {
        setCurrentResearchIntegration(researchIntegrations[0].id);
      }
    } else {
      setCurrentResearchIntegration(null);
    }
  }, [enabledIntegrations, currentResearchIntegration]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (modeRef.current && !modeRef.current.contains(e.target as Node)) setShowModeMenu(false);
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setShowMoreMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggleIntegration = (id: string) => {
    setIntegrations((prev) =>
      prev.map((i) => (i.id === id ? { ...i, enabled: !i.enabled } : i))
    );
  };

  const cycleResearchIntegration = () => {
    const researchIntegrations = enabledIntegrations.filter(i => ['arxiv', 'google-scholar', 'wikipedia'].includes(i.id));
    if (researchIntegrations.length <= 1) return;
    
    const currentIndex = researchIntegrations.findIndex(i => i.id === currentResearchIntegration);
    const nextIndex = (currentIndex + 1) % researchIntegrations.length;
    setCurrentResearchIntegration(researchIntegrations[nextIndex].id);
  };

  const createConversation = useCallback((firstMsg: Message) => {
    const conv: Conversation = {
      id: crypto.randomUUID(),
      title: firstMsg.content.slice(0, 50) + (firstMsg.content.length > 50 ? "…" : ""),
      updatedAt: new Date(),
      messages: [firstMsg],
    };
    setConversations((prev) => [conv, ...prev]);
    setActiveConvId(conv.id);
    return conv.id;
  }, []);

  const addMessage = useCallback((convId: string, msg: Message) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, messages: [...c.messages, msg], updatedAt: new Date() } : c))
    );
  }, []);

  const handleIntegrationSearch = async (query: string) => {
    if (!query.trim() || enabledIntegrations.length === 0) return;
    
    setIsSearching(true);
    
    // Add initial message to show progress
    const progressMsg: Message = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
      timestamp: new Date(),
      blocks: [{ type: "status", label: "Exploring data sources...", done: false }]
    };
    
    let convId = activeConvId;
    if (!convId) {
      const userMsg: Message = { 
        id: crypto.randomUUID(), 
        role: "user", 
        content: `Research query: "${query}"`, 
        timestamp: new Date() 
      };
      convId = createConversation(userMsg);
    }
    addMessage(convId!, progressMsg);
    
    try {
      // Get enabled research integration IDs
      const researchIntegrationIds = enabledIntegrations
        .filter(i => ['arxiv', 'google-scholar', 'wikipedia'].includes(i.id))
        .map(i => i.id);
      
      if (researchIntegrationIds.length === 0) return;
      
      // Update progress message
      const updateProgress = (status: string) => {
        const updatedMsg: Message = {
          id: progressMsg.id,
          role: "assistant",
          content: "",
          timestamp: new Date(),
          blocks: [{ type: "status", label: status, done: false }]
        };
        addMessage(convId!, updatedMsg);
      };
      
      if (bypassAI) {
        // Bypass AI and show raw Wikipedia data
        updateProgress("Getting raw Wikipedia data...");
        
        // Get raw Wikipedia data directly
        const wikipediaData = await IntegrationService.searchWikipedia(query, 3);
        
        // Format raw data as simple text
        let rawContent = "**Wikipedia Results:**\n\n";
        wikipediaData.forEach((result, index) => {
          rawContent += `${index + 1}. **${result.title}**\n`;
          rawContent += `**Source:** ${result.source}\n`;
          rawContent += `**Summary:** ${result.summary}\n`;
          rawContent += `**Link:** ${result.link}\n\n`;
        });
        
        const assistantMsg: Message = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: rawContent,
          timestamp: new Date(),
          blocks: [{ 
            type: "status", 
            label: `Raw Wikipedia data from ${wikipediaData.length} articles`, 
            done: true 
          }]
        };
        
        addMessage(convId!, assistantMsg);
      } else {
        // Normal AI processing flow
        // Search across all enabled integrations and get AI response
        const aiResponse = await IntegrationService.searchAllIntegrations(
          researchIntegrationIds, 
          query, 
          3,
          updateProgress
        );
        
        // Final response with AI-processed results
        const assistantMsg: Message = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: aiResponse,
          timestamp: new Date(),
          blocks: [{ 
            type: "status", 
            label: `AI-processed results from ${researchIntegrationIds.length} sources`, 
            done: true 
          }]
        };
        
        addMessage(convId!, assistantMsg);
      }
    } catch (error) {
      console.error('Integration search error:', error);
      
      // Fallback message
      const errorMsg: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "I encountered an error while processing your research query. Please ensure Ollama is running with Gemma3:1B model.",
        timestamp: new Date(),
        blocks: [{ type: "status", label: "Processing failed", done: false }]
      };
      
      addMessage(convId!, errorMsg);
    } finally {
      setIsSearching(false);
    }
  };

  const handleTradingViewQuery = async (query: string) => {
    const tvResponse = createTradingViewResponse(query);
    if (!tvResponse) return false;

    const symbol = tvResponse.blocks.find((b) => b.type === "chart")?.chartSymbol;
    if (!symbol) return false;

    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: query, timestamp: new Date() };
    let convId = activeConvId;
    if (!convId) convId = createConversation(userMsg);
    else addMessage(convId, userMsg);
    const currentConvId = convId;

    setInput("");
    setIsTyping(true);
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    try {
      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "",
        timestamp: new Date(),
        blocks: tvResponse.blocks.filter((b) => b.type === "chart"),
      });
    } finally {
      setIsTyping(false);
    }

    return true;
  };

  const handleGithubQuery = async (query: string) => {
    const githubEnabled = enabledIntegrations.some((i) => i.id === "github");
    if (!githubEnabled) return false;

    const target = extractGithubTarget(query);
    if (!target) return false;

    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: query, timestamp: new Date() };
    let convId = activeConvId;
    if (!convId) convId = createConversation(userMsg);
    else addMessage(convId, userMsg);
    const currentConvId = convId;

    setInput("");
    setIsTyping(true);
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    try {
      const status = await IntegrationService.checkGithubStatus();
      if (!status.configured) {
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "GitHub token is not configured on backend. Add `GITHUB_TOKEN` in `.env` and restart server.",
          timestamp: new Date(),
          blocks: [{ type: "status", label: "GitHub integration unavailable", done: false }],
        });
        return true;
      }

      const repo = await IntegrationService.getGithubRepo(target.owner, target.repo);
      const isFileMode = Boolean(target.path);
      const analysis = isFileMode
        ? await IntegrationService.analyzeGithubFile(
            target.owner,
            target.repo,
            target.path as string,
            query
          )
        : await IntegrationService.analyzeGithubRepo(target.owner, target.repo, query);

      const content = `### ${repo.full_name}

${repo.description || "No description provided."}

- Stars: **${repo.stargazers_count}**
- Forks: **${repo.forks_count}**
- Open Issues: **${repo.open_issues_count}**
- Language: **${repo.language || "Unknown"}**
- Analysis Scope: **${
        isFileMode
          ? `File \`${(analysis as any).path}\``
          : `${(analysis as any).filesAnalyzed} files snapshot`
      }**

${(analysis as any).analysis}
`;

      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content,
        timestamp: new Date(),
        blocks: [
          { type: "status", label: "Connected to GitHub API", done: true },
          { type: "tool", label: `Fetched ${repo.full_name}`, done: true, expandable: true },
          {
            type: "tool",
            label: isFileMode
              ? `Analyzed ${(analysis as any).path} with Ollama`
              : `Analyzed ${(analysis as any).filesAnalyzed} repo files with Ollama`,
            done: true,
            expandable: true,
          },
        ],
      });
      return true;
    } catch (error) {
      console.error("GitHub integration error:", error);
      const e = error as Error & { status?: number; details?: any };
      const detailText = e.details ? `\n\nDetails: \`${JSON.stringify(e.details)}\`` : "";
      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content:
          `GitHub request failed: **${e.message || "Unknown error"}**${detailText}\n\n` +
          "Check: backend running, token access, repo/path correctness, and rate limits.",
        timestamp: new Date(),
        blocks: [{ type: "status", label: "GitHub integration failed", done: false }],
      });
      return true;
    } finally {
      setIsTyping(false);
    }
  };

  const openExcelEditor = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const sheetOrder = workbook.SheetNames || [];
    const data: Record<string, ExcelSheetGrid> = {};

    for (const sheet of sheetOrder) {
      const ws = workbook.Sheets[sheet];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) as (string | number | boolean | null)[][];
      data[sheet] = rows.map((row) => row.map((cell) => (cell == null ? "" : String(cell))));
    }

    setExcelFileName(file.name);
    setExcelSheetOrder(sheetOrder);
    setExcelActiveSheet(sheetOrder[0] || "");
    setExcelSheetData(data);
    setExcelSessionActive(true);
    setShowExcelEditor(true);
  };

  const updateExcelCell = (sheet: string, rowIdx: number, colIdx: number, value: string) => {
    setExcelSheetData((prev) => {
      const copy = { ...prev };
      const grid = (copy[sheet] || []).map((r) => [...r]);
      while (grid.length <= rowIdx) grid.push([]);
      while ((grid[rowIdx] || []).length <= colIdx) grid[rowIdx].push("");
      grid[rowIdx][colIdx] = value;
      copy[sheet] = grid;
      return copy;
    });
  };

  const removeTopRowsFromSheet = (sheet: string, count: number) => {
    if (!count || count < 1) return;
    setExcelSheetData((prev) => {
      const copy = { ...prev };
      const grid = (copy[sheet] || []).map((r) => [...r]);
      if (grid.length <= 1) return prev;
      const header = grid[0];
      const body = grid.slice(1 + count);
      copy[sheet] = [header, ...body];
      return copy;
    });
  };

  const removeRowFromSheet = (sheet: string, rowNumber: number) => {
    if (!rowNumber || rowNumber < 1) return;
    setExcelSheetData((prev) => {
      const copy = { ...prev };
      const grid = (copy[sheet] || []).map((r) => [...r]);
      const idx = rowNumber - 1;
      if (idx < 0 || idx >= grid.length) return prev;
      grid.splice(idx, 1);
      copy[sheet] = grid;
      return copy;
    });
  };

  const addRowToSheet = (sheet: string, values: string[]) => {
    setExcelSheetData((prev) => {
      const copy = { ...prev };
      const grid = (copy[sheet] || []).map((r) => [...r]);
      grid.push(values);
      copy[sheet] = grid;
      return copy;
    });
  };

  const getExcelCell = (sheet: string, rowIdx: number, colIdx: number) => {
    const grid = excelSheetData[sheet] || [];
    return grid[rowIdx]?.[colIdx] ?? "";
  };

  const buildExcelFileFromState = () => {
    const wb = XLSX.utils.book_new();
    for (const sheet of excelSheetOrder) {
      const grid = excelSheetData[sheet] || [];
      const ws = XLSX.utils.aoa_to_sheet(grid);
      XLSX.utils.book_append_sheet(wb, ws, sheet);
    }
    const outArray = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
    const outName = (excelFileName || "workbook").replace(/\.(xlsx|xls|csv)$/i, "") + "-edited.xlsx";
    return new File([outArray], outName, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  };

  const downloadEditedExcel = () => {
    if (!excelSheetOrder.length) return;
    const wb = XLSX.utils.book_new();
    for (const sheet of excelSheetOrder) {
      const grid = excelSheetData[sheet] || [];
      const ws = XLSX.utils.aoa_to_sheet(grid);
      XLSX.utils.book_append_sheet(wb, ws, sheet);
    }
    const outputName = excelFileName.replace(/\.(xlsx|xls|csv)$/i, "") + "-edited.xlsx";
    XLSX.writeFile(wb, outputName);
  };

  const clearExcelAttachment = () => {
    setExcelSessionActive(false);
    setExcelFileName("");
    setExcelSheetOrder([]);
    setExcelActiveSheet("");
    setExcelSheetData({});
    setShowExcelEditor(false);
    if (excelFileInputRef.current) excelFileInputRef.current.value = "";
  };

  const handleExcelFileUpload = async (file: File) => {
    if (!isExcelEnabled) return;
    if (!file) return;

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: `Uploaded Excel file: ${file.name}`,
      timestamp: new Date(),
    };
    let convId = activeConvId;
    if (!convId) convId = createConversation(userMsg);
    else addMessage(convId, userMsg);
    const currentConvId = convId;

    setIsTyping(true);

    try {
      await openExcelEditor(file);
      const query = input.trim() || "Summarize this spreadsheet and highlight key findings.";
      const result = await IntegrationService.analyzeExcelFile(file, query);
      const sheetPreview = result.sheetSummaries
        .slice(0, 3)
        .map((s) => `- **${s.sheet}**: ${s.rowCount} rows, ${s.colCount} cols`)
        .join("\n");

      const content = `### ${result.fileName}

Sheets: **${result.sheetCount}**  
Total rows: **${result.totalRows}**  
Max columns: **${result.maxColumns}**

${sheetPreview}

${result.analysis}
`;

      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content,
        timestamp: new Date(),
        blocks: [
          { type: "status", label: "Uploaded Excel file", done: true },
          { type: "tool", label: `Parsed ${result.sheetCount} sheets`, done: true, expandable: true },
          { type: "tool", label: `Analyzed with Ollama`, done: true, expandable: true },
        ],
      });
      setInput("");
    } catch (error) {
      console.error("Excel integration error:", error);
      const e = error as Error & { status?: number };
      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: `Excel analysis failed: **${e.message || "Unknown error"}**`,
        timestamp: new Date(),
        blocks: [{ type: "status", label: "Excel integration failed", done: false }],
      });
    } finally {
      setIsTyping(false);
      if (excelFileInputRef.current) excelFileInputRef.current.value = "";
    }
  };

  const handleExcelCommand = async (query: string) => {
    if (!isExcelEnabled) return false;
    if (!query.trim().toLowerCase().startsWith("excel")) return false;

    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: query.trim(), timestamp: new Date() };
    let convId = activeConvId;
    if (!convId) convId = createConversation(userMsg);
    else addMessage(convId, userMsg);
    const currentConvId = convId;

    const hasWorkbook = excelSheetOrder.length > 0;
    const sub = query.trim().slice(5).trim();

    if (!hasWorkbook && !/^help$/i.test(sub)) {
      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "No Excel file loaded. Enable Excel integration and upload a file first.",
        timestamp: new Date(),
        blocks: [{ type: "status", label: "Excel command failed", done: false }],
      });
      return true;
    }

    const sendExcelReply = (content: string, done = true) => {
      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content,
        timestamp: new Date(),
        blocks: [{ type: "status", label: "Excel command executed", done }],
      });
    };

    if (/^help$/i.test(sub) || sub.length === 0) {
      setExcelSessionActive(true);
      sendExcelReply(
        `Excel commands:\n\n` +
          `- \`excel sheets\`\n` +
          `- \`excel get <sheet> <cell>\` (example: \`excel get Sheet1 B2\`)\n` +
          `- \`excel set <sheet> <cell> <value>\` (example: \`excel set Sheet1 C4 1200\`)\n` +
          `- \`excel move <sheet> <fromCell> <toCell>\`\n` +
          `- \`excel analyze [question]\` (AI analysis of current edited workbook)\n` +
          `- \`excel download\``
      );
      return true;
    }

    if (/^sheets$/i.test(sub)) {
      sendExcelReply(`Loaded sheets:\n${excelSheetOrder.map((s) => `- ${s}`).join("\n")}`);
      return true;
    }

    if (/^download$/i.test(sub)) {
      downloadEditedExcel();
      setExcelSessionActive(true);
      sendExcelReply("Downloaded edited workbook.");
      return true;
    }

    const getMatch = sub.match(/^get\s+("[^"]+"|\S+)\s+([A-Za-z]+[0-9]+)$/i);
    if (getMatch) {
      const sheetRaw = getMatch[1];
      const sheet = sheetRaw.replace(/^"|"$/g, "");
      const ref = cellRefToIndexes(getMatch[2]);
      if (!excelSheetData[sheet] || !ref) {
        sendExcelReply("Invalid sheet or cell reference.", false);
        return true;
      }
      const value = getExcelCell(sheet, ref.rowIdx, ref.colIdx);
      sendExcelReply(`\`${sheet} ${getMatch[2].toUpperCase()}\` = **${value || "(empty)"}**`);
      return true;
    }

    const setMatch = sub.match(/^set\s+("[^"]+"|\S+)\s+([A-Za-z]+[0-9]+)\s+([\s\S]+)$/i);
    if (setMatch) {
      const sheetRaw = setMatch[1];
      const sheet = sheetRaw.replace(/^"|"$/g, "");
      const ref = cellRefToIndexes(setMatch[2]);
      const value = setMatch[3];
      if (!excelSheetData[sheet] || !ref) {
        sendExcelReply("Invalid sheet or cell reference.", false);
        return true;
      }
      updateExcelCell(sheet, ref.rowIdx, ref.colIdx, value);
      setExcelSessionActive(true);
      sendExcelReply(`Updated \`${sheet} ${setMatch[2].toUpperCase()}\` to **${value}**.`);
      return true;
    }

    const moveMatch = sub.match(/^move\s+("[^"]+"|\S+)\s+([A-Za-z]+[0-9]+)\s+([A-Za-z]+[0-9]+)$/i);
    if (moveMatch) {
      const sheetRaw = moveMatch[1];
      const sheet = sheetRaw.replace(/^"|"$/g, "");
      const from = cellRefToIndexes(moveMatch[2]);
      const to = cellRefToIndexes(moveMatch[3]);
      if (!excelSheetData[sheet] || !from || !to) {
        sendExcelReply("Invalid sheet or cell reference.", false);
        return true;
      }
      const value = getExcelCell(sheet, from.rowIdx, from.colIdx);
      updateExcelCell(sheet, to.rowIdx, to.colIdx, value);
      updateExcelCell(sheet, from.rowIdx, from.colIdx, "");
      setExcelSessionActive(true);
      sendExcelReply(
        `Moved value from \`${sheet} ${moveMatch[2].toUpperCase()}\` to \`${sheet} ${moveMatch[3].toUpperCase()}\`.`
      );
      return true;
    }

    const analyzeMatch = sub.match(/^analyze(?:\s+([\s\S]+))?$/i);
    if (analyzeMatch) {
      setIsTyping(true);
      try {
        const file = buildExcelFileFromState();
        const question = analyzeMatch[1]?.trim() || "Analyze the current edited workbook.";
        const result = await IntegrationService.analyzeExcelFile(file, question);
        setExcelSessionActive(true);
        sendExcelReply(result.analysis);
      } catch (error) {
        const e = error as Error;
        sendExcelReply(`Excel analyze failed: ${e.message || "Unknown error"}`, false);
      } finally {
        setIsTyping(false);
      }
      return true;
    }

    sendExcelReply("Unknown Excel command. Use `excel help`.", false);
    return true;
  };

  const handleExcelFollowup = async (query: string) => {
    if (!isExcelEnabled || !excelSessionActive || excelSheetOrder.length === 0) return false;
    const trimmed = query.trim();
    const lower = trimmed.toLowerCase();

    if (lower === "exit excel" || lower === "close excel") {
      setExcelSessionActive(false);
      const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: trimmed, timestamp: new Date() };
      let convId = activeConvId;
      if (!convId) convId = createConversation(userMsg);
      else addMessage(convId, userMsg);
      addMessage(convId!, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "Exited Excel session mode.",
        timestamp: new Date(),
      });
      return true;
    }

    // Ignore slash commands and explicit integration flows
    if (trimmed.startsWith("/") || GITHUB_REPO_RE.test(trimmed) || TRADINGVIEW_PROMPT_RE.test(trimmed)) {
      return false;
    }

    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: trimmed, timestamp: new Date() };
    let convId = activeConvId;
    if (!convId) convId = createConversation(userMsg);
    else addMessage(convId, userMsg);
    const currentConvId = convId;

    const activeSheet = excelActiveSheet || excelSheetOrder[0];
    const replyOp = (content: string, done = true) => {
      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content,
        timestamp: new Date(),
        blocks: [{ type: "status", label: "Excel edit applied", done }],
      });
    };

    // Natural-language edit handlers before AI analysis fallback
    const removeTopMatch = trimmed.match(/\b(remove|delete)\s+top\s+(\d+)\b/i);
    if (removeTopMatch) {
      const count = Number(removeTopMatch[2]);
      removeTopRowsFromSheet(activeSheet, count);
      setShowExcelEditor(true);
      setExcelSessionActive(true);
      replyOp(`Removed top **${count}** rows from **${activeSheet}**. Preview opened. Use **Download Edited** to export.`);
      return true;
    }

    const removeRowMatch = trimmed.match(/\b(remove|delete)\s+row\s+(\d+)\b/i);
    if (removeRowMatch) {
      const rowNum = Number(removeRowMatch[2]);
      removeRowFromSheet(activeSheet, rowNum);
      setShowExcelEditor(true);
      setExcelSessionActive(true);
      replyOp(`Removed row **${rowNum}** from **${activeSheet}**. Preview opened. Use **Download Edited** to export.`);
      return true;
    }

    const addRowMatch = trimmed.match(/\badd\s+row(?:\s*(?:with|:)\s*(.+))?$/i);
    if (addRowMatch) {
      const payload = (addRowMatch[1] || "").trim();
      const values = payload ? payload.split(",").map((v) => v.trim()) : [""];
      addRowToSheet(activeSheet, values);
      setShowExcelEditor(true);
      setExcelSessionActive(true);
      replyOp(`Added a row to **${activeSheet}**. Preview opened. Use **Download Edited** to export.`);
      return true;
    }

    const setCellMatch = trimmed.match(/\b(set|edit|change)\s+([A-Za-z]+[0-9]+)\s+(?:to\s+)?([\s\S]+)$/i);
    if (setCellMatch) {
      const ref = cellRefToIndexes(setCellMatch[2]);
      const value = setCellMatch[3].trim();
      if (!ref) {
        replyOp("Invalid cell reference. Example: `change B2 to 1200`", false);
        return true;
      }
      updateExcelCell(activeSheet, ref.rowIdx, ref.colIdx, value);
      setShowExcelEditor(true);
      setExcelSessionActive(true);
      replyOp(`Updated **${activeSheet} ${setCellMatch[2].toUpperCase()}** to **${value}**. Preview opened.`);
      return true;
    }

    const moveCellMatch = trimmed.match(/\bmove\s+([A-Za-z]+[0-9]+)\s+(?:to|into)\s+([A-Za-z]+[0-9]+)\b/i);
    if (moveCellMatch) {
      const from = cellRefToIndexes(moveCellMatch[1]);
      const to = cellRefToIndexes(moveCellMatch[2]);
      if (!from || !to) {
        replyOp("Invalid cell reference. Example: `move A2 to D2`", false);
        return true;
      }
      const value = getExcelCell(activeSheet, from.rowIdx, from.colIdx);
      updateExcelCell(activeSheet, to.rowIdx, to.colIdx, value);
      updateExcelCell(activeSheet, from.rowIdx, from.colIdx, "");
      setShowExcelEditor(true);
      setExcelSessionActive(true);
      replyOp(`Moved value from **${moveCellMatch[1].toUpperCase()}** to **${moveCellMatch[2].toUpperCase()}** in **${activeSheet}**.`);
      return true;
    }

    setIsTyping(true);
    try {
      const file = buildExcelFileFromState();
      const result = await IntegrationService.analyzeExcelFile(file, trimmed || "Analyze this workbook.");
      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: result.analysis,
        timestamp: new Date(),
        blocks: [{ type: "status", label: "Excel follow-up processed", done: true }],
      });
      return true;
    } catch (error) {
      const e = error as Error;
      addMessage(currentConvId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: `Excel follow-up failed: ${e.message || "Unknown error"}`,
        timestamp: new Date(),
        blocks: [{ type: "status", label: "Excel follow-up failed", done: false }],
      });
      return true;
    } finally {
      setIsTyping(false);
    }
  };

  const handleSubmit = async () => {
    if (!input.trim() || isTyping) return;
    const userInput = input.trim();
    const history: ChatTurn[] = messages.map((m) => ({ role: m.role, content: m.content }));
    const shouldRunCriticalPlan = shouldGenerateCriticalPlan(userInput, agentMode);

    if (userInput.toLowerCase() === "/ollama") {
      const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: userInput, timestamp: new Date() };
      let convId = activeConvId;
      if (!convId) convId = createConversation(userMsg);
      else addMessage(convId, userMsg);
      const currentConvId = convId;

      setInput("");
      setIsTyping(true);
      if (textareaRef.current) textareaRef.current.style.height = "auto";

      try {
        const [backendOk, modelOk] = await Promise.all([
          IntegrationService.checkHealth(),
          IntegrationService.checkAIAvailability(),
        ]);
        const statusText = [
          `Backend API: **${backendOk ? "Online" : "Offline"}**`,
          `Ollama gemma3:1b: **${modelOk ? "Available" : "Unavailable"}**`,
          "",
          "Run `npm run dev:full` to start backend + frontend together.",
        ].join("\n");
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: statusText,
          timestamp: new Date(),
          blocks: [{ type: "status", label: "Checked Ollama and backend status", done: backendOk && modelOk }],
        });
      } catch (error) {
        console.error("Ollama status check failed:", error);
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Status check failed. Start backend with `npm run server` or `npm run dev:full`.",
          timestamp: new Date(),
        });
      } finally {
        setIsTyping(false);
      }
      return;
    }

    if (userInput.toLowerCase() === "/summary") {
      const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: userInput, timestamp: new Date() };
      let convId = activeConvId;
      if (!convId) convId = createConversation(userMsg);
      else addMessage(convId, userMsg);
      const currentConvId = convId;

      setInput("");
      setIsTyping(true);
      if (textareaRef.current) textareaRef.current.style.height = "auto";

      try {
        const summary = await IntegrationService.summarizeConversation(history);
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: summary,
          timestamp: new Date(),
          blocks: [{ type: "status", label: "Conversation summary generated", done: true }],
        });
      } catch (error) {
        console.error("Summary command failed:", error);
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Unable to summarize this conversation right now.",
          timestamp: new Date(),
        });
      } finally {
        setIsTyping(false);
      }
      return;
    }

    const handledExcelCommand = await handleExcelCommand(userInput);
    if (handledExcelCommand) return;
    const handledExcelFollowup = await handleExcelFollowup(userInput);
    if (handledExcelFollowup) return;

    const handledGithub = await handleGithubQuery(userInput);
    if (handledGithub) return;

    if (agentMode === "plan") {
      const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: userInput, timestamp: new Date() };
      let convId = activeConvId;
      if (!convId) convId = createConversation(userMsg);
      else addMessage(convId, userMsg);
      const currentConvId = convId;

      setInput("");
      setIsTyping(true);
      if (textareaRef.current) textareaRef.current.style.height = "auto";

      try {
        const modelReply = await IntegrationService.simpleModelChat(userInput, history);
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: modelReply,
          timestamp: new Date(),
        });
      } catch (error) {
        console.error("Plan mode simple chat failed:", error);
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Simple chat failed. Verify Ollama and backend server are running.",
          timestamp: new Date(),
        });
      } finally {
        setIsTyping(false);
      }
      return;
    }
    
    // Always prioritize critical execution planning requests.
    // This is the most actionable path for high-stakes prompts.
    if (shouldRunCriticalPlan) {
      const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: userInput, timestamp: new Date() };
      let convId = activeConvId;
      if (!convId) convId = createConversation(userMsg);
      else addMessage(convId, userMsg);
      const currentConvId = convId;

      setInput("");
      setIsTyping(true);
      if (textareaRef.current) textareaRef.current.style.height = "auto";

      try {
        const plan = await IntegrationService.generateCriticalActionPlan(userInput);
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: plan.summary,
          timestamp: new Date(),
          blocks: [
            { type: "status", label: "Analyzing urgency and operational risk", done: true },
            { type: "critical-plan", label: "Critical Action Plan", criticalPlan: plan, done: true },
          ],
        });
      } catch (error) {
        console.error("Critical plan generation failed:", error);
        addMessage(currentConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "I couldn't generate a critical plan right now. Please verify local server and Ollama (gemma3:1b) are running.",
          timestamp: new Date(),
          blocks: [{ type: "status", label: "Critical plan generation failed", done: false }],
        });
      } finally {
        setIsTyping(false);
      }
      return;
    }

    const handledTradingView = await handleTradingViewQuery(userInput);
    if (handledTradingView) return;
    
    // Check if we have enabled research integrations and this might be a search query
    const researchIntegrations = enabledIntegrations.filter(i => ['arxiv', 'google-scholar', 'wikipedia'].includes(i.id));
    
    if (researchIntegrations.length > 0 && userInput.length > 2) {
      // Trigger integration search for any query when research integrations are enabled
      await handleIntegrationSearch(userInput);
      setInput("");
      return;
    }
    
    // Normal chat flow
    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: userInput, timestamp: new Date() };
    let convId = activeConvId;
    if (!convId) convId = createConversation(userMsg);
    else addMessage(convId, userMsg);
    const currentConvId = convId;
    setInput("");
    setIsTyping(true);
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    setTimeout(() => {
      const pool = RICH_RESPONSES;
      const resp = pool[Math.floor(Math.random() * pool.length)];
      addMessage(currentConvId, { id: crypto.randomUUID(), role: "assistant", content: resp.content, timestamp: new Date(), blocks: resp.blocks });
      setIsTyping(false);
    }, 1500 + Math.random() * 1000);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSubmit(); }
  };

  const handleTextareaInput = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + "px";
    }
  };

  const handleNewChat = () => { setActiveConvId(null); setInput(""); setShowHistory(false); };

  const handleDeleteConv = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConvId === id) setActiveConvId(null);
  };

  const isEmpty = messages.length === 0;

  return (
    <div className="flex h-screen bg-background">
      {/* History Sidebar */}
      <AnimatePresence>
        {showHistory && (
          <HistorySidebar
            conversations={conversations}
            activeId={activeConvId}
            onSelect={(id) => { setActiveConvId(id); setShowHistory(false); }}
            onDelete={handleDeleteConv}
            onClose={() => setShowHistory(false)}
            onNewChat={handleNewChat}
          />
        )}
      </AnimatePresence>

      {/* Settings Panel */}
      <AnimatePresence>{showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}</AnimatePresence>

      {/* Integrations Panel */}
      <AnimatePresence>
        {showIntegrations && (
          <IntegrationsPanel
            integrations={integrations}
            onToggle={toggleIntegration}
            onClose={() => setShowIntegrations(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showExcelEditor && (
          <ExcelEditorModal
            fileName={excelFileName}
            sheetOrder={excelSheetOrder}
            activeSheet={excelActiveSheet}
            sheetData={excelSheetData}
            onClose={() => setShowExcelEditor(false)}
            onSelectSheet={setExcelActiveSheet}
            onUpdateCell={updateExcelCell}
            onDownload={downloadEditedExcel}
          />
        )}
      </AnimatePresence>

      {/* Main Chat */}
      <div className="flex flex-1 flex-col">
        {/* Header — only VERITAS title + 3-dot */}
        <header className="flex items-center justify-between px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/icon.png"
              alt="Veritas logo"
              className="h-9 w-9 rounded-sm object-contain"
              onError={(event) => {
                const img = event.currentTarget;
                if (!img.src.endsWith("/logo.png")) img.src = "/logo.png";
              }}
            />
            <h1 className="font-mono text-sm font-semibold tracking-tight text-foreground">VERITAS</h1>
            {activeConv && (
              <>
                <div className="h-4 w-px bg-divider" />
                <span className="max-w-[200px] truncate text-xs text-muted-foreground">{activeConv.title}</span>
              </>
            )}
          </div>

          {/* 3-dot menu only */}
          <div className="relative" ref={moreRef}>
            <button onClick={() => setShowMoreMenu(!showMoreMenu)} className="flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-hover">
              <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
            </button>
            <AnimatePresence>
              {showMoreMenu && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="absolute right-0 top-10 z-50 w-52 rounded-lg border border-border bg-elevated py-1 shadow-lg">
                  <button onClick={() => { handleNewChat(); setShowMoreMenu(false); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-xs text-foreground transition-colors hover:bg-hover">
                    <Plus className="h-3.5 w-3.5 text-muted-foreground" /> New Chat
                  </button>
                  <button onClick={() => { setShowHistory(true); setShowMoreMenu(false); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-xs text-foreground transition-colors hover:bg-hover">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground" /> History
                  </button>
                  <button onClick={() => { setShowSettings(true); setShowMoreMenu(false); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-xs text-foreground transition-colors hover:bg-hover">
                    <Settings className="h-3.5 w-3.5 text-muted-foreground" /> Settings
                  </button>
                  <div className="my-1 h-px bg-divider" />
                  <button onClick={() => { setShowIntegrations(true); setShowMoreMenu(false); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-xs text-foreground transition-colors hover:bg-hover">
                    <Puzzle className="h-3.5 w-3.5 text-muted-foreground" /> App Integrations
                    {enabledIntegrations.length > 0 && (
                      <span className="ml-auto rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
                        {enabledIntegrations.length}
                      </span>
                    )}
                  </button>
                  <div className="my-1 h-px bg-divider" />
                  <div className="px-3 py-2">
                    <div className="text-xs font-medium text-muted-foreground mb-2">Text Format</div>
                    <div className="flex gap-1">
                      <button 
                        onClick={() => { setTextFormat("light"); setShowMoreMenu(false); }} 
                        className={`flex-1 px-2 py-1 text-xs rounded transition-colors ${
                          textFormat === "light"
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-secondary-foreground hover:bg-hover"
                        }`}
                      >
                        Light
                      </button>
                      <button 
                        onClick={() => { setTextFormat("dark"); setShowMoreMenu(false); }} 
                        className={`flex-1 px-2 py-1 text-xs rounded transition-colors ${
                          textFormat === "dark"
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-secondary-foreground hover:bg-hover"
                        }`}
                      >
                        Dark
                      </button>
                      <button
                        onClick={() => { setTextFormat("simple"); setShowMoreMenu(false); }}
                        className={`flex-1 px-2 py-1 text-xs rounded transition-colors ${
                          textFormat === "simple"
                            ? "bg-black text-white"
                            : "bg-secondary text-secondary-foreground hover:bg-hover"
                        }`}
                      >
                        Simple
                      </button>
                    </div>
                    <div className="my-1 h-px bg-divider" />
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => { setBypassAI(!bypassAI); setShowMoreMenu(false); }} 
                        className={`flex-1 px-2 py-1 text-xs rounded transition-colors ${
                          bypassAI 
                            ? 'bg-orange-500 text-white' 
                            : 'bg-secondary text-secondary-foreground hover:bg-hover'
                        }`}
                      >
                        {bypassAI ? 'Raw Data' : 'AI Process'}
                      </button>
                    </div>
                  </div>
                  {activeConvId && (
                    <>
                      <div className="my-1 h-px bg-divider" />
                      <button onClick={() => { handleDeleteConv(activeConvId); setShowMoreMenu(false); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-xs text-destructive transition-colors hover:bg-hover">
                        <Trash2 className="h-3.5 w-3.5" /> Delete Chat
                      </button>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          {isEmpty ? <EmptyState /> : (
            <div className={`mx-auto max-w-3xl px-4 py-6 ${
              textFormat === "dark"
                ? "bg-slate-900 text-slate-100"
                : textFormat === "simple"
                  ? "text-zinc-800"
                  : ""
            }`}>
              <AnimatePresence initial={false}>
                {messages.map((msg) => (
                  <div key={msg.id} className={`mb-4 ${
                    textFormat === "dark"
                      ? "text-slate-100"
                      : textFormat === "simple"
                        ? "text-zinc-900"
                        : ""
                  }`}>
                    <MessageBubble key={msg.id} message={msg} textFormat={textFormat} />
                  </div>
                ))}
              </AnimatePresence>
              {isTyping && <TypingIndicator />}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input */}
        <div className="bg-background px-4 pb-5 pt-3">
          <div className="mx-auto max-w-3xl">
            <div className="relative rounded-lg border border-border bg-elevated shadow-sm transition-shadow focus-within:border-foreground/20 focus-within:shadow-md">
              {isExcelEnabled && excelFileName && (
                <div className="flex items-center justify-between border-b border-divider px-3 py-2">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Paperclip className="h-3.5 w-3.5" />
                    <span className="font-medium text-foreground">{excelFileName}</span>
                    {excelSessionActive && <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px]">Excel Session</span>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setShowExcelEditor(true)}
                      className="rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-hover hover:text-foreground"
                      title="Preview file"
                    >
                      Preview
                    </button>
                    <button
                      onClick={clearExcelAttachment}
                      className="rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-hover hover:text-foreground"
                      title="Remove attachment"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onInput={handleTextareaInput}
                onKeyDown={handleKeyDown}
                placeholder="Query Veritas..."
                rows={1}
                className="w-full resize-none bg-transparent px-4 py-3 pr-12 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <div className="flex items-center justify-between px-3 pb-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Agent / Plan selector */}
                  <div className="relative" ref={modeRef}>
                    <button onClick={() => setShowModeMenu(!showModeMenu)} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-hover hover:text-foreground">
                      {agentMode === "agent" ? "Agent" : "Plan"}
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    <AnimatePresence>
                      {showModeMenu && (
                        <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} className="absolute bottom-8 left-0 z-50 w-36 rounded-lg border border-border bg-elevated py-1 shadow-lg">
                          {(["agent", "plan"] as const).map((mode) => (
                            <button key={mode} onClick={() => { setAgentMode(mode); setShowModeMenu(false); }} className={`flex w-full items-center gap-2 px-3 py-2 text-xs capitalize transition-colors hover:bg-hover ${agentMode === mode ? "text-foreground font-medium" : "text-muted-foreground"}`}>
                              <div className={`h-1.5 w-1.5 rounded-full ${agentMode === mode ? "bg-foreground" : "bg-transparent"}`} />
                              {mode}
                            </button>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Enabled integrations as pills */}
                  {enabledIntegrations.length > 0 && (
                    <>
                      <span className="text-xs text-muted-foreground">·</span>
                      {enabledIntegrations.map((intg) => (
                        <button
                          key={intg.id}
                          onClick={() => toggleIntegration(intg.id)}
                          className={`group flex items-center justify-center rounded-full border border-border p-1 transition-colors hover:bg-hover ${
                            ['arxiv', 'google-scholar', 'wikipedia'].includes(intg.id) 
                              ? 'bg-primary/10 hover:bg-primary/20' 
                              : 'bg-secondary hover:bg-hover'
                          }`}
                          title={`${intg.name} connected · Click to disconnect`}
                        >
                          <img
                            src={intg.logo}
                            alt={intg.name}
                            className={['arxiv', 'google-scholar', 'wikipedia'].includes(intg.id) ? "h-4 w-4 object-contain" : "h-3.5 w-3.5 object-contain"}
                            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                          />
                        </button>
                      ))}
                    </>
                  )}

                  
                  <span className="text-xs text-muted-foreground">·</span>
                  <span className="font-mono text-xs font-medium text-muted-foreground">Veritas 1.0</span>
                </div>
                <div className="flex items-center gap-1">
                  {isExcelEnabled && (
                    <>
                      <input
                        ref={excelFileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleExcelFileUpload(file);
                        }}
                      />
                      <button
                        onClick={() => excelFileInputRef.current?.click()}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
                        title="Upload Excel file"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setShowExcelEditor(true)}
                        disabled={!excelFileName}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-hover hover:text-foreground disabled:opacity-40"
                        title="Preview Excel file"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={handleSubmit}
                    disabled={!input.trim() || isTyping}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-opacity disabled:opacity-30"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Empty State ─────────────────────────────────────────────────────────────

const EmptyState = () => (
  <div className="flex h-full flex-col items-center justify-center px-4">
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="text-center">
      <h2 className="mb-2 font-mono text-lg font-semibold tracking-tight text-foreground">VERITAS LAYER</h2>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        Truth verification system. Query with precision.<br />Every response is deterministic and auditable.
      </p>
      <div className="mt-8 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {["Analyze sign-up funnel metrics", "Audit data pipeline integrity", "Cross-reference Q4 projections", "Verify compliance assertions"].map((s) => (
          <button key={s} className="rounded-lg border border-border bg-elevated px-4 py-3 text-left text-xs text-muted-foreground transition-all hover:border-foreground/20 hover:bg-hover hover:text-foreground">{s}</button>
        ))}
      </div>
    </motion.div>
  </div>
);

// ─── Message Bubble ──────────────────────────────────────────────────────────

const MessageBubble = ({ message, textFormat }: { message: Message; textFormat: TextFormat }) => {
  const isUser = message.role === "user";
  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className={`flex justify-end ${textFormat === "simple" ? "mb-8" : "mb-6"}`}
      >
        <div className="max-w-[85%]">
          <div className={`rounded-lg px-4 py-3 text-sm leading-relaxed ${
            textFormat === "dark"
              ? "bg-slate-700 text-slate-50"
              : textFormat === "simple"
                ? "bg-transparent p-0 text-base leading-8 text-zinc-800"
                : "bg-primary text-primary-foreground"
          }`}>{message.content}</div>
          <span className={`mt-1 block text-right text-[10px] ${
            textFormat === "dark"
              ? "text-slate-400"
              : textFormat === "simple"
                ? "text-zinc-500"
                : "text-tertiary"
          }`}>{message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
      </motion.div>
    );
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={textFormat === "simple" ? "mb-8" : "mb-6"}
    >
      {message.blocks?.map((block, i) => <RichBlockRenderer key={i} block={block} textFormat={textFormat} />)}
      {message.content && (
        <div className={`mt-2 rounded-lg px-4 py-3 text-sm leading-relaxed ${
          textFormat === "dark"
            ? "border border-slate-700 bg-slate-800/80 text-slate-100"
            : textFormat === "simple"
              ? "bg-transparent p-0 text-base leading-8 text-zinc-800"
              : "bg-secondary text-secondary-foreground"
        }`}>
          <div className={`prose prose-sm max-w-none ${
            textFormat === "dark"
              ? "prose-invert prose-headings:text-slate-50 prose-p:text-slate-200"
            : textFormat === "simple"
                ? "prose-zinc prose-lg prose-headings:text-zinc-800 prose-p:text-zinc-800"
                : "prose-neutral prose-headings:text-foreground prose-p:text-foreground/90"
          }`}><ReactMarkdown>{message.content}</ReactMarkdown></div>
        </div>
      )}
      <span className={`mt-1 block text-[10px] ${
        textFormat === "dark"
          ? "text-slate-400"
          : textFormat === "simple"
            ? "text-zinc-500"
            : "text-tertiary"
      }`}>{message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
    </motion.div>
  );
};

// ─── Rich Block Renderer ─────────────────────────────────────────────────────

const RichBlockRenderer = ({ block, textFormat }: { block: RichBlock; textFormat: TextFormat }) => {
  const [expanded, setExpanded] = useState(false);

  if (block.type === "critical-plan" && block.criticalPlan) {
    const plan = block.criticalPlan;
    const priorityClass =
      plan.priority === "Critical"
        ? "bg-red-500/20 text-red-700 border-red-300"
        : plan.priority === "High"
          ? "bg-orange-500/20 text-orange-700 border-orange-300"
          : plan.priority === "Medium"
            ? "bg-amber-500/20 text-amber-700 border-amber-300"
            : "bg-emerald-500/20 text-emerald-700 border-emerald-300";

    return (
      <div className={`mb-3 rounded-lg border p-4 ${
        textFormat === "dark" ? "border-slate-700 bg-slate-800/80" : "border-border bg-elevated"
      }`}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className={`text-base font-semibold ${textFormat === "dark" ? "text-slate-50" : "text-foreground"}`}>
            {block.label}
          </h3>
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityClass}`}>
            {plan.priority} Priority
          </span>
        </div>

        <div className="mb-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className={textFormat === "dark" ? "text-slate-300" : "text-muted-foreground"}>Risk Score</span>
            <span className={textFormat === "dark" ? "text-slate-100" : "text-foreground"}>{plan.riskScore}/100</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded bg-secondary">
            <div className="h-full bg-red-500" style={{ width: `${Math.max(0, Math.min(100, plan.riskScore))}%` }} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className={`mb-1 text-[11px] font-semibold uppercase tracking-wide ${textFormat === "dark" ? "text-slate-300" : "text-muted-foreground"}`}>
              Immediate
            </p>
            <ul className="space-y-1 text-xs">
              {plan.immediateActions.map((item, idx) => (
                <li key={`${item}-${idx}`} className={textFormat === "dark" ? "text-slate-100" : "text-foreground"}>{idx + 1}. {item}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className={`mb-1 text-[11px] font-semibold uppercase tracking-wide ${textFormat === "dark" ? "text-slate-300" : "text-muted-foreground"}`}>
              Next
            </p>
            <ul className="space-y-1 text-xs">
              {plan.nextActions.map((item, idx) => (
                <li key={`${item}-${idx}`} className={textFormat === "dark" ? "text-slate-100" : "text-foreground"}>{idx + 1}. {item}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className={`mb-1 text-[11px] font-semibold uppercase tracking-wide ${textFormat === "dark" ? "text-slate-300" : "text-muted-foreground"}`}>
              Watchouts
            </p>
            <ul className="space-y-1 text-xs">
              {plan.watchouts.map((item, idx) => (
                <li key={`${item}-${idx}`} className={textFormat === "dark" ? "text-slate-100" : "text-foreground"}>{idx + 1}. {item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  if (block.type === "chart" && block.chartSymbol) {
    const interval = block.chartInterval ?? "60";
    const widgetTheme = textFormat === "dark" ? "dark" : "light";
    const widgetUrl = buildTradingViewUrl(block.chartSymbol, interval, widgetTheme);
    return (
      <div className={`mb-3 rounded-lg border p-4 ${
        textFormat === "dark"
          ? "border-slate-700 bg-slate-800/80"
          : "border-border bg-elevated"
      }`}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className={`text-base font-semibold ${
            textFormat === "dark" ? "text-slate-50" : "text-foreground"
          }`}>{block.chartTitle ?? `${block.chartSymbol} Chart`}</h3>
          <a
            href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(block.chartSymbol)}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-[11px] font-medium text-foreground hover:underline"
          >
            Open in TradingView <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <iframe
          title={`TradingView ${block.chartSymbol}`}
          src={widgetUrl}
          className="h-[420px] w-full rounded-md border border-divider bg-background"
          loading="lazy"
        />
      </div>
    );
  }

  if (block.type === "chart" && block.chartData) {
    const maxVal = Math.max(...block.chartData.map((d) => d.value));
    return (
      <div className={`mb-3 rounded-lg border p-4 ${
        textFormat === 'dark' 
          ? 'border-slate-700 bg-slate-800/80' 
          : 'border-border bg-elevated'
      }`}>
        <h3 className={`mb-4 text-base font-semibold ${
          textFormat === 'dark' ? 'text-slate-50' : 'text-foreground'
        }`}>{block.chartTitle}</h3>
        <div className="flex items-end gap-8 px-4">
          <div className={`flex flex-col justify-between text-[10px] ${
            textFormat === 'dark' ? 'text-slate-300' : 'text-muted-foreground'
          }`} style={{ height: 180 }}>
            {["100%", "75%", "50%", "25%", "0%"].map((l) => <span key={l}>{l}</span>)}
          </div>
          <div className="flex flex-1 items-end justify-around gap-4">
            {block.chartData.map((d) => (
              <div key={d.label} className="flex flex-col items-center gap-2">
                <div className="relative w-24 sm:w-32" style={{ height: 180 }}>
                  <div className={`absolute bottom-0 w-full rounded-t transition-all ${
                    textFormat === 'dark' 
                      ? 'bg-slate-500' 
                      : 'bg-foreground/80'
                  }`} style={{ height: `${(d.value / maxVal) * 100}%` }} />
                </div>
                <span className={`text-xs ${
                  textFormat === 'dark' ? 'text-slate-300' : 'text-muted-foreground'
                }`}>{d.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <div className="h-2.5 w-2.5 rounded-full bg-foreground/80" />
          <span className="text-xs text-muted-foreground">All Users</span>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-divider pt-3">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span>Funnel</span><span className="text-tertiary">|</span><span>Daily, Jan 1 – Mar 2</span><span className="text-tertiary">|</span><span>Veritas 1.0</span>
          </div>
          <button className="flex items-center gap-1 text-[11px] font-medium text-foreground hover:underline">Open in Veritas <ExternalLink className="h-3 w-3" /></button>
        </div>
      </div>
    );
  }

  if (block.type === "tool") {
    return (
      <div className="mb-2">
        <button onClick={() => block.expandable && setExpanded(!expanded)} className="flex w-full items-center justify-between rounded-lg border border-border bg-elevated px-3 py-2.5 text-left transition-colors hover:bg-hover">
          <div className="flex items-center gap-2">
            {block.done ? <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground" /> : <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
            <span className="text-xs font-medium text-foreground">{block.label}</span>
          </div>
          {block.expandable && <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />}
        </button>
        <AnimatePresence>
          {expanded && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="rounded-b-lg border border-t-0 border-border bg-sunken px-3 py-2 text-[11px] text-muted-foreground">
                <p>Query executed successfully. Retrieved 3 result sets from the data source.</p>
                <p className="mt-1 font-mono text-[10px] text-tertiary">Duration: 230ms · Cache: HIT</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  if (block.type === "search") {
    return <div className="mb-2 flex items-center gap-2 px-1 text-xs text-muted-foreground"><Search className="h-3 w-3" /><span>{block.label}</span></div>;
  }

  if (block.type === "news") {
    const items = (block.newsItems || []).slice(0, 5);
    return (
      <div className={`mb-3 rounded-lg border p-4 ${
        textFormat === "dark" ? "border-slate-700 bg-slate-800/80" : "border-border bg-elevated"
      }`}>
        <h3 className={`mb-3 text-base font-semibold ${textFormat === "dark" ? "text-slate-50" : "text-foreground"}`}>
          {block.label}
        </h3>
        {items.length === 0 ? (
          <p className={`text-xs ${textFormat === "dark" ? "text-slate-300" : "text-muted-foreground"}`}>
            No live headlines found right now. Try again in a moment.
          </p>
        ) : (
          <div className="space-y-2">
            {items.map((item, idx) => (
            <a
              key={`${item.link}-${idx}`}
              href={item.link}
              target="_blank"
              rel="noreferrer"
              className={`block rounded-md border px-3 py-2 text-xs transition-colors ${
                textFormat === "dark"
                  ? "border-slate-700 bg-slate-900/40 text-slate-100 hover:bg-slate-900/70"
                  : "border-border bg-background text-foreground hover:bg-hover"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{item.title}</span>
                <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
              </div>
              <p className={`mt-1 line-clamp-2 ${textFormat === "dark" ? "text-slate-300" : "text-muted-foreground"}`}>
                {item.summary}
              </p>
              <p className={`mt-1 text-[10px] ${textFormat === "dark" ? "text-slate-400" : "text-tertiary"}`}>
                {item.source} {item.publishedAt ? `| ${new Date(item.publishedAt).toLocaleString()}` : ""}
              </p>
            </a>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mb-1.5 flex items-center gap-2 px-1 text-xs text-muted-foreground">
      {block.done ? <CheckCircle2 className="h-3 w-3 text-muted-foreground/60" /> : <Loader2 className="h-3 w-3 animate-spin" />}
      {block.type === "text" ? <span>Read <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[10px]">{block.label.replace("Read ", "")}</code></span> : <span>{block.label}</span>}
    </div>
  );
};

// ─── Typing Indicator ────────────────────────────────────────────────────────

const TypingIndicator = () => (
  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mb-6 flex items-center gap-2 px-1">
    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
    <span className="text-xs text-muted-foreground">Veritas is processing…</span>
  </motion.div>
);

// ─── History Sidebar ─────────────────────────────────────────────────────────

const HistorySidebar = ({ conversations, activeId, onSelect, onDelete, onClose, onNewChat }: {
  conversations: Conversation[]; activeId: string | null; onSelect: (id: string) => void; onDelete: (id: string) => void; onClose: () => void; onNewChat: () => void;
}) => (
  <motion.div initial={{ x: -280, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -280, opacity: 0 }} transition={{ duration: 0.2 }} className="flex w-72 flex-col border-r border-divider bg-sunken">
    <div className="flex items-center justify-between border-b border-divider px-4 py-3">
      <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-foreground">History</h2>
      <div className="flex items-center gap-1">
        <button onClick={onNewChat} className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-hover"><Plus className="h-3.5 w-3.5 text-muted-foreground" /></button>
        <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-hover"><X className="h-3.5 w-3.5 text-muted-foreground" /></button>
      </div>
    </div>
    <div className="flex-1 overflow-y-auto py-2">
      {conversations.length === 0 ? <p className="px-4 py-8 text-center text-xs text-muted-foreground">No conversations yet.</p> : conversations.map((conv) => (
        <div key={conv.id} onClick={() => onSelect(conv.id)} className={`group mx-2 mb-0.5 flex cursor-pointer items-center justify-between rounded-md px-3 py-2.5 transition-colors ${activeId === conv.id ? "bg-hover text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground"}`}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{conv.title}</p>
            <p className="mt-0.5 text-[10px] text-tertiary">{conv.updatedAt.toLocaleDateString()} · {conv.messages.length} msgs</p>
          </div>
          <button onClick={(e) => { e.stopPropagation(); onDelete(conv.id); }} className="ml-2 flex h-6 w-6 shrink-0 items-center justify-center rounded opacity-0 group-hover:opacity-100 hover:bg-secondary">
            <Trash2 className="h-3 w-3 text-muted-foreground" />
          </button>
        </div>
      ))}
    </div>
  </motion.div>
);

// ─── Settings Panel ──────────────────────────────────────────────────────────

const SettingsPanel = ({ onClose }: { onClose: () => void }) => {
  const [activeTab, setActiveTab] = useState<"general" | "model" | "about">("general");
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/20 backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} onClick={(e) => e.stopPropagation()} className="mx-4 w-full max-w-md rounded-xl border border-border bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-divider px-5 py-4">
          <h2 className="font-mono text-sm font-semibold text-foreground">SETTINGS</h2>
          <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-hover"><X className="h-4 w-4 text-muted-foreground" /></button>
        </div>
        <div className="flex border-b border-divider">
          {(["general", "model", "about"] as const).map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={`flex-1 px-4 py-2.5 text-xs font-medium capitalize transition-colors ${activeTab === tab ? "border-b-2 border-foreground text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{tab}</button>
          ))}
        </div>
        <div className="p-5">
          {activeTab === "general" && <div className="space-y-4"><SettingRow label="Response Style" value="Concise" /><SettingRow label="Auto-scroll" value="Enabled" /><SettingRow label="Timestamps" value="Visible" /><SettingRow label="Sound Effects" value="Disabled" /></div>}
          {activeTab === "model" && <div className="space-y-4"><SettingRow label="Model" value="Veritas 1.0" /><SettingRow label="Temperature" value="0.1" /><SettingRow label="Max Tokens" value="4096" /><SettingRow label="Top P" value="0.95" /></div>}
          {activeTab === "about" && <div className="space-y-3 text-xs text-muted-foreground"><p className="font-mono text-sm font-bold text-foreground">VERITAS LAYER v1.0</p><p className="leading-relaxed">Deterministic truth verification system. Built for precision, audit compliance, and data integrity analysis.</p><p className="text-[10px] text-tertiary">© 2026 Veritas Systems. All rights reserved.</p></div>}
        </div>
      </motion.div>
    </motion.div>
  );
};

const SettingRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-center justify-between">
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="rounded-md bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">{value}</span>
  </div>
);

// ─── Integrations Panel ──────────────────────────────────────────────────────

const IntegrationsPanel = ({ integrations, onToggle, onClose }: {
  integrations: Integration[]; onToggle: (id: string) => void; onClose: () => void;
}) => (
  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/20 backdrop-blur-sm" onClick={onClose}>
    <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} onClick={(e) => e.stopPropagation()} className="mx-4 w-full max-w-lg rounded-xl border border-border bg-background shadow-2xl">
      <div className="flex items-center justify-between border-b border-divider px-5 py-4">
        <div className="flex items-center gap-2">
          <Puzzle className="h-4 w-4 text-foreground" />
          <h2 className="font-mono text-sm font-semibold text-foreground">APP INTEGRATIONS</h2>
        </div>
        <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-hover"><X className="h-4 w-4 text-muted-foreground" /></button>
      </div>
      <p className="border-b border-divider px-5 py-3 text-xs text-muted-foreground">Connect apps to query their data directly through Veritas. Enabled integrations appear in the chat input.</p>
      <div className="max-h-[400px] overflow-y-auto p-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {integrations.map((intg) => (
            <button
              key={intg.id}
              onClick={() => onToggle(intg.id)}
              className={`group flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-all ${
                intg.enabled
                  ? "border-foreground/20 bg-secondary"
                  : "border-border bg-elevated hover:border-foreground/10 hover:bg-hover"
              }`}
            >
              <img
                src={intg.logo}
                alt={intg.name}
                className="h-8 w-8 shrink-0 rounded-md object-contain"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.style.display = "none";
                  if (target.nextElementSibling) return;
                  const fallback = document.createElement("div");
                  fallback.className = "h-8 w-8 shrink-0 rounded-md bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground";
                  fallback.textContent = intg.name[0];
                  target.parentElement?.insertBefore(fallback, target);
                }}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-foreground">{intg.name}</span>
                  {intg.enabled && <Check className="h-3 w-3 text-foreground" />}
                </div>
                <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{intg.description}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </motion.div>
  </motion.div>
);

const ExcelEditorModal = ({
  fileName,
  sheetOrder,
  activeSheet,
  sheetData,
  onClose,
  onSelectSheet,
  onUpdateCell,
  onDownload,
}: {
  fileName: string;
  sheetOrder: string[];
  activeSheet: string;
  sheetData: Record<string, ExcelSheetGrid>;
  onClose: () => void;
  onSelectSheet: (sheet: string) => void;
  onUpdateCell: (sheet: string, rowIdx: number, colIdx: number, value: string) => void;
  onDownload: () => void;
}) => {
  const rows = (sheetData[activeSheet] || []).slice(0, 30);
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.96, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="mx-4 flex h-[82vh] w-full max-w-6xl flex-col rounded-xl border border-border bg-background shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-divider px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Excel Preview & Edit</h3>
            <p className="text-xs text-muted-foreground">{fileName}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onDownload}
              className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs text-secondary-foreground hover:bg-hover"
            >
              Download Edited
            </button>
            <button onClick={onClose} className="rounded-md p-1.5 hover:bg-hover">
              <X className="h-4 w-4 text-muted-foreground" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 border-b border-divider px-4 py-2">
          {sheetOrder.map((sheet) => (
            <button
              key={sheet}
              onClick={() => onSelectSheet(sheet)}
              className={`rounded-md px-2.5 py-1 text-xs ${
                activeSheet === sheet
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground hover:bg-hover"
              }`}
            >
              {sheet}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-auto p-3">
          <table className="min-w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="sticky top-0 border border-divider bg-elevated px-2 py-1 text-left text-muted-foreground">#</th>
                {Array.from({ length: maxCols }).map((_, c) => (
                  <th key={c} className="sticky top-0 border border-divider bg-elevated px-2 py-1 text-left text-muted-foreground">
                    {String.fromCharCode(65 + (c % 26))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  <td className="border border-divider bg-elevated px-2 py-1 text-muted-foreground">{rIdx + 1}</td>
                  {Array.from({ length: maxCols }).map((_, cIdx) => (
                    <td key={cIdx} className="border border-divider p-0">
                      <input
                        value={row[cIdx] ?? ""}
                        onChange={(e) => onUpdateCell(activeSheet, rIdx, cIdx, e.target.value)}
                        className="w-full bg-transparent px-2 py-1 text-xs text-foreground outline-none"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Showing first 30 rows for editing preview.
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default VeritasChat;
