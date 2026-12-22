# n8n 3.0 Upgrade Doctor

Find the n8n workflows that break in n8n 3.0 or when OpenAI shuts down GPT-4o, and get fixed copies back.

n8n 3.0 removed 37 node types, including Function, Function Item, Cron, Interval and Item Lists. Workflows that still use them fail when they run, and their triggers stop firing. This tool scans your workflows, lists every problem, and converts the nodes it can convert safely.

**OpenAI shuts down GPT-4o, GPT-4o mini, GPT-4.1 and GPT-4.1 mini in its API on 14 January 2027.** Changing only the model name often isn't enough, because the replacement, `gpt-6-luna`, rejects several settings that n8n still sends, such as `max_tokens` and penalties, and accepts a temperature only with reasoning off. This tool changes the model and those settings together.

## What you get

- **A report for each workflow:** what breaks, on which node, and what to do about it.
- **Fixed workflow JSON:** ready to import, with connections, names, positions and credentials references kept.
- **Clear labels:** `auto` means converted. `auto-review` means converted, but check the note. `manual` means a person has to rebuild it.

## How to use it

1. Paste an exported workflow, add links to workflow files, or enter your n8n URL and an API key.
2. Run it.
3. Download the fixed workflow, import it into a test copy of n8n, and run it before you activate it.

For an instance scan, create an API key with only the `workflow:list` and `workflow:read` scopes. The tool only reads workflows. It never changes your instance.

## What it costs

- **$0.02** for each workflow scanned.
- **$0.50** for each workflow that comes back fixed. Workflows with nothing to convert cost only the scan.

Set a maximum cost per run in Apify and the tool stops before going over it. To check a single workflow for free, use the [browser version](https://www.joshuaadela.com/n8n-upgrade-doctor/).

## Nodes it converts

| Old node | New node |
|---|---|
| Function, Function Item | Code |
| Cron, Interval | Schedule Trigger |
| Item Lists (version 3) | Split Out, Aggregate, Limit, Sort, Remove Duplicates, Summarize |
| HTML Extract | HTML |
| Read Binary File(s), Write Binary File | Read/Write Files from Disk |
| Read PDF | Extract from File |
| Workflow Trigger | n8n Trigger |

### OpenAI models it moves

| Shutdown date | Models | Moved to |
|---|---|---|
| 14 January 2027 | GPT-4o, GPT-4o mini, GPT-4.1, GPT-4.1 mini | `gpt-6-luna` |
| 11 December 2026 | GPT-5, o3 | `gpt-6.2-sol` |
| 11 December 2026 | GPT-5 mini | `gpt-6.1-terra` |
| 11 December 2026 | GPT-5 nano | `gpt-6-luna` |

These are OpenAI's own recommended replacements. It covers the OpenAI Chat Model and the text actions of the OpenAI node. Fixed chat models need n8n 2.34 or later. They are always marked `auto-review`, because a new model writes differently: compare a few real answers first.

It also reports, without changing them: older shut-down models such as GPT-4, GPT-4 Turbo and GPT-3.5 Turbo, fine-tuned models, models chosen by an expression, HTTP Request and Code nodes that call OpenAI directly, and Assistants API actions.

It also reports, without changing them: the other removed nodes (legacy OpenAI, vector store, memory and loader nodes), removed AI Agent modes, Edit Image version 1, sub-workflows loaded from files or URLs, Slack and Gmail trigger changes, and Code nodes that n8n 2.0 already blocks.

## How it differs from n8n's Migration Report

n8n 2.39 and later has a built-in Migration Report. Use it if you can: it also checks server settings, which a workflow file does not contain. This tool helps when you have exported files or templates and no instance, when you are still on 1.x, when you look after several client instances, or when you want Function nodes converted.

## Limits

- Function code that uses legacy helpers such as `getBinaryDataAsync` is reported, not converted.
- Item Lists nodes older than version 3 are reported, except the Limit operation.
- Models used through Azure, OpenRouter or another provider are not checked, because those providers set their own dates.
- Requests were tested on n8n 2.50 against a local stand-in for OpenAI's documented rules, not with a paid OpenAI account.
- Community nodes and server settings are not checked.

Independent tool. Not made or endorsed by n8n or OpenAI.
