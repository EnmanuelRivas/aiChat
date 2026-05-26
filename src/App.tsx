import { useEffect, useRef, useState } from 'react';
import { ChatMessage, Provider, sendChatRequest } from './ai';

type Settings = {
  provider: Provider;
  model: string;
};

const STORAGE_KEY = 'aichat-settings-v1';
const CHAT_KEY = 'aichat-history-v1';
const DEFAULT_INSTRUCTION = 'Responde en español, de forma breve y clara.';
const DEFAULT_API_KEY = import.meta.env.VITE_OPENAI_API_KEY ?? '';

const PROVIDER_MODELS: Record<Provider, string[]> = {
  gemini: ['gemini-2.0-flash', 'gemini-1.5-flash'],
  openai: ['gpt-4o-mini', 'gpt-4.1-mini'],
};

const DEFAULT_SETTINGS: Settings = {
  provider: 'openai',
  model: 'gpt-4o-mini',
};

function createId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadSettings(): Settings {
  if (typeof window === 'undefined') {
    return DEFAULT_SETTINGS;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_SETTINGS;
    }

    const parsed = JSON.parse(raw) as Partial<Settings>;
    const provider = parsed.provider === 'openai' ? 'openai' : 'gemini';
    const model = PROVIDER_MODELS[provider].includes(parsed.model ?? '')
      ? (parsed.model as string)
      : PROVIDER_MODELS[provider][0];

    return { provider, model };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadHistory(): ChatMessage[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(CHAT_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as ChatMessage[];
    return Array.isArray(parsed)
      ? parsed.filter((message) => message && typeof message.id === 'string' && typeof message.content === 'string')
      : [];
  } catch {
    return [];
  }
}

function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [apiKey] = useState(DEFAULT_API_KEY);
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadHistory());
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'error'>('idle');
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const modelOptions = PROVIDER_MODELS[settings.provider];

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    window.localStorage.setItem(CHAT_KEY, JSON.stringify(messages));
  }, [messages]);

  useEffect(() => {
    if (!modelOptions.includes(settings.model)) {
      setSettings((current) => ({
        ...current,
        model: modelOptions[0],
      }));
    }
  }, [modelOptions, settings.model]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, status]);

  function updateProvider(provider: Provider) {
    setSettings({
      provider,
      model: PROVIDER_MODELS[provider][0],
    });
  }

  function clearChat() {
    setMessages([]);
    setError('');
    setStatus('idle');
    window.localStorage.removeItem(CHAT_KEY);
  }

  async function sendMessage(text = input) {
    const trimmed = text.trim();
    if (!trimmed || status === 'sending') {
      return;
    }

    if (!apiKey.trim()) {
      setStatus('error');
      setError('Falta la API key.');
      return;
    }

    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      content: trimmed,
    };

    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput('');
    setError('');
    setStatus('sending');

    try {
      const result = await sendChatRequest({
        provider: settings.provider,
        apiKey: apiKey.trim(),
        model: settings.model,
        instruction: DEFAULT_INSTRUCTION,
        messages: nextMessages,
      });

      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: 'assistant',
          content: result.text,
        },
      ]);
      setStatus('idle');
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : 'No se pudo completar la solicitud.';
      setStatus('error');
      setError(message);
    }
  }

  return (
    <main className="shell">
      <section className="app-card">
        <header className="topbar">
          <div>
            <h1>aiChat</h1>
            <p>OpenAI. Una sola pantalla.</p>
            {!apiKey ? <p className="note">Falta VITE_OPENAI_API_KEY en el archivo local.</p> : null}
          </div>
          <button className="ghost-button" type="button" onClick={clearChat}>
            Limpiar
          </button>
        </header>

        <section className="settings-row" aria-label="Configuración">
          <label>
            <span>Proveedor</span>
            <select value={settings.provider} onChange={(event) => updateProvider(event.target.value as Provider)}>
              <option value="gemini">Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>

          <label>
            <span>Modelo</span>
            <select
              value={settings.model}
              onChange={(event) => setSettings((current) => ({ ...current, model: event.target.value }))}
            >
              {modelOptions.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="chat" aria-label="Chat">
          <div className="chat-log" role="log" aria-live="polite">
            {messages.length === 0 ? <p className="empty">Sin mensajes.</p> : null}

            {messages.map((message) => (
              <article key={message.id} className={`bubble bubble--${message.role}`}>
                <span>{message.role === 'user' ? 'Tú' : 'IA'}</span>
                <p>{message.content}</p>
              </article>
            ))}

            {status === 'sending' ? <p className="empty">Generando...</p> : null}
            <div ref={bottomRef} />
          </div>

          {error ? <p className="error">{error}</p> : null}

          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage();
            }}
          >
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Escribe aquí"
              rows={3}
            />
            <button className="primary-button" type="submit" disabled={status === 'sending'}>
              {status === 'sending' ? '...' : 'Enviar'}
            </button>
          </form>
        </section>
      </section>
    </main>
  );
}

export default App;