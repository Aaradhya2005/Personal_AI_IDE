
import { useEffect, useRef, useState } from "react";
import "./ChatPanel.css";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type ChatPanelProps = {
  currentFile: string;
  editorContent: string;
};

type LLMStatus = "starting" | "ready" | "error";

const MODEL_NAME =
  "mlx-community/Qwen2.5-Coder-14B-Instruct-4bit";

function ChatPanel({
  currentFile,
  editorContent,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [llmStatus, setLlmStatus] =
    useState<LLMStatus>("starting");

  const messagesEndRef = useRef<HTMLDivElement>(null);
    const abortControllerRef = useRef<AbortController | null>(null);

  // Get the current LLM status and listen for status changes.
  useEffect(() => {
    const api = (window as any).electronAPI;

    if (!api?.getLLMStatus || !api?.onLLMStatus) {
      setLlmStatus("error");
      return;
    }

    const unsubscribe = api.onLLMStatus(
      (status: LLMStatus) => {
        setLlmStatus(status);
      }
    );

    api
      .getLLMStatus()
      .then((status: LLMStatus) => {
        setLlmStatus(status);
      })
      .catch(() => {
        setLlmStatus("error");
      });

    return () => {
      unsubscribe?.();
    };
  }, []);

    // Reset conversation whenever a different file is opened.
    useEffect(() => {
      // Cancel any generation using the previous file's context.
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;

      // Clear previous conversation.
      setMessages([]);
      setLoading(false);
    }, [currentFile]);
    
    const stopGeneration = () => {
      abortControllerRef.current?.abort();
    };

  const sendMessage = async () => {
    const prompt = input.trim();

    if (!prompt || loading || llmStatus !== "ready") {
      return;
    }

    const fileName = currentFile
      ? currentFile.split(/[\\/]/).pop()
      : "No file open";

    const extension = currentFile
      ? currentFile.split(".").pop()?.toLowerCase()
      : "";

    const languageMap: Record<string, string> = {
      ts: "TypeScript",
      tsx: "TypeScript React",
      js: "JavaScript",
      jsx: "JavaScript React",
      py: "Python",
      cpp: "C++",
      c: "C",
      h: "C/C++ Header",
      java: "Java",
      html: "HTML",
      css: "CSS",
      json: "JSON",
      rs: "Rust",
      go: "Go",
    };

    const language =
      languageMap[extension || ""] || "Unknown";

    const systemPrompt = currentFile
      ? `You are an AI coding assistant inside a code editor.

The user currently has the following file open:

File name: ${fileName}

File path: ${currentFile}

Programming language: ${language}

Here are the current contents of that file, including unsaved editor changes:

<current_file>

${editorContent}

</current_file>

Use this file as context when answering the user's questions.

Do not claim to have access to other repository files unless they are provided.

When explaining or reviewing code, refer to the actual supplied code.`
      : `You are an AI coding assistant inside a code editor.

No file is currently open.

Answer the user's questions normally.

Do not assume you can access the user's repository.`;

    const updatedMessages: Message[] = [
      ...messages,
      {
        role: "user",
        content: prompt,
      },
    ];

    setMessages([
      ...updatedMessages,
      {
        role: "assistant",
        content: "",
      },
    ]);

      setInput("");
      setLoading(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const response = await fetch(
        "http://127.0.0.1:8080/v1/chat/completions",
        {
            method: "POST",
            headers: {
                        "Content-Type": "application/json",
                    },
            signal: controller.signal,
            body: JSON.stringify({
            model: MODEL_NAME,
            messages: [
              {
                role: "system",
                content: systemPrompt,
              },
              ...messages,
              {
                role: "user",
                content: prompt,
              },
            ],
            temperature: 0.2,
            max_tokens: 1024,
            stream: true,
          }),
        }
      );

      if (!response.ok) {
        throw new Error(
          `Server error: ${response.status} ${response.statusText}`
        );
      }

      if (!response.body) {
        throw new Error("No response stream received.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const processLine = (line: string) => {
        const trimmedLine = line.trim();

        if (!trimmedLine.startsWith("data:")) {
          return;
        }

        const data = trimmedLine.slice(5).trim();

        if (!data || data === "[DONE]") {
          return;
        }

        try {
          const chunk = JSON.parse(data);
          const content =
            chunk.choices?.[0]?.delta?.content;

          if (typeof content === "string" && content) {
            setMessages((previous) => {
              const updated = [...previous];
              const lastIndex = updated.length - 1;

              updated[lastIndex] = {
                ...updated[lastIndex],
                content:
                  updated[lastIndex].content + content,
              };

              return updated;
            });
          }
        } catch {
          // Ignore incomplete streaming data.
        }
      };

      while (true) {
        const { value, done } = await reader.read();

        if (done) {
          break;
        }

        buffer += decoder.decode(value, {
          stream: true,
        });

        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        lines.forEach(processLine);
      }

      buffer += decoder.decode();

      if (buffer.trim()) {
        buffer.split("\n").forEach(processLine);
      }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }

        const errorMessage =
          error instanceof Error
            ? error.message
            : "Something went wrong.";

        setMessages((previous) => {
          const updated = [...previous];
          const lastIndex = updated.length - 1;

          updated[lastIndex] = {
            ...updated[lastIndex],
            content: `Error: ${errorMessage}`,
          };

          return updated;
        });
      } finally {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
            setLoading(false);
          }
        }
  };

  const statusText = {
    starting: "Qwen2.5 Coder · Starting...",
    ready: "Qwen2.5 Coder · Local",
    error: "Qwen2.5 Coder · Unavailable",
  }[llmStatus];

  return (
    <div className="chat-panel">
      <div className="chat-header">
        <div>
          <h3>AI Assistant</h3>

          <span className="model-status">
            <span className={`status-dot ${llmStatus}`} />
            {statusText}
          </span>
        </div>
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-welcome">
            <h2>How can I help?</h2>
            <p>
              Ask questions about your code or get
              programming assistance.
            </p>
          </div>
        )}

        {messages.map((message, index) => (
          <div
            key={index}
            className={`chat-message ${message.role}`}
          >
            <div className="message-role">
              {message.role === "user" ? "You" : "Qwen"}
            </div>

            <div className="message-content">
              {message.content ||
                (loading && message.role === "assistant"
                  ? "Thinking..."
                  : "")}
            </div>
          </div>
        ))}

        <div ref={messagesEndRef} />
      </div>

      <div className="chat-input-area">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey
            ) {
              event.preventDefault();
              sendMessage();
            }
          }}
          placeholder={
            llmStatus === "ready"
              ? "Ask Qwen about your code..."
              : llmStatus === "starting"
                ? "Waiting for the local model to start..."
                : "Local model unavailable"
          }
          disabled={loading}
        />

          <button
            onClick={loading ? stopGeneration : sendMessage}
            disabled={
              !loading &&
              (!input.trim() || llmStatus !== "ready")
            }
          >
            {loading
              ? "Stop"
              : llmStatus === "starting"
                ? "Starting..."
                : llmStatus === "error"
                  ? "Unavailable"
                  : "Send"}
          </button>

        <span className="chat-hint">
          Enter to send · Shift + Enter for new line
        </span>
      </div>
    </div>
  );
}

export default ChatPanel;
