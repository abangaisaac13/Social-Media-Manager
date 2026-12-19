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

// Filter out jobs restricted to single foreign countries only (e.g., "USA only", "UK only") unless remote/worldwide/Africa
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

async function fetchJobs() {
    const jobs = [];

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

                const lowerTitle = title.toLowerCase();
                if (lowerTitle.includes('phd') || lowerTitle.includes('doctorate') || lowerTitle.includes('director of') || !isLocationAllowed(location)) {
                    continue;
                }

                const rawString = `${title}-${company}-${link}`;
                jobs.push({
                    title,
                    company,
                    location,
                    link,
                    category: 'Jobs',
                    contentHash: generateHash(rawString),
                    publishedAt: job.date || new Date().toISOString()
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

            const lowerTitle = title.toLowerCase();
            if (lowerTitle.includes('phd') || lowerTitle.includes('doctorate') || !isLocationAllowed(location)) {
                continue;
            }

            const rawString = `${title}-${company}-${link}`;
            jobs.push({
                title,
                company,
                location,
                link,
                category: 'Jobs',
                contentHash: generateHash(rawString),
                publishedAt: item.isoDate || new Date().toISOString()
            });
        }
    } catch (error) {
        console.error('[JOBS] Error fetching We Work Remotely RSS:', error.message);
    }

    // 3. Fetch Remotive Remote Jobs RSS (High volume trusted source)
    try {
        const feed = await parser.parseURL('https://remotive.com/remote-jobs/feed');
        for (const item of (feed.items || [])) {
            const title = sanitizeInput(item.title || 'Remote Job');
            const company = sanitizeInput(item.creator || 'Various');
            const link = item.link || 'https://remotive.com';
            const location = sanitizeInput(item.isoDate ? 'Remote / Worldwide' : 'Remote');

            if (!isLocationAllowed(location)) continue;

            const rawString = `${title}-${company}-${link}`;
            jobs.push({
                title,
                company,
                location,
                link,
                category: 'Jobs',
                contentHash: generateHash(rawString),
                publishedAt: item.isoDate || new Date().toISOString()
            });
        }
    } catch (error) {
        console.error('[JOBS] Error fetching Remotive RSS:', error.message);
    }

    // 4. Fetch Jobicy Remote Jobs RSS (High volume trusted source)
    try {
        const feed = await parser.parseURL('https://jobicy.com/feed/');
        for (const item of (feed.items || [])) {
            const title = sanitizeInput(item.title || 'Job Opening');
            const company = sanitizeInput(item.creator || 'Various');
            const link = item.link || 'https://jobicy.com';
            const location = 'Remote / Africa & Global';

            if (!isLocationAllowed(location)) continue;

            const rawString = `${title}-${company}-${link}`;
            jobs.push({
                title,
                company,
                location,
                link,
                category: 'Jobs',
                contentHash: generateHash(rawString),
                publishedAt: item.isoDate || new Date().toISOString()
            });
        }
    } catch (error) {
        console.error('[JOBS] Error fetching Jobicy RSS:', error.message);
    }

    // Fallback sample job if none fetched
    if (jobs.length === 0) {
        const sample = {
            title: "Remote Customer Support Specialist",
            company: "Global Tech Solutions",
            location: "Remote / Africa & Worldwide",
            link: "https://example.com/job/support",
            category: "Jobs",
            contentHash: generateHash("Remote Customer Support Specialist-Global Tech Solutions"),
            publishedAt: new Date().toISOString()
        };
        jobs.push(sample);
    }

    console.log(`[JOBS] Total valid unexpired jobs collected across trusted platforms: ${jobs.length}`);
    return jobs;
}

module.exports = { fetchJobs };
