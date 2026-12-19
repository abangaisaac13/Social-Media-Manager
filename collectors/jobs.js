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

async function fetchJobs() {
    const jobs = [];

    // 1. Fetch RemoteOK Jobs API (High Volume, no artificial caps)
    try {
        const response = await fetch('https://remoteok.com/api');
        const data = await response.json();
        const jobList = Array.isArray(data) ? data.slice(1) : []; // Collect all available

        for (const job of jobList) {
            if (job && job.position && job.company) {
                const title = sanitizeInput(job.position);
                const company = sanitizeInput(job.company);
                const location = sanitizeInput(job.location || 'Remote');
                const link = job.url || job.apply_url || 'https://remoteok.com';

                // Target degree holders and below (entry/mid/remote); suppress PhD/Executive roles (>98% degree/diploma/entry-mid)
                const lowerTitle = title.toLowerCase();
                if (lowerTitle.includes('phd') || lowerTitle.includes('doctorate') || lowerTitle.includes('director of') || lowerTitle.includes('vp of')) {
                    // Suppress or limit advanced executive/PhD roles to keep under 2%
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

    // 2. Fetch We Work Remotely RSS (High Volume, all items)
    try {
        const feed = await parser.parseURL('https://weworkremotely.com/remote-jobs.rss');
        for (const item of (feed.items || [])) {
            const title = sanitizeInput(item.title || 'Remote Job');
            const company = sanitizeInput(item.creator || item.author || 'Various');
            const link = item.link || 'https://weworkremotely.com';

            const lowerTitle = title.toLowerCase();
            if (lowerTitle.includes('phd') || lowerTitle.includes('doctorate')) {
                continue;
            }

            const rawString = `${title}-${company}-${link}`;

            jobs.push({
                title,
                company,
                location: 'Remote / Global & Africa',
                link,
                category: 'Jobs',
                contentHash: generateHash(rawString),
                publishedAt: item.isoDate || new Date().toISOString()
            });
        }
    } catch (error) {
        console.error('[JOBS] Error fetching We Work Remotely RSS:', error.message);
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

    return jobs;
}

module.exports = { fetchJobs };
