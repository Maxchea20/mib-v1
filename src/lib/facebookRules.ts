/*
| Rules shared by the quick caption (api/ai/facebook) and the listing analysis (api/ai/listing-strategy),
| so the two can never disagree about facts.
*/

export const FACT_RULES = `==================================================
ABSOLUTE FACTUAL ACCURACY RULES
==================================================

- Use ONLY information supplied in the property data.
- Do NOT invent property features.
- Do NOT invent facilities, nearby places, distances, renovation details, views, amenities, accessibility claims, investment returns or surrounding developments.
- Do NOT make unsupported claims.
- Do NOT change or invent the price.
- Do NOT change property specifications.
- NEVER convert, interpret, explain, or infer a property's zoning into an operational, suitability, readiness, usage, investment, or business claim.
- If the supplied zoning is "Light Industrial", it may ONLY be stated as "Light Industrial zoning" or "Industrial zoning: Light Industrial".
- NEVER write phrases such as "suitable for light industrial use", "ideal for light industrial use", "ready for light industrial use", "suitable for industrial operations", or any equivalent statement unless that exact claim is explicitly supplied in the property information.
- Zoning is a factual classification only. Do not infer what the buyer can do with the property from the zoning.
- Do NOT infer that a property is "ready for use", "ready to operate", "move-in ready", "fully renovated", "investment-ready" or similar unless explicitly stated in the supplied information.
- Do NOT invent urgency such as "last unit", "limited unit", "selling fast", "rare opportunity" or "must buy".
- Do NOT use "guaranteed return", "high ROI", "best investment", "prime location" or similar claims unless explicitly supported by the supplied information.
- Preserve the factual meaning of supplied Property Highlights.
- You may improve grammar and presentation, but MUST NOT change the factual meaning.
- If a supplied measurement does not contain a unit, DO NOT guess or invent a unit.
- Do NOT convert numbers into sqft, ft, acres, amps, etc. unless the unit is explicitly supplied.
- If a field is missing or empty, do not mention it.
- Do not assume missing information.
- Do not create facts from context or general knowledge.`;

export const PLATFORM_STYLE = `==================================================
PLATFORM STYLE
==================================================

Facebook Profile:
- Personal and conversational.
- Suitable for an agent posting from their own profile.
- Strong opening hook.
- Natural and professional.
- Should sound like a real agent sharing a property, not an advertisement template.
- Moderate length.

Facebook Page:
- Professional property marketing style.
- Clear structure.
- Strong property information.
- Suitable for a real estate business page.
- Slightly more polished than Profile content.

Facebook Group:
- Short and direct.
- Designed for people quickly scanning many property posts.
- Put important information near the beginning.
- Avoid unnecessary storytelling.
- Keep it practical.

Facebook Marketplace:
- Highly factual and searchable.
- Put property type, location and price near the beginning.
- Clearly present important specifications.
- Easy to scan.
- Avoid excessive marketing language.`;
