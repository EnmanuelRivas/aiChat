export type Provider = 'gemini' | 'openai';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  provider: Provider;
  apiKey: string;
  model: string;
  instruction: string;
  messages: ChatMessage[];
}

interface ProviderResult {
  text: string;
}

function toOpenAIMessages(instruction: string, messages: ChatMessage[]) {
  const payload: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];

  if (instruction.trim()) {
    payload.push({ role: 'system', content: instruction.trim() });
  }

  for (const message of messages) {
    payload.push({ role: message.role, content: message.content });
  }

  return payload;
}

function toGeminiContents(messages: ChatMessage[]) {
  return messages.map((message) => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: message.content }],
  }));
}

export async function sendChatRequest(request: ChatRequest): Promise<ProviderResult> {
  if (request.provider === 'openai') {
    return sendOpenAIRequest(request);
  }

  return sendGeminiRequest(request);
}

async function sendOpenAIRequest(request: ChatRequest): Promise<ProviderResult> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${request.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: request.model,
      messages: toOpenAIMessages(request.instruction, request.messages),
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content?.trim();

  if (!text) {
    throw new Error('OpenAI no devolvió un texto utilizable.');
  }

  return { text };
}

async function sendGeminiRequest(request: ChatRequest): Promise<ProviderResult> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${request.model}:generateContent?key=${encodeURIComponent(request.apiKey)}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: request.instruction.trim()
        ? {
            parts: [{ text: request.instruction.trim() }],
          }
        : undefined,
      contents: toGeminiContents(request.messages),
      generationConfig: {
        temperature: 0.7,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((part: { text?: string }) => part.text ?? '').join('').trim();

  if (!text) {
    throw new Error('Gemini no devolvió un texto utilizable.');
  }

  return { text };
}

async function getErrorMessage(response: Response) {
  try {
    const data = await response.json();
    return data?.error?.message ?? `La API respondió con el código ${response.status}.`;
  } catch {
    return `La API respondió con el código ${response.status}.`;
  }
}