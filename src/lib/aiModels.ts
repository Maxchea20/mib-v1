/*
| The one place that says which OpenAI text model MIB uses. gpt-5-mini was retired by OpenAI, so every text feature
| (captions, descriptions, highlights, translations, matching, PDF plan) reads it from here. To switch models later,
| change this line, or set OPENAI_TEXT_MODEL in Vercel without touching code.
*/
export const TEXT_MODEL = process.env.OPENAI_TEXT_MODEL?.trim() || "gpt-5.4-mini";

/** Generate Marketing Post (reads photos too) and listing translations. Changed from gpt-6.3-astra on 1 Jan 2027 to save credit: about 80 times cheaper. */
export const STRATEGY_MODEL = process.env.OPENAI_STRATEGY_MODEL?.trim() || "gpt-6-luna";
