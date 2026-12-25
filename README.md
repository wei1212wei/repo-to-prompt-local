# Repo2Prompt Local — Browser-Local Codebase-to-XML Packer & Secret Redactor

Zero-install, 100% browser-local alternative to CLI repo packers (`repomix` / `code2prompt`) with built-in secret redaction and per-file token budget control.

**Live Tool:** https://wei1212wei.github.io/repo-to-prompt-local/

## Features

- **100% Private Folder Selection**: Pick any local project folder right in your browser (`webkitdirectory`) — zero files ever leave your device.
- **Smart Auto-Ignore**: Skips `node_modules/`, `.git/`, `dist/`, `build/`, lockfiles, and binary assets automatically.
- **Built-In Secret Redactor**: Strips OpenAI/Anthropic `sk-` keys, GitHub PATs, AWS keys, Bearer/JWT tokens, private key blocks, and `.env` secrets before you paste into Claude, ChatGPT, or Gemini.
- **Per-File Token Budget & Checkboxes**: Spot which bloated files eat your context window and uncheck them in 1 click.
- **XML & Markdown Export**: Copy or download `<codebase_context>` XML or fenced Markdown with live input token cost estimates.

## Run Tests

```bash
node --test packer.test.mjs
```

## License

MIT
