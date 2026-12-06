import OpenAI from 'openai';
import type { Env } from '../env';
import { ProviderError, type JsonRequest, type Provider } from './types';

export function openaiProvider(env: Env): Provider {
  if (!env.OPENAI_API_KEY) throw new ProviderError('OPENAI_API_KEY is not set');
  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });

  return {
    name: 'openai',
    async generateJson<T>(req: JsonRequest): Promise<T> {
      const model = req.step === 'observe' ? env.OBSERVE_MODEL : env.INTERPRET_MODEL;
      if (!model) throw new ProviderError('Set OBSERVE_MODEL and INTERPRET_MODEL for the OpenAI provider');

      const response = await client.responses.create({
        model,
        instructions: req.system,
        max_output_tokens: req.maxTokens,
        // Reading fine lines from photos benefits from more thought, as with the Anthropic provider.
        ...(req.step === 'observe' ? { reasoning: { effort: 'high' as const } } : {}),
        input: [
          {
            role: 'user',
            content: req.parts.map((p) =>
              p.type === 'text'
                ? { type: 'input_text' as const, text: p.text }
                : // "original" keeps the full ~1600px the browser sends. "high" scales photos down (to about 768px
                  // on the short side on earlier models), which can lose the fine lines on the palm edge.
                  { type: 'input_image' as const, image_url: `data:image/jpeg;base64,${p.data}`, detail: 'original' as const },
            ),
          },
        ],
        text: { format: { type: 'json_schema', name: req.schemaName, schema: req.schema, strict: true } },
      });
      if (response.status === 'incomplete') throw new ProviderError(`Incomplete response: ${response.incomplete_details?.reason}`);
      return JSON.parse(response.output_text) as T;
    },
  };
}
