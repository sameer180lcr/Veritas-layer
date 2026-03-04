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
} from "lucide-react";
import ReactMarkdown from "react-markdown";

// ─── Types ───────────────────────────────────────────────────────────────────

type AgentMode = "agent" | "plan";

interface Integration {
  id: string;
  name: string;
  logo: string; // URL
  enabled: boolean;
  description: string;
}

interface RichBlock {
  type: "status" | "tool" | "chart" | "text" | "search";
  label: string;
  detail?: string;
  done?: boolean;
  chartData?: { label: string; value: number }[];
  chartTitle?: string;
  expandable?: boolean;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  blocks?: RichBlock[];
}

interface Conversation {
  id: string;
  title: string;
  updatedAt: Date;
  messages: Message[];
}

// ─── Integrations Data ───────────────────────────────────────────────────────

const DEFAULT_INTEGRATIONS: Integration[] = [
  {
    id: "amplitude",
    name: "Amplitude",
    logo: "https://cdn.worldvectorlogo.com/logos/amplitude-1.svg",
    enabled: true,
    description: "Product analytics & funnel tracking",
  },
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
    id: "stripe",
    name: "Stripe",
    logo: "https://cdn.worldvectorlogo.com/logos/stripe-4.svg",
    enabled: false,
    description: "Payments & billing analytics",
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
  {
    id: "linear",
    name: "Linear",
    logo: "https://cdn.worldvectorlogo.com/logos/linear-2.svg",
    enabled: false,
    description: "Issue tracking for modern teams",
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
    content: "",
    blocks: [
      { type: "status", label: "Exploring data sources", done: true },
      { type: "search", label: "Explored 9 files, 2 searches", done: true },
      { type: "tool", label: "Running Search in Amplitude", expandable: true, done: false },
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
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modeRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  const activeConv = conversations.find((c) => c.id === activeConvId);
  const messages = activeConv?.messages ?? [];
  const enabledIntegrations = integrations.filter((i) => i.enabled);

  const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  useEffect(() => { scrollToBottom(); }, [messages, isTyping]);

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

  const handleSubmit = () => {
    if (!input.trim() || isTyping) return;
    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: input.trim(), timestamp: new Date() };
    let convId = activeConvId;
    if (!convId) convId = createConversation(userMsg);
    else addMessage(convId, userMsg);
    const currentConvId = convId;
    setInput("");
    setIsTyping(true);
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    setTimeout(() => {
      const pool = agentMode === "plan" ? PLAN_RESPONSES : RICH_RESPONSES;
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

      {/* Main Chat */}
      <div className="flex flex-1 flex-col">
        {/* Header — only VERITAS title + 3-dot */}
        <header className="flex items-center justify-between border-b border-divider px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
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
            <div className="mx-auto max-w-3xl px-4 py-6">
              <AnimatePresence initial={false}>
                {messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)}
              </AnimatePresence>
              {isTyping && <TypingIndicator />}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input */}
        <div className="border-t border-divider bg-background px-4 pb-5 pt-3">
          <div className="mx-auto max-w-3xl">
            <div className="relative rounded-lg border border-border bg-elevated shadow-sm transition-shadow focus-within:border-foreground/20 focus-within:shadow-md">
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
                <div className="flex items-center gap-1.5 overflow-x-auto">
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
                          className="group flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground transition-colors hover:bg-hover"
                          title={`${intg.name} connected · Click to disconnect`}
                        >
                          <img
                            src={intg.logo}
                            alt={intg.name}
                            className="h-3.5 w-3.5 object-contain"
                            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                          />
                          {intg.name}
                          <X className="h-2.5 w-2.5 opacity-0 transition-opacity group-hover:opacity-100" />
                        </button>
                      ))}
                    </>
                  )}

                  <span className="text-xs text-muted-foreground">·</span>
                  <span className="font-mono text-xs font-medium text-muted-foreground">Veritas 1.0</span>
                </div>
                <button onClick={handleSubmit} disabled={!input.trim() || isTyping} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-opacity disabled:opacity-30">
                  <Send className="h-3.5 w-3.5" />
                </button>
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
      <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full border border-divider bg-elevated">
        <span className="font-mono text-2xl font-bold text-foreground">V</span>
      </div>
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

const MessageBubble = ({ message }: { message: Message }) => {
  const isUser = message.role === "user";
  if (isUser) {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mb-6 flex justify-end">
        <div className="max-w-[85%]">
          <div className="rounded-lg bg-primary px-4 py-3 text-sm leading-relaxed text-primary-foreground">{message.content}</div>
          <span className="mt-1 block text-right text-[10px] text-tertiary">{message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
      </motion.div>
    );
  }
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
      {message.blocks?.map((block, i) => <RichBlockRenderer key={i} block={block} />)}
      {message.content && (
        <div className="mt-2 rounded-lg bg-secondary px-4 py-3 text-sm leading-relaxed text-secondary-foreground">
          <div className="prose prose-sm prose-neutral max-w-none"><ReactMarkdown>{message.content}</ReactMarkdown></div>
        </div>
      )}
      <span className="mt-1 block text-[10px] text-tertiary">{message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
    </motion.div>
  );
};

// ─── Rich Block Renderer ─────────────────────────────────────────────────────

const RichBlockRenderer = ({ block }: { block: RichBlock }) => {
  const [expanded, setExpanded] = useState(false);

  if (block.type === "chart" && block.chartData) {
    const maxVal = Math.max(...block.chartData.map((d) => d.value));
    return (
      <div className="mb-3 rounded-lg border border-border bg-elevated p-4">
        <h3 className="mb-4 text-base font-semibold text-foreground">{block.chartTitle}</h3>
        <div className="flex items-end gap-8 px-4">
          <div className="flex flex-col justify-between text-[10px] text-muted-foreground" style={{ height: 180 }}>
            {["100%", "75%", "50%", "25%", "0%"].map((l) => <span key={l}>{l}</span>)}
          </div>
          <div className="flex flex-1 items-end justify-around gap-4">
            {block.chartData.map((d) => (
              <div key={d.label} className="flex flex-col items-center gap-2">
                <div className="relative w-24 sm:w-32" style={{ height: 180 }}>
                  <div className="absolute bottom-0 w-full rounded-t bg-foreground/80 transition-all" style={{ height: `${(d.value / maxVal) * 100}%` }} />
                </div>
                <span className="text-xs text-muted-foreground">{d.label}</span>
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

export default VeritasChat;
