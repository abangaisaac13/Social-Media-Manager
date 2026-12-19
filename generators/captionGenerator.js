const fs = require('fs');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const CACHE_PATH = path.join(__dirname, '../storage/cache.json');

function ensureCache() {
    const dir = path.dirname(CACHE_PATH);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(CACHE_PATH)) {
        fs.writeFileSync(CACHE_PATH, JSON.stringify({}, null, 2));
    }
}

function getCachedGeneration(contentHash) {
    ensureCache();
    try {
        const cache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
        return cache[contentHash] || null;
    } catch (error) {
        console.error('[SECURITY/CACHE] Error reading cache securely:', error.message);
        return null;
    }
}

function saveCachedGeneration(contentHash, result) {
    ensureCache();
    try {
        const cache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
        cache[contentHash] = {
            ...result,
            cachedAt: new Date().toISOString()
        };
        fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2));
    } catch (error) {
        console.error('[SECURITY/CACHE] Error saving cache securely:', error.message);
    }
}

function sanitizeInput(str) {
    if (!str || typeof str !== 'string') return '';
    return str
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<[^>]*>/g, '')
        .trim();
}

function isValidUrl(url) {
    if (!url || typeof url !== 'string') return false;
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

async function generateSummaryAndCaption(item) {
    try {
        const safeTitle = sanitizeInput(item.title);
        const safeCompany = sanitizeInput(item.company || item.source || '');
        const safeSnippet = sanitizeInput(item.snippet || '');
        const safeLink = isValidUrl(item.link) ? item.link : '';
        const isJob = item.category === 'Jobs';

        const cached = getCachedGeneration(item.contentHash);
        if (cached) {
            return {
                caption: cached.caption,
                infographicUrl: null,
                imageBuffer: null
            };
        }

        const geminiApiKey = process.env.GEMINI_API_KEY;
        let aiText = '';

        const prompt = `
Write a clean, professional, and conversational social media post summarizing the content item below. Sound like a knowledgeable career advisor sharing helpful insights.

Guidelines:
- Professional, natural, and human tone.
- Use bullet points where necessary for readability.
- Avoid unnecessary emojis.
- Maximum 130 words.
- Do NOT use any bold markdown asterisks (**). Keep text plain and clean.
- Avoid any rigid headings like "Key Points" or "Call To Action".
${isJob
    ? '- For this Job Listing: Provide a clear overview of the role, minimum qualifications in clean bullet points (explicitly highlighting when roles are open to candidates with practical skills, portfolios, or no formal degree required), and direct candidates to apply via the official link provided.'
    : '- For this News/Update: Provide key details and invite professional discussion in the comments.' }

Content Title: ${safeTitle}
Content Source/Details: ${safeCompany} - ${safeSnippet}
Category: ${sanitizeInput(item.category)}
`.trim();

        if (geminiApiKey && geminiApiKey !== 'your_gemini_api_key_here') {
            try {
                const genAI = new GoogleGenerativeAI(geminiApiKey);
                const geminiModel = genAI.getGenerativeModel({ model: "gemini-3.8-flash" });
                const result = await geminiModel.generateContent(prompt);
                aiText = result.response.text().trim();
            } catch (geminiError) {
                try {
                    const genAI = new GoogleGenerativeAI(geminiApiKey);
                    const fallbackModel = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
                    const fallbackResult = await fallbackModel.generateContent(prompt);
                    aiText = fallbackResult.response.text().trim();
                } catch (fallbackError) {
                    // fallback below
                }
            }
        }

        if (!aiText) {
            if (isJob) {
                aiText = `
${safeTitle} at ${safeCompany || 'Verified Employer'}
Location: ${sanitizeInput(item.location || 'Remote / Africa & Worldwide')}

This role offers an exceptional opportunity for career growth and professional advancement, welcoming qualified candidates with practical skills, portfolios, or equivalent experience (no formal degree required for applicable entry and skills-based roles).

Minimum Qualifications:
- Practical experience, portfolio, or relevant background.
- Strong technical, organizational, and communication skills.

Apply via official link:
${safeLink}
`;
            } else {
                aiText = `
${safeTitle}
Source: ${safeCompany || 'Trusted Source'}

Important updates and community insights regarding this development.

What are your thoughts on this? Drop a comment below, like this post, and share with your network!
`;
            }
        }

        let finalAiText = aiText;
        if (isJob) {
            if (safeLink && !finalAiText.includes(safeLink)) {
                finalAiText += `\n\nApply via official link:\n${safeLink}`;
            }
            if (!finalAiText.includes('Safety Reminder')) {
                finalAiText += `\n\nSafety Reminder: While we curate opportunities from trusted sources, please exercise caution. Never pay any money or fees to apply or secure employment.`;
            }
        }

        const generationResult = {
            caption: `${finalAiText}\n\n#OpportunitiesAndInsightsAfrica #DailyOpportunityHub #CareerGrowth #News`,
            infographicUrl: null,
            imageBuffer: null
        };

        saveCachedGeneration(item.contentHash, generationResult);

        return {
            caption: generationResult.caption,
            infographicUrl: null,
            imageBuffer: null
        };
    } catch (error) {
        return {
            caption: `${sanitizeInput(item.title)}\n\nExplore this opportunity today!\n\n#OpportunitiesAndInsightsAfrica #DailyOpportunityHub`,
            infographicUrl: null,
            imageBuffer: null
        };
    }
}

module.exports = { generateSummaryAndCaption };
