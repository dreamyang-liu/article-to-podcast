# article-to-podcast (a2p)

```
   🎙️  article-to-podcast
  ╭──────────────────────╮
  │  📄 Article → Script  │
  │  🎧 Script → Audio    │
  │  🎙️ Your AI Podcast   │
  ╰──────────────────────╯
```

Convert articles to podcast audio using LLM + TTS.

## Pipeline

1. **Fetch** - Get article content (URL, file, or raw text)
2. **Script** - LLM generates engaging podcast script
3. **Audio** - TTS synthesizes spoken audio

## Installation

```bash
cd ~/clawd/tools/article-to-podcast
npm install && npm run build
npm link  # or ln -s $(pwd)/dist/index.js ~/.local/bin/a2p
```

## Usage

```bash
# From URL
a2p https://example.com/article.html podcast.mp3

# From file
a2p article.md output.mp3

# Script only (no audio)
a2p --script-only https://example.com/article

# Different styles
a2p --style dialogue article.txt    # Two hosts discussing
a2p --style news article.txt        # News anchor style
a2p --style solo article.txt        # Single narrator (default)

# Duration control
a2p --duration short article.txt    # ~2-3 minutes
a2p --duration medium article.txt   # ~5-7 minutes (default)
a2p --duration long article.txt     # ~10-15 minutes

# Voice selection (OpenAI)
a2p --voice nova article.txt        # Available: alloy, echo, fable, onyx, nova, shimmer

# Use ElevenLabs
a2p --tts elevenlabs --voice <voice_id> article.txt
```

## Environment Variables

```bash
export AWS_BEARER_TOKEN_BEDROCK=...   # For script generation
export OPENAI_API_KEY=...             # For OpenAI TTS
export ELEVENLABS_API_KEY=...         # For ElevenLabs TTS
```

## Styles

| Style | Description |
|-------|-------------|
| `solo` | Single host narrating, conversational and engaging |
| `dialogue` | Two hosts (A & B) discussing with natural back-and-forth |
| `news` | Professional news anchor, clear and authoritative |

## Output

- `podcast.mp3` - Audio file
- `podcast.txt` - Generated script (always saved)

## Examples

### Quick podcast from blog post
```bash
a2p https://blog.example.com/great-article output.mp3
```

### Chinese article with longer duration
```bash
a2p --language zh --duration long article.md chinese_podcast.mp3
```

### Preview script without generating audio
```bash
a2p --script-only article.md
```

## License

MIT
