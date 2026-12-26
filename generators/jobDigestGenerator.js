/*
const fs = require('fs');
const path = require('path');

const ALL_JOBS_PATH = path.join(__dirname, '../storage/all_jobs.json');
const DIGEST_STATE_PATH = path.join(__dirname, '../storage/digest_state.json');

const DEFAULT_MAX_CHARS = 6000;
const LOCAL_PATTERN = /ghana|accra|kumasi|takoradi|tamale/i;

function ensureStorage() {
    const dir = path.dirname(ALL_JOBS_PATH);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(ALL_JOBS_PATH)) {
        fs.writeFileSync(ALL_JOBS_PATH, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(DIGEST_STATE_PATH)) {
        fs.writeFileSync(DIGEST_STATE_PATH, JSON.stringify({ edition: 0 }, null, 2));
    }
}

function getNextEditionNumber() {
    ensureStorage();
    try {
        const state = JSON.parse(fs.readFileSync(DIGEST_STATE_PATH, 'utf8'));
        const nextEdition = (state.edition || 0) + 1;
        state.edition = nextEdition;
        fs.writeFileSync(DIGEST_STATE_PATH, JSON.stringify(state, null, 2));
        return nextEdition;
    } catch (error) {
        console.error('Error updating digest edition state:', error.message);
        return 1;
    }
}

function sanitizeText(value = '') {
    return String(value)
        .replace(/<[^>]*>/g, '')
        .replace(/\uFFFD|â[\u0080-\u00BF]{1,2}/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
}

function getJobKey(job, fallbackIndex) {
    if (job && typeof job.contentHash === 'string' && job.contentHash.trim()) {
        return job.contentHash.trim();
    }
    if (job && typeof job.link === 'string' && job.link.trim()) {
        return job.link.trim();
    }
    const title = sanitizeText(job && job.title ? job.title : 'untitled');
    const company = sanitizeText(job && job.company ? job.company : 'company');
    return `${title}::${company}::${fallbackIndex}`;
}

function updateCumulativeJobs(newJobs = []) {
    ensureStorage();
    const safeNewJobs = Array.isArray(newJobs) ? newJobs : [];

    try {
        const existingJobs = JSON.parse(fs.readFileSync(ALL_JOBS_PATH, 'utf8'));
        const jobMap = new Map();

        if (Array.isArray(existingJobs)) {
            existingJobs.forEach((job, index) => {
                const key = getJobKey(job, index);
                jobMap.set(key, { ...job, contentHash: key });
            });
        }

        safeNewJobs.forEach((job, index) => {
            const key = getJobKey(job, index);
            if (!jobMap.has(key)) {
                jobMap.set(key, {
                    ...job,
                    contentHash: key,
                    addedAt: new Date().toISOString()
                });
            } else {
                const existing = jobMap.get(key);
                const incomingSnippet = sanitizeText(job && job.snippet ? job.snippet : '');
                if ((!existing.snippet || existing.snippet.length < 10) && incomingSnippet) {
                    existing.snippet = incomingSnippet;
                    jobMap.set(key, existing);
                }
            }
        });

        const cumulativeJobs = Array.from(jobMap.values());
        fs.writeFileSync(ALL_JOBS_PATH, JSON.stringify(cumulativeJobs, null, 2));
        return cumulativeJobs;
    } catch (error) {
        console.error('Error updating cumulative jobs storage:', error.message);
        return safeNewJobs;
    }
}

function isLocalGhanaJob(job) {
    const location = sanitizeText(job && job.location ? job.location : '');
    const title = sanitizeText(job && job.title ? job.title : '');
    return LOCAL_PATTERN.test(location) || /\bghana\b/i.test(title);
}

function formatJobListing(job, index) {
    const title = sanitizeText(job && job.title ? job.title : 'Untitled Role');
    const company = sanitizeText(job && job.company ? job.company : 'Company');
    const location = sanitizeText(job && job.location ? job.location : 'Remote');
    const link = sanitizeText(job && job.link ? job.link : '');
    const rawSnippet = sanitizeText(job && job.snippet ? job.snippet : '');

    const cleanDesc = rawSnippet.length > 5
        ? `${rawSnippet.slice(0, 140)}...`
        : `Exciting career opportunity for ${title} at ${company}. Open to qualified professionals across Africa and worldwide.`;

    const cleanQual = job && job.minQualifications
        ? sanitizeText(job.minQualifications)
        : `For the minimum qualifications of this job, please visit the official job link: ${link}`;

    return (
        `${index + 1}. ${title} at ${company}\n` +
        `   - Description: ${cleanDesc}\n` +
        `   - Location: ${location}\n` +
        `   - Minimum Qualifications: ${cleanQual}\n` +
        `   - Apply: ${link}\n\n`
    );
}

function buildDigestHeader(editionNumber, partIndex, totalParts) {
    const partSuffix = totalParts > 1 ? ` (Part ${partIndex + 1}/${totalParts})` : '';
    return `Active Job Openings: Edition ${editionNumber}${partSuffix}\nFind your dream job here\n\n`;
}

function buildDigestFooter(editionNumber) {
    return (
        `Safety Reminder: While we curate opportunities from trusted sources, please exercise caution. Never pay any money or fees to apply or secure employment.\n\n` +
        `#DailyOpportunityHub #CareerGrowth #RemoteJobs #GhanaJobs #JobSearch #Edition${editionNumber}`
    );
}

function splitSectionsDynamically(sections, editionNumber, maxChars) {
    const footer = buildDigestFooter(editionNumber);
    const sampleHeader = buildDigestHeader(editionNumber, 0, 99);
    const overhead = sampleHeader.length + footer.length + 12;
    const bodyBudget = Math.max(500, maxChars - overhead);

    const chunks = [];
    let currentBody = '';
    let activeHeading = '';

    for (const section of sections) {
        const heading = `${section.heading}\n`;

        if (activeHeading !== heading) {
            if (currentBody.trim().length > 0 && currentBody.length + heading.length > bodyBudget) {
                chunks.push(currentBody.trim());
                currentBody = '';
            }
            activeHeading = heading;
            currentBody += heading;
        }

        for (const entry of section.entries) {
            const safeEntry = entry.length > bodyBudget
                ? `${entry.slice(0, Math.max(150, bodyBudget - 40))}...\n\n`
                : entry;

            if (currentBody.trim().length > 0 && currentBody.length + safeEntry.length > bodyBudget) {
                chunks.push(currentBody.trim());
                currentBody = `${heading}${safeEntry}`;
            } else {
                currentBody += safeEntry;
            }
        }
    }

    if (currentBody.trim().length > 0) {
        chunks.push(currentBody.trim());
    }

    const totalParts = chunks.length;

    return chunks.map((body, index) => {
        const header = buildDigestHeader(editionNumber, index, totalParts);
        const tail = index === totalParts - 1 ? `\n\n${footer}` : '';
        const fullPost = `${header}${body}${tail}`;

        if (fullPost.length <= maxChars) {
            return fullPost;
        }

        const allowedBodyLen = Math.max(100, maxChars - header.length - tail.length - 6);
        return `${header}${body.slice(0, allowedBodyLen)}...${tail}`;
    });
}

function buildPartContentHash(editionNumber, partIndex, totalParts, runSignature = '') {
    const sigPart = runSignature ? `-${runSignature}` : '';
    return `digest-ed-${editionNumber}-part-${partIndex + 1}-of-${totalParts}${sigPart}`;
}

async function generateJobDigest(currentFetchedJobs, options = {}) {
    ensureStorage();

    const maxChars = Number.isFinite(options.maxChars) && options.maxChars > 500
        ? options.maxChars
        : DEFAULT_MAX_CHARS;

    const editionNumber = getNextEditionNumber();
    const allActiveJobs = updateCumulativeJobs(currentFetchedJobs);

    const localJobs = allActiveJobs.filter(isLocalGhanaJob);
    const internationalJobs = allActiveJobs.filter(job => !isLocalGhanaJob(job));

    // Always keep exactly two listing sections: Ghana and International/Global Remote.
    const sections = [
        {
            heading: 'Local Opportunities (Ghana)',
            entries: localJobs.length > 0
                ? localJobs.map((job, idx) => formatJobListing(job, idx))
                : ['- New local Ghana listings updating shortly.\n\n']
        },
        {
            heading: 'International & Global Remote Opportunities',
            entries: internationalJobs.length > 0
                ? internationalJobs.map((job, idx) => formatJobListing(job, idx))
                : ['- New international remote listings updating shortly.\n\n']
        }
    ];

    const parts = splitSectionsDynamically(sections, editionNumber, maxChars);
    const totalParts = parts.length;

    const posts = parts.map((digestText, index) => ({
        partNumber: index + 1,
        totalParts,
        contentHash: buildPartContentHash(editionNumber, index, totalParts),
        title: `Active Job Openings: Edition ${editionNumber}${totalParts > 1 ? ` (Part ${index + 1}/${totalParts})` : ''}`,
        category: 'job_digest',
        digestText,
        characterCount: digestText.length
    }));

    return {
        editionNumber,
        parts,
        posts,
        partCount: totalParts,
        digestText: parts[0] || '',
        localCount: localJobs.length,
        internationalCount: internationalJobs.length,
        totalActiveJobs: allActiveJobs.length,
        maxChars
    };
}

module.exports = {
    generateJobDigest,
    buildPartContentHash
};
*/
const fs = require('fs');
const path = require('path');

const ALL_JOBS_PATH = path.join(__dirname, '../storage/all_jobs.json');
const DIGEST_STATE_PATH = path.join(__dirname, '../storage/digest_state.json');

const FACEBOOK_MAX_CHARS = 63206;
const DEFAULT_MAX_CHARS = FACEBOOK_MAX_CHARS;
const LOCAL_PATTERN = /ghana|accra|kumasi|takoradi|tamale/i;

function ensureStorage() {
    const dir = path.dirname(ALL_JOBS_PATH);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(ALL_JOBS_PATH)) {
        fs.writeFileSync(ALL_JOBS_PATH, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(DIGEST_STATE_PATH)) {
        fs.writeFileSync(DIGEST_STATE_PATH, JSON.stringify({ edition: 0 }, null, 2));
    }
}

function getNextEditionNumber() {
    ensureStorage();
    try {
        const state = JSON.parse(fs.readFileSync(DIGEST_STATE_PATH, 'utf8'));
        const nextEdition = (state.edition || 0) + 1;
        state.edition = nextEdition;
        fs.writeFileSync(DIGEST_STATE_PATH, JSON.stringify(state, null, 2));
        return nextEdition;
    } catch (error) {
        console.error('Error updating digest edition state:', error.message);
        return 1;
    }
}

