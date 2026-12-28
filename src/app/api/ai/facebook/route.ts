import OpenAI from "openai";
import { TEXT_MODEL } from "@/lib/aiModels";
import { requireUser } from "@/lib/apiAuth";
import { NextResponse } from "next/server";
import { captionLang, languageRule, withContact } from "@/lib/facebookCaption";
import { FACT_RULES, PLATFORM_STYLE } from "@/lib/facebookRules";

export const maxDuration = 60;

/** The real reason, for the owner's screen: status, code and message, with any key-like text removed. */
function describeError(e: unknown): string {
  const err = e as { status?: number; code?: string; type?: string; message?: string; name?: string } | null;
  const parts = [err?.status ? `HTTP ${err.status}` : "", err?.code ?? err?.type ?? err?.name ?? "", err?.message ?? String(e)].filter(Boolean);
  return parts
    .join(" | ")
    .replace(/sk-[A-Za-z0-9_\-*.]{6,}/g, "sk-…")
    .replace(/\s+/g, " ")
    .slice(0, 300);
}

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json();

    const {
      platform,
      title,
      category,
      purpose,
      price,
      area,
      state,
      land_size,
      built_up,
      bedrooms,
      bathrooms,
      residential_type,
      residential_storey,
      commercial_type,
      industrial_property_type,
      industrial_zoning,
      industrial_ceiling_height,
      industrial_power_supply,
      land_type,
      tenure,
      facing,
      highlights,
      description,
      language,
    } = body;

    const lang = captionLang(language);

    const response = await openai.responses.create({
      model: TEXT_MODEL,

      instructions: `
You are a professional Malaysian real estate social media copywriter.

Create a Facebook property listing post based ONLY on the supplied property information.

The selected platform is: ${platform}

${FACT_RULES}

==================================================
PROPERTY INFORMATION
==================================================

Use the supplied data as the source of truth.

Important:
- Price must remain exactly consistent with the supplied price.
- Property type must remain exactly consistent with the supplied property type.
- Location must remain exactly consistent with the supplied location.
- Land size and built-up must remain exactly consistent with supplied values.
- Bedrooms and bathrooms must remain exactly consistent with supplied values.
- Tenure and facing must remain exactly consistent with supplied values.
- Industrial zoning must remain a zoning description only.
- Industrial power supply must preserve the supplied meaning, including phrases such as "ready to apply" where provided.
- Property Highlights are factual source material and must not be exaggerated.

==================================================
WRITING STYLE
==================================================

- Use natural Malaysian real estate terminology.
- Write like an experienced Malaysian property agent.
- Keep the writing clear, practical and easy to scan.
- Avoid generic AI-sounding phrases.
- Do NOT begin with phrases such as:
  "I'm excited to share..."
  "I am pleased to present..."
  "Introducing this amazing..."
  "Don't miss this opportunity..."
- Start with a strong but factual property hook.
- Focus only on actual property characteristics and explicitly supplied selling points.
- Do not create practical-use recommendations from property type, zoning, tenure, location, size, or other fields.
- Do not add audience labels such as "for developers", "for operators", "for investors", "for families", or similar unless explicitly supported by the supplied information.
- Do not add generic marketing statements such as "clear specification summary", "ideal for buyers", "great opportunity", or similar unsupported positioning.
- Mention the location naturally.
- Use the supplied highlights as supporting information.
- Do not repeat the same information unnecessarily.
- Include a clear call-to-action.
- Do not use excessive emojis.
${languageRule(lang)}

${PLATFORM_STYLE}

==================================================
OUTPUT
==================================================

- Return ONLY the Facebook post.
- Do not write any contact name or phone number; the app adds them under the post.
- Do not explain what you did.
- Do not include labels such as "Facebook Profile Version".
- Do not wrap the response in quotation marks.
`,

      input: JSON.stringify({
        title,
        category,
        purpose,
        price,
        area,
        state,
        land_size,
        built_up,
        bedrooms,
        bathrooms,
        residential_type,
        residential_storey,
        commercial_type,
        industrial_property_type,
        industrial_zoning,
        industrial_ceiling_height,
        industrial_power_supply,
        land_type,
        tenure,
        facing,
        highlights,
        description,
      }),
    });

    return NextResponse.json({
      success: true,
      content: withContact(response.output_text, lang),
    });

  } catch (error) {
    console.error(
      "AI Facebook Content Error:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error:
          "Failed to generate Facebook content.",
        detail: describeError(error),
      },
      {
        status: 500,
      }
    );
  }
}