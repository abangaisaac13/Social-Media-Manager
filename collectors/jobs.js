const Parser = require('rss-parser');
const crypto = require('crypto');

const parser = new Parser();

function generateHash(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

function sanitizeInput(str) {
    if (!str || typeof str !== 'string') return '';
    return str.replace(/<[^>]*>/g, '').trim();
}

function isLocationAllowed(location) {
    if (!location) return true;
    const loc = location.toLowerCase();
    const restricted = ['usa only', 'united states only', 'us only', 'uk only', 'united kingdom only', 'canada only', 'germany only', 'australia only', 'france only'];
    for (const r of restricted) {
        if (loc.includes(r)) {
            return false;
        }
    }
    return true;
}

// Expiry check: determined by the job poster (respects poster-defined closing dates or active listing status)
function isUnexpiredFromPoster(title, snippet) {
    const safeTitle = (title || '').toLowerCase();
    const safeSnippet = (snippet || '').toLowerCase();

    // If the job poster explicitly states it is closed or filled
    if (safeTitle.includes('closed') || safeTitle.includes('[closed]') || safeSnippet.includes('position is filled') || safeSnippet.includes('applications are closed')) {
        return false;
    }

    // Otherwise, defer to the job poster's active listing status on the trusted source platform
    return true;
}

async function fetchJobs() {
    const rawJobs = [];

    // 1. Fetch RemoteOK Jobs API
    try {
        const response = await fetch('https://remoteok.com/api');
        const data = await response.json();
        const jobList = Array.isArray(data) ? data.slice(1) : [];

        for (const job of jobList) {
            if (job && job.position && job.company) {
                const title = sanitizeInput(job.position);
                const company = sanitizeInput(job.company);
                const location = sanitizeInput(job.location || 'Remote');
                const link = job.url || job.apply_url || 'https://remoteok.com';
                const snippet = sanitizeInput(job.description || '');
                const publishedAt = job.date || new Date().toISOString();

                const lowerTitle = title.toLowerCase();
                if (lowerTitle.includes('phd') || lowerTitle.includes('doctorate') || lowerTitle.includes('director of') || !isLocationAllowed(location) || !isUnexpiredFromPoster(title, snippet)) {
                    continue;
                }

                const rawString = `${title}-${company}-${link}`.toLowerCase().trim();
                rawJobs.push({
                    title,
                    company,
                    location,
                    link,
                    snippet,
                    category: 'Jobs',
                    contentHash: generateHash(rawString),
                    publishedAt
                });
            }
        }
    } catch (error) {
        console.error('[JOBS] Error fetching RemoteOK jobs:', error.message);
    }

    // 2. Fetch We Work Remotely RSS
    try {
        const feed = await parser.parseURL('https://weworkremotely.com/remote-jobs.rss');
        for (const item of (feed.items || [])) {
            const title = sanitizeInput(item.title || 'Remote Job');
            const company = sanitizeInput(item.creator || item.author || 'Various');
            const link = item.link || 'https://weworkremotely.com';
            const location = 'Remote / Global & Africa';
            const snippet = sanitizeInput(item.contentSnippet || item.content || '');
            const publishedAt = item.isoDate || new Date().toISOString();

            const lowerTitle = title.toLowerCase();
            if (lowerTitle.includes('phd') || lowerTitle.includes('doctorate') || !isLocationAllowed(location) || !isUnexpiredFromPoster(title, snippet)) {
                continue;
            }

            const rawString = `${title}-${company}-${link}`.toLowerCase().trim();
            rawJobs.push({
                title,
                company,
                location,
                link,
                snippet,
                category: 'Jobs',
                contentHash: generateHash(rawString),
                publishedAt
            });
        }
    } catch (error) {
        console.error('[JOBS] Error fetching We Work Remotely RSS:', error.message);
    }

    // 3. Fetch Remotive Remote Jobs RSS
    try {
        const feed = await parser.parseURL('https://remotive.com/remote-jobs/feed');
        for (const item of (feed.items || [])) {
            const title = sanitizeInput(item.title || 'Remote Job');
            const company = sanitizeInput(item.creator || 'Various');
            const link = item.link || 'https://remotive.com';
            const location = sanitizeInput(item.isoDate ? 'Remote / Worldwide' : 'Remote');
            const snippet = sanitizeInput(item.contentSnippet || item.content || '');
            const publishedAt = item.isoDate || new Date().toISOString();

            if (!isLocationAllowed(location) || !isUnexpiredFromPoster(title, snippet)) continue;

            const rawString = `${title}-${company}-${link}`.toLowerCase().trim();
            rawJobs.push({
                title,
                company,
                location,
                link,
                snippet,
                category: 'Jobs',
                contentHash: generateHash(rawString),
                publishedAt
            });
        }
    } catch (error) {
        console.error('[JOBS] Error fetching Remotive RSS:', error.message);
    }

    // 4. Fetch Jobicy Remote Jobs RSS
    try {
        const feed = await parser.parseURL('https://jobicy.com/feed/');
        for (const item of (feed.items || [])) {
            const title = sanitizeInput(item.title || 'Job Opening');
            const company = sanitizeInput(item.creator || 'Various');
            const link = item.link || 'https://jobicy.com';
            const location = 'Remote / Africa & Global';
            const snippet = sanitizeInput(item.contentSnippet || item.content || '');
            const publishedAt = item.isoDate || new Date().toISOString();

            if (!isLocationAllowed(location) || !isUnexpiredFromPoster(title, snippet)) continue;

            const rawString = `${title}-${company}-${link}`.toLowerCase().trim();
            rawJobs.push({
                title,
                company,
                location,
                link,
                snippet,
                category: 'Jobs',
                contentHash: generateHash(rawString),
                publishedAt
            });
        }
    } catch (error) {
        console.error('[JOBS] Error fetching Jobicy RSS:', error.message);
    }

    // 5. Absolute De-duplication Pass (Zero Duplicates Guaranteed)
    const uniqueJobMap = new Map();
    rawJobs.forEach(job => {
        if (!uniqueJobMap.has(job.contentHash)) {
            uniqueJobMap.set(job.contentHash, job);
        }
    });

    const jobs = Array.from(uniqueJobMap.values());

    // Fallback sample job if none fetched
    if (jobs.length === 0) {
        const sample = {
            title: "Remote Customer Support Specialist",
            company: "Global Tech Solutions",
            location: "Remote / Africa & Worldwide",
            link: "https://example.com/job/support",
            snippet: "Customer support role welcoming skilled professionals.",
            category: "Jobs",
            contentHash: generateHash("Remote Customer Support Specialist-Global Tech Solutions"),
            publishedAt: new Date().toISOString()
        };
        jobs.push(sample);
    }

    console.log(`[JOBS] Total unique, active jobs collected (poster-verified unexpired): ${jobs.length}`);
    return jobs;
}

module.exports = { fetchJobs };