function sanitizeText(value = '') {
    return String(value)
        .replace(/<[^>]*>/g, '')
        .replace(/\uFFFD|â[\u0080-\u00BF]{1,2}/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
}

function getJobKey(job, fallbackIndex) {
    if (job && typeof job.contentHash === 'string' && job.contentHash.trim()) {
        return job.contentHash.trim();
    }
    if (job && typeof job.link === 'string' && job.link.trim()) {
        return job.link.trim();
    }
    const title = sanitizeText(job && job.title ? job.title : 'untitled');
    const company = sanitizeText(job && job.company ? job.company : 'company');
    return `${title}::${company}::${fallbackIndex}`;
}

function updateCumulativeJobs(newJobs = []) {
    ensureStorage();
    const safeNewJobs = Array.isArray(newJobs) ? newJobs : [];

    try {
        const existingJobs = JSON.parse(fs.readFileSync(ALL_JOBS_PATH, 'utf8'));
        const jobMap = new Map();

        if (Array.isArray(existingJobs)) {
            existingJobs.forEach((job, index) => {
                const key = getJobKey(job, index);
                jobMap.set(key, { ...job, contentHash: key });
            });
        }

        safeNewJobs.forEach((job, index) => {
            const key = getJobKey(job, index);
            if (!jobMap.has(key)) {
                jobMap.set(key, {
                    ...job,
                    contentHash: key,
                    addedAt: new Date().toISOString()
                });
            } else {
                const existing = jobMap.get(key);
                const incomingSnippet = sanitizeText(job && job.snippet ? job.snippet : '');
                if ((!existing.snippet || existing.snippet.length < 10) && incomingSnippet) {
                    existing.snippet = incomingSnippet;
                    jobMap.set(key, existing);
                }
            }
        });

        const cumulativeJobs = Array.from(jobMap.values());
        fs.writeFileSync(ALL_JOBS_PATH, JSON.stringify(cumulativeJobs, null, 2));
        return cumulativeJobs;
    } catch (error) {
        console.error('Error updating cumulative jobs storage:', error.message);
        return safeNewJobs;
    }
}

function isLocalGhanaJob(job) {
    const location = sanitizeText(job && job.location ? job.location : '');
    const title = sanitizeText(job && job.title ? job.title : '');
    return LOCAL_PATTERN.test(location) || /\bghana\b/i.test(title);
}

function formatJobListing(job, index) {
    const title = sanitizeText(job && job.title ? job.title : 'Untitled Role');
    const company = sanitizeText(job && job.company ? job.company : 'Company');
    const location = sanitizeText(job && job.location ? job.location : 'Remote');
    const link = sanitizeText(job && job.link ? job.link : '');

    return (
        `${index + 1}. ${title} at ${company}\n` +
        `   - Location: ${location}\n` +
        `   - Apply: ${link}\n\n`
    );
}

function buildDigestHeader(editionNumber, partIndex, totalParts) {
    const partSuffix = totalParts > 1 ? ` (Part ${partIndex + 1}/${totalParts})` : '';
    return `Active Job Openings: Edition ${editionNumber}${partSuffix}\nFind your dream job here\n\n`;
}

function buildDigestFooter(editionNumber) {
    return (
        `Safety Reminder: While we curate opportunities from trusted sources, please exercise caution. Never pay any money or fees to apply or secure employment.\n\n` +
        `#DailyOpportunityHub #CareerGrowth #RemoteJobs #GhanaJobs #JobSearch #Edition${editionNumber}`
    );
}

function splitSectionsDynamically(sections, editionNumber, maxChars) {
    const footer = buildDigestFooter(editionNumber);
    const sampleHeader = buildDigestHeader(editionNumber, 0, 99);
    const overhead = sampleHeader.length + footer.length + 12;
    const bodyBudget = Math.max(500, maxChars - overhead);

    const chunks = [];
    let currentBody = '';
    let activeHeading = '';

    for (const section of sections) {
        const heading = `${section.heading}\n`;

        if (activeHeading !== heading) {
            if (currentBody.trim().length > 0 && currentBody.length + heading.length > bodyBudget) {
                chunks.push(currentBody.trim());
                currentBody = '';
            }
            activeHeading = heading;
            currentBody += heading;
        }

        for (const entry of section.entries) {
            const safeEntry = entry.length > bodyBudget
                ? `${entry.slice(0, Math.max(150, bodyBudget - 40))}...\n\n`
                : entry;

            if (currentBody.trim().length > 0 && currentBody.length + safeEntry.length > bodyBudget) {
                chunks.push(currentBody.trim());
                currentBody = `${heading}${safeEntry}`;
            } else {
                currentBody += safeEntry;
            }
        }
    }

    if (currentBody.trim().length > 0) {
        chunks.push(currentBody.trim());
    }

    const totalParts = chunks.length;

    return chunks.map((body, index) => {
        const header = buildDigestHeader(editionNumber, index, totalParts);
        const tail = index === totalParts - 1 ? `\n\n${footer}` : '';
        const fullPost = `${header}${body}${tail}`;

        if (fullPost.length <= maxChars) {
            return fullPost;
        }

        const allowedBodyLen = Math.max(100, maxChars - header.length - tail.length - 6);
        return `${header}${body.slice(0, allowedBodyLen)}...${tail}`;
    });
}

function buildPartContentHash(editionNumber, partIndex, totalParts, runSignature = '') {
    const sigPart = runSignature ? `-${runSignature}` : '';
    return `digest-ed-${editionNumber}-part-${partIndex + 1}-of-${totalParts}${sigPart}`;
}

async function generateJobDigest(currentFetchedJobs, options = {}) {
    ensureStorage();

    const requestedMaxChars = Number.isFinite(options.maxChars) && options.maxChars > 500
        ? options.maxChars
        : DEFAULT_MAX_CHARS;
    const maxChars = Math.min(requestedMaxChars, FACEBOOK_MAX_CHARS);

    const editionNumber = getNextEditionNumber();
    const allActiveJobs = updateCumulativeJobs(currentFetchedJobs);

    const localJobs = allActiveJobs.filter(isLocalGhanaJob);
    const internationalJobs = allActiveJobs.filter(job => !isLocalGhanaJob(job));

    const sections = [
        {
            heading: 'Local Opportunities (Ghana)',
            entries: localJobs.length > 0
                ? localJobs.map((job, idx) => formatJobListing(job, idx))
                : ['- New local Ghana listings updating shortly.\n\n']
        },
        {
            heading: 'International & Global Remote Opportunities',
            entries: internationalJobs.length > 0
                ? internationalJobs.map((job, idx) => formatJobListing(job, idx))
                : ['- New international remote listings updating shortly.\n\n']
        }
    ];

    const parts = splitSectionsDynamically(sections, editionNumber, maxChars);
    const totalParts = parts.length;

    const posts = parts.map((digestText, index) => ({
        partNumber: index + 1,
        totalParts,
        contentHash: buildPartContentHash(editionNumber, index, totalParts),
        title: `Active Job Openings: Edition ${editionNumber}${totalParts > 1 ? ` (Part ${index + 1}/${totalParts})` : ''}`,
        category: 'job_digest',
        digestText,
        characterCount: digestText.length
    }));

    return {
        editionNumber,
        parts,
        posts,
        partCount: totalParts,
        digestText: parts[0] || '',
        localCount: localJobs.length,
        internationalCount: internationalJobs.length,
        totalActiveJobs: allActiveJobs.length,
        maxChars
    };
}

module.exports = {
    generateJobDigest,
    buildPartContentHash,
    FACEBOOK_MAX_CHARS
};

