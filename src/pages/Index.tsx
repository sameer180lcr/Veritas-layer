import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, ChevronDown, Plus, Clock, MoreHorizontal } from "lucide-react";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

const MOCK_RESPONSES = [
  "The analysis indicates a 23.7% deviation from the baseline metrics. Recommend immediate recalibration of the upstream parameters.",
  "Acknowledged. Processing your request through the verification layer. Results will be deterministic and traceable.",
  "Cross-referencing against 14,200 data points. The confidence interval narrows to ±0.3% at the 99th percentile.",
  "Your hypothesis holds under standard conditions. However, edge-case simulations reveal three failure modes that require attention.",
  "Veritas has completed the audit trail. All assertions verified. Zero discrepancies found in the current dataset.",
];

const VeritasChat = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = () => {
    if (!input.trim() || isTyping) return;

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: input.trim(),
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsTyping(true);

    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    setTimeout(() => {
      const response = MOCK_RESPONSES[Math.floor(Math.random() * MOCK_RESPONSES.length)];
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: response,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setIsTyping(false);
    }, 1200 + Math.random() * 800);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleTextareaInput = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + "px";
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <div className="flex h-screen flex-col bg-background">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-divider px-6 py-3">
        <div className="flex items-center gap-3">
          <button className="flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-hover">
            <Plus className="h-4 w-4 text-foreground" />
          </button>
          <div className="h-4 w-px bg-divider" />
          <h1 className="font-mono text-sm font-semibold tracking-tight text-foreground">
            VERITAS
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button className="flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-hover">
            <Clock className="h-4 w-4 text-muted-foreground" />
          </button>
          <button className="flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-hover">
            <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>
      </header>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto">
        {isEmpty ? (
          <EmptyState />
        ) : (
          <div className="mx-auto max-w-3xl px-4 py-8">
            <AnimatePresence initial={false}>
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
            </AnimatePresence>

            {isTyping && <TypingIndicator />}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="border-t border-divider bg-background px-4 pb-6 pt-4">
        <div className="mx-auto max-w-3xl">
          <div className="relative rounded-lg border border-border bg-elevated shadow-sm transition-shadow focus-within:shadow-md focus-within:border-foreground/20">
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
              <div className="flex items-center gap-1">
                <button className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-hover hover:text-foreground">
                  Agent
                  <ChevronDown className="h-3 w-3" />
                </button>
                <span className="text-xs text-muted-foreground">·</span>
                <span className="font-mono text-xs font-medium text-muted-foreground">
                  Veritas 1.0
                </span>
              </div>
              <button
                onClick={handleSubmit}
                disabled={!input.trim() || isTyping}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground transition-opacity disabled:opacity-30"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const EmptyState = () => (
  <div className="flex h-full flex-col items-center justify-center px-4">
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className="text-center"
    >
      <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full border border-divider bg-elevated">
        <span className="font-mono text-2xl font-bold text-foreground">V</span>
      </div>
      <h2 className="mb-2 font-mono text-lg font-semibold tracking-tight text-foreground">
        VERITAS LAYER
      </h2>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        Truth verification system. Query with precision.
        <br />
        Every response is deterministic and auditable.
      </p>

      <div className="mt-8 grid grid-cols-2 gap-2">
        {[
          "Analyze sign-up funnel metrics",
          "Audit data pipeline integrity",
          "Cross-reference Q4 projections",
          "Verify compliance assertions",
        ].map((suggestion) => (
          <button
            key={suggestion}
            className="rounded-lg border border-border bg-elevated px-4 py-3 text-left text-xs text-muted-foreground transition-all hover:border-foreground/20 hover:bg-hover hover:text-foreground"
          >
            {suggestion}
          </button>
        ))}
      </div>
    </motion.div>
  </div>
);

const MessageBubble = ({ message }: { message: Message }) => {
  const isUser = message.role === "user";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`mb-6 flex ${isUser ? "justify-end" : "justify-start"}`}
    >
      <div className={`max-w-[85%] ${isUser ? "items-end" : "items-start"}`}>
        {!isUser && (
          <div className="mb-1.5 flex items-center gap-2">
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-foreground">
              <span className="font-mono text-[10px] font-bold text-background">V</span>
            </div>
            <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Veritas
            </span>
          </div>
        )}
        <div
          className={`rounded-lg px-4 py-3 text-sm leading-relaxed ${
            isUser
              ? "bg-primary text-primary-foreground"
              : "bg-secondary text-secondary-foreground"
          }`}
        >
          {message.content}
        </div>
        <span className="mt-1 block text-[10px] text-tertiary">
          {message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>
    </motion.div>
  );
};

const TypingIndicator = () => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    className="mb-6 flex items-start gap-2"
  >
    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-foreground">
      <span className="font-mono text-[10px] font-bold text-background">V</span>
    </div>
    <div className="flex items-center gap-1 rounded-lg bg-secondary px-4 py-3">
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-muted-foreground"
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
        />
      ))}
    </div>
  </motion.div>
);

export default VeritasChat;
