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
Write a warm, conversational, and engaging social media post summarizing the content item below. Sound like a friendly career mentor or community builder sharing exciting updates with friends.

Guidelines:
- Warm, natural, and human tone.
- No robotic phrasing or sensationalism.
- Maximum 130 words.
- Bold the headline using markdown (e.g. **Headline**).
- Avoid any rigid headings like "Key Points" or "Call To Action".
${isJob
    ? '- For this Job Listing: Share a brief friendly overview of the role, note that it is open to qualified candidates across Africa and worldwide, and warmly invite interested people to check out the official application link.'
    : '- For this News/Update: Share the key insight in a conversational way and warmly ask followers for their thoughts in the comments.' }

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
**${safeTitle}** at ${safeCompany || 'Verified Employer'}
Location: ${sanitizeInfo = sanitizeInput(item.location || 'Remote / Africa & Worldwide')}

We spotted this fantastic opportunity and wanted to share it with our community! It’s a great role for anyone looking to grow their career with solid, verified requirements.

What you'll need:
- Relevant background or hands-on experience.
- Great communication and problem-solving skills.

Ready to apply? Check out the official link below:
${safeLink}
`;
            } else {
                aiText = `
**${safeTitle}**
Source: ${safeCompany || 'Trusted Source'}

Here’s an important development we’re following closely. What are your thoughts on this? Drop a comment below and let's chat about it!
`;
            }
        }

        let finalAiText = aiText;
        if (isJob) {
            if (safeLink && !finalAiText.includes(safeLink)) {
                finalAiText += `\n\nApply via official link:\n${safeLink}`;
            }
            if (!finalAiText.includes('Safety Reminder')) {
                finalAiText += `\n\n⚠️ Safety Reminder: While we curate opportunities from trusted sources, please exercise caution. Never pay any money or fees to apply or secure employment.`;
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
            caption: `**${sanitizeInput(item.title)}**\n\nWe found this exciting update for you! Check it out below.\n\n#OpportunitiesAndInsightsAfrica #DailyOpportunityHub`,
            infographicUrl: null,
            imageBuffer: null
        };
    }
}

module.exports = { generateSummaryAndCaption };
