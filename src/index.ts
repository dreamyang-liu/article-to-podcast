#!/usr/bin/env node
/**
 * article-to-podcast (a2p): Convert articles to podcast audio
 * 
 * Pipeline:
 * 1. Fetch article content (URL or file)
 * 2. Summarize with LLM
 * 3. Generate podcast script (conversational style)
 * 4. Synthesize audio with TTS (OpenAI or ElevenLabs)
 */

import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';

// Colors
const c = {
  green: '\x1b[92m',
  yellow: '\x1b[93m',
  red: '\x1b[91m',
  blue: '\x1b[94m',
  cyan: '\x1b[96m',
  magenta: '\x1b[95m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  reset: '\x1b[0m',
};

const LOGO = `
${c.magenta}   🎙️  article-to-podcast${c.reset}
${c.dim}  ╭──────────────────────╮
  │  📄 Article → Script  │
  │  🎧 Script → Audio    │
  │  🎙️ Your AI Podcast   │
  ╰──────────────────────╯${c.reset}
`;

// Config
const DEFAULT_MODEL = 'us.anthropic.claude-3-5-haiku-20241022-v1:0';
const SCRIPT_MODEL = 'us.anthropic.claude-sonnet-4-20250514-v1:0';

interface PodcastConfig {
  style: 'solo' | 'dialogue' | 'news';
  language: 'en' | 'zh' | 'auto';
  duration: 'short' | 'medium' | 'long'; // ~2min, ~5min, ~10min
  voice: string;
  ttsProvider: 'openai' | 'elevenlabs';
}

const DEFAULT_CONFIG: PodcastConfig = {
  style: 'solo',
  language: 'auto',
  duration: 'medium',
  voice: 'alloy',
  ttsProvider: 'openai',
};

// Bedrock LLM call
async function callBedrock(prompt: string, model: string, maxTokens = 4096): Promise<string | null> {
  const bearerToken = process.env.AWS_BEARER_TOKEN_BEDROCK;
  const region = process.env.AWS_REGION || 'us-west-2';

  if (bearerToken) {
    const endpoint = `https://bedrock-runtime.${region}.amazonaws.com/model/${model}/converse`;
    const body = JSON.stringify({
      messages: [{ role: 'user', content: [{ text: prompt }] }],
      inferenceConfig: { maxTokens, temperature: 0.7 },
    });

    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${bearerToken}` },
        body,
      });
      const data = await resp.json() as any;
      return data.output?.message?.content?.[0]?.text || null;
    } catch (e) {
      console.error(`${c.red}Bedrock error:${c.reset}`, e);
      return null;
    }
  } else {
    const client = new BedrockRuntimeClient({ region });
    try {
      const resp = await client.send(new ConverseCommand({
        modelId: model,
        messages: [{ role: 'user', content: [{ text: prompt }] }],
        inferenceConfig: { maxTokens, temperature: 0.7 },
      }));
      return (resp.output?.message?.content?.[0] as any)?.text || null;
    } catch (e) {
      console.error(`${c.red}Bedrock error:${c.reset}`, e);
      return null;
    }
  }
}

// Fetch article content
async function fetchArticle(source: string): Promise<{ title: string; content: string } | null> {
  // Check if it's a file
  if (fs.existsSync(source)) {
    const content = fs.readFileSync(source, 'utf-8');
    const title = path.basename(source, path.extname(source));
    return { title, content };
  }

  // Check if it's a URL
  if (source.startsWith('http://') || source.startsWith('https://')) {
    console.log(`${c.dim}Fetching article from URL...${c.reset}`);
    try {
      // Use readability or simple fetch
      const resp = await fetch(source);
      const html = await resp.text();
      
      // Extract title
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : 'Untitled';
      
      // Simple content extraction (strip HTML)
      const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
      let content = bodyMatch ? bodyMatch[1] : html;
      
      // Remove scripts, styles, and HTML tags
      content = content
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      
      // Truncate if too long
      if (content.length > 50000) {
        content = content.slice(0, 50000) + '...';
      }
      
      return { title, content };
    } catch (e) {
      console.error(`${c.red}Failed to fetch URL:${c.reset}`, e);
      return null;
    }
  }

  // Treat as raw text
  return { title: 'Article', content: source };
}

// Generate podcast script
async function generateScript(
  title: string,
  content: string,
  config: PodcastConfig,
  model: string
): Promise<string | null> {
  const durationGuide = {
    short: '2-3 minutes (~400 words)',
    medium: '5-7 minutes (~1000 words)',
    long: '10-15 minutes (~2000 words)',
  };

  const styleGuide = {
    solo: 'Single host narrating, engaging and conversational, as if talking to a friend',
    dialogue: 'Two hosts (Host A and Host B) discussing, with natural back-and-forth, questions, and reactions',
    news: 'Professional news anchor style, clear and authoritative',
  };

  const languageGuide = config.language === 'auto' 
    ? 'Use the same language as the original article'
    : config.language === 'zh' ? 'Write in Chinese (中文)' : 'Write in English';

  const prompt = `You are a professional podcast scriptwriter. Convert this article into an engaging podcast script.

**Article Title:** ${title}

**Article Content:**
${content.slice(0, 30000)}

**Requirements:**
- Style: ${styleGuide[config.style]}
- Target Duration: ${durationGuide[config.duration]}
- Language: ${languageGuide}
${config.style === 'dialogue' ? `
- For dialogue style, format as:
  HOST_A: [what host A says]
  HOST_B: [what host B says]
` : ''}

**Script Guidelines:**
1. Start with a hook that grabs attention
2. Summarize the key points in an engaging way
3. Add personal commentary, insights, or questions
4. Include transitions between topics
5. End with a memorable takeaway or call to action
6. Make it sound natural when read aloud (avoid complex sentences)
7. Add [PAUSE] markers where natural pauses should occur

Write the podcast script now:`;

  console.log(`${c.dim}Generating podcast script...${c.reset}`);
  return await callBedrock(prompt, model);
}

// OpenAI TTS
async function synthesizeOpenAI(text: string, voice: string, outputPath: string): Promise<boolean> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error(`${c.red}Error: OPENAI_API_KEY not set${c.reset}`);
    return false;
  }

  console.log(`${c.dim}Synthesizing audio with OpenAI TTS...${c.reset}`);

  try {
    const resp = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'tts-1-hd',
        input: text,
        voice: voice,
        response_format: 'mp3',
      }),
    });

    if (!resp.ok) {
      const err = await resp.text();
      console.error(`${c.red}OpenAI TTS error:${c.reset}`, err);
      return false;
    }

    const buffer = await resp.arrayBuffer();
    fs.writeFileSync(outputPath, Buffer.from(buffer));
    return true;
  } catch (e) {
    console.error(`${c.red}TTS error:${c.reset}`, e);
    return false;
  }
}

// ElevenLabs TTS
async function synthesizeElevenLabs(text: string, voiceId: string, outputPath: string): Promise<boolean> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error(`${c.red}Error: ELEVENLABS_API_KEY not set${c.reset}`);
    return false;
  }

  console.log(`${c.dim}Synthesizing audio with ElevenLabs...${c.reset}`);

  try {
    const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      }),
    });

    if (!resp.ok) {
      const err = await resp.text();
      console.error(`${c.red}ElevenLabs error:${c.reset}`, err);
      return false;
    }

    const buffer = await resp.arrayBuffer();
    fs.writeFileSync(outputPath, Buffer.from(buffer));
    return true;
  } catch (e) {
    console.error(`${c.red}TTS error:${c.reset}`, e);
    return false;
  }
}

// For dialogue style, we need to handle multiple voices
async function synthesizeDialogue(
  script: string, 
  config: PodcastConfig,
  outputPath: string
): Promise<boolean> {
  // Parse dialogue into segments
  const segments: Array<{ host: string; text: string }> = [];
  const lines = script.split('\n');
  
  for (const line of lines) {
    const match = line.match(/^(HOST_[AB]):\s*(.+)/i);
    if (match) {
      segments.push({ host: match[1].toUpperCase(), text: match[2] });
    }
  }

  if (segments.length === 0) {
    // Fallback to single voice
    return config.ttsProvider === 'openai'
      ? synthesizeOpenAI(script, config.voice, outputPath)
      : synthesizeElevenLabs(script, config.voice, outputPath);
  }

  // For now, concatenate with single voice (multi-voice requires ffmpeg merging)
  // TODO: Implement proper multi-voice dialogue
  const fullText = segments.map(s => s.text).join('\n\n');
  
  return config.ttsProvider === 'openai'
    ? synthesizeOpenAI(fullText, config.voice, outputPath)
    : synthesizeElevenLabs(fullText, config.voice, outputPath);
}

// Main pipeline
async function articleToPodcast(
  source: string,
  outputPath: string,
  config: PodcastConfig,
  scriptModel: string,
  scriptOnly: boolean
): Promise<boolean> {
  console.log(LOGO);

  // 1. Fetch article
  console.log(`\n${c.bold}Step 1: Fetching article${c.reset}`);
  const article = await fetchArticle(source);
  if (!article) {
    console.error(`${c.red}Failed to fetch article${c.reset}`);
    return false;
  }
  console.log(`${c.green}✓${c.reset} Title: ${article.title}`);
  console.log(`${c.dim}  Content: ${article.content.length} characters${c.reset}`);

  // 2. Generate script
  console.log(`\n${c.bold}Step 2: Generating podcast script${c.reset}`);
  const script = await generateScript(article.title, article.content, config, scriptModel);
  if (!script) {
    console.error(`${c.red}Failed to generate script${c.reset}`);
    return false;
  }
  console.log(`${c.green}✓${c.reset} Script generated (${script.length} characters)`);

  // Save script
  const scriptPath = outputPath.replace(/\.[^.]+$/, '.txt');
  fs.writeFileSync(scriptPath, script);
  console.log(`${c.dim}  Saved to: ${scriptPath}${c.reset}`);

  if (scriptOnly) {
    console.log(`\n${c.green}✓ Script-only mode - done!${c.reset}`);
    console.log(`\n${c.bold}Script Preview:${c.reset}\n`);
    console.log(script.slice(0, 1000) + (script.length > 1000 ? '\n...' : ''));
    return true;
  }

  // 3. Synthesize audio
  console.log(`\n${c.bold}Step 3: Synthesizing audio${c.reset}`);
  console.log(`${c.dim}  Provider: ${config.ttsProvider}, Voice: ${config.voice}${c.reset}`);

  // Clean script for TTS (remove markers)
  const cleanScript = script
    .replace(/\[PAUSE\]/g, '...')
    .replace(/HOST_[AB]:\s*/gi, '');

  let success: boolean;
  if (config.style === 'dialogue') {
    success = await synthesizeDialogue(script, config, outputPath);
  } else {
    success = config.ttsProvider === 'openai'
      ? await synthesizeOpenAI(cleanScript, config.voice, outputPath)
      : await synthesizeElevenLabs(cleanScript, config.voice, outputPath);
  }

  if (!success) {
    console.error(`${c.red}Failed to synthesize audio${c.reset}`);
    return false;
  }

  const stats = fs.statSync(outputPath);
  console.log(`${c.green}✓${c.reset} Audio saved: ${outputPath} (${(stats.size / 1024 / 1024).toFixed(1)} MB)`);

  console.log(`\n${c.green}${c.bold}🎙️ Podcast generated successfully!${c.reset}`);
  return true;
}

// CLI
async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    console.log(`
${LOGO}
Usage: article-to-podcast [options] <source> [output]

Arguments:
  source              URL, file path, or raw text
  output              Output audio file (default: podcast.mp3)

Options:
  --style <type>      solo | dialogue | news (default: solo)
  --duration <len>    short | medium | long (default: medium)
  --language <lang>   en | zh | auto (default: auto)
  --voice <voice>     TTS voice (default: alloy for OpenAI)
  --tts <provider>    openai | elevenlabs (default: openai)
  --model <id>        Bedrock model for script generation
  --script-only       Generate script only, no audio
  -h, --help          Show help

Environment Variables:
  AWS_BEARER_TOKEN_BEDROCK   Bedrock auth token
  OPENAI_API_KEY             OpenAI API key (for TTS)
  ELEVENLABS_API_KEY         ElevenLabs API key (for TTS)

Examples:
  # From URL
  article-to-podcast https://example.com/article.html podcast.mp3

  # From file
  article-to-podcast article.md output.mp3

  # Dialogue style with ElevenLabs
  article-to-podcast --style dialogue --tts elevenlabs article.txt

  # Script only (no audio)
  article-to-podcast --script-only https://example.com/article

OpenAI Voices: alloy, echo, fable, onyx, nova, shimmer
`);
    process.exit(0);
  }

  // Parse arguments
  const config: PodcastConfig = { ...DEFAULT_CONFIG };
  let source = '';
  let output = 'podcast.mp3';
  let scriptModel = SCRIPT_MODEL;
  let scriptOnly = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--style') config.style = args[++i] as any;
    else if (arg === '--duration') config.duration = args[++i] as any;
    else if (arg === '--language') config.language = args[++i] as any;
    else if (arg === '--voice') config.voice = args[++i];
    else if (arg === '--tts') config.ttsProvider = args[++i] as any;
    else if (arg === '--model') scriptModel = args[++i];
    else if (arg === '--script-only') scriptOnly = true;
    else if (!arg.startsWith('-')) {
      if (!source) source = arg;
      else output = arg;
    }
  }

  if (!source) {
    console.error(`${c.red}Error: No source provided${c.reset}`);
    process.exit(1);
  }

  // Ensure output has extension
  if (!output.endsWith('.mp3') && !output.endsWith('.wav')) {
    output += '.mp3';
  }

  const success = await articleToPodcast(source, output, config, scriptModel, scriptOnly);
  process.exit(success ? 0 : 1);
}

main().catch(console.error);
