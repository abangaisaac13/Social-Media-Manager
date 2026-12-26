const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ALL_JOBS_PATH = path.join(__dirname, '../storage/all_jobs.json');
const DIGEST_STATE_PATH = path.join(__dirname, '../storage/digest_state.json');

const FACEBOOK_MAX_CHARS = 63206;
const DEFAULT_MAX_CHARS = FACEBOOK_MAX_CHARS;
const DEFAULT_MIN_EXPIRATION_MONTHS = 6;
const LOCAL_PATTERN = /ghana|accra|kumasi|takoradi|tamale/i;

const EXPIRY_FIELDS = [
    'expiresAt',
    'expires_at',
    'expirationDate',
    'expiration_date',
    'deadline',
    'deadline_at',
    'closingDate',
    'closing_date',
    'validThrough',
    'applicationDeadline',
    'expires_on'
];

const POSTED_FIELDS = ['addedAt', 'postedAt', 'publishedAt', 'createdAt', 'date'];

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

function parseDateMs(value) {
    if (!value) return null;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
        const ms = Date.parse(`${value.trim()}T23:59:59.999Z`);
        return Number.isFinite(ms) ? ms : null;
    }
    const ms = Date.parse(String(value));
    return Number.isFinite(ms) ? ms : null;
}

function addMonthsUtc(baseMs, monthsToAdd) {
    const base = new Date(baseMs);
    const targetYear = base.getUTCFullYear();
    const targetMonth = base.getUTCMonth() + monthsToAdd;
    const day = base.getUTCDate();

    const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
    const clampedDay = Math.min(day, lastDayOfTargetMonth);

    return Date.UTC(
        targetYear,
        targetMonth,
        clampedDay,
        base.getUTCHours(),
        base.getUTCMinutes(),
        base.getUTCSeconds(),
        base.getUTCMilliseconds()
    );
}

function getEffectiveExpirationMs(job, nowMs = Date.now(), minMonths = DEFAULT_MIN_EXPIRATION_MONTHS) {
    const safeMinMonths = Math.max(
        DEFAULT_MIN_EXPIRATION_MONTHS,
        Number.isFinite(minMonths) ? minMonths : DEFAULT_MIN_EXPIRATION_MONTHS
    );

    for (const field of EXPIRY_FIELDS) {
        const expMs = parseDateMs(job && job[field]);
        if (expMs !== null) {
            return expMs;
        }
    }

    let anchorMs = nowMs;
    for (const field of POSTED_FIELDS) {
        const postedMs = parseDateMs(job && job[field]);
        if (postedMs !== null) {
            anchorMs = postedMs;
            break;
        }
    }

    return addMonthsUtc(anchorMs, safeMinMonths);
}

function isJobExpired(job, nowMs = Date.now(), options = {}) {
    if (!job || typeof job !== 'object') return true;

    if (job.isExpired === true || job.expired === true) return true;
    const status = String(job.status || '').toLowerCase();
    if (status === 'expired' || status === 'closed' || status === 'filled') return true;

    const minMonths = typeof options === 'number'
        ? options
        : options.minExpirationMonths;

    const expirationMs = getEffectiveExpirationMs(job, nowMs, minMonths);
    return expirationMs <= nowMs;
}

function filterActiveJobs(jobs = [], options = {}) {
    const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const minMonths = options.minExpirationMonths;
    return (Array.isArray(jobs) ? jobs : []).filter(
        job => !isJobExpired(job, nowMs, { minExpirationMonths: minMonths })
    );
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

function updateCumulativeJobs(newJobs = [], options = {}) {
    ensureStorage();
    const safeNewJobs = Array.isArray(newJobs) ? newJobs : [];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const minMonths = options.minExpirationMonths;

    try {
        const existingJobs = JSON.parse(fs.readFileSync(ALL_JOBS_PATH, 'utf8'));
        const jobMap = new Map();

        if (Array.isArray(existingJobs)) {
            existingJobs.forEach((job, index) => {
                const key = getJobKey(job, index);
                const resolvedExpiryIso = new Date(
                    getEffectiveExpirationMs(job, nowMs, minMonths)
                ).toISOString();

                jobMap.set(key, {
                    ...job,
                    contentHash: key,
                    addedAt: job.addedAt || nowIso,
                    expiresAt: job.expiresAt || resolvedExpiryIso
                });
            });
        }

        safeNewJobs.forEach((job, index) => {
            if (isJobExpired(job, nowMs, { minExpirationMonths: minMonths })) {
                return;
            }

            const key = getJobKey(job, index);
            const resolvedExpiryIso = new Date(
                getEffectiveExpirationMs(job, nowMs, minMonths)
            ).toISOString();

            if (!jobMap.has(key)) {
                jobMap.set(key, {
                    ...job,
                    contentHash: key,
                    addedAt: job.addedAt || nowIso,
                    expiresAt: job.expiresAt || resolvedExpiryIso
                });
            } else {
                const existing = jobMap.get(key);
                const incomingSnippet = sanitizeText(job && job.snippet ? job.snippet : '');
                if ((!existing.snippet || existing.snippet.length < 10) && incomingSnippet) {
                    existing.snippet = incomingSnippet;
                }

                for (const field of EXPIRY_FIELDS) {
                    if (job[field]) {
                        existing[field] = job[field];
                    }
                }
                existing.expiresAt = existing.expiresAt || resolvedExpiryIso;
                jobMap.set(key, existing);
            }
        });

        const activeJobs = filterActiveJobs(Array.from(jobMap.values()), {
            nowMs,
            minExpirationMonths: minMonths
        });
        fs.writeFileSync(ALL_JOBS_PATH, JSON.stringify(activeJobs, null, 2));
        return activeJobs;
    } catch (error) {
        console.error('Error updating cumulative jobs storage:', error.message);
        return filterActiveJobs(safeNewJobs, { nowMs, minExpirationMonths: minMonths });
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

function buildPartContentHash(editionNumber, partIndex, totalParts, contentOrSignature = '') {
    if (!contentOrSignature) {
        return `digest-ed-${editionNumber}-part-${partIndex + 1}-of-${totalParts}`;
    }
    const digest = crypto
        .createHash('sha1')
        .update(String(contentOrSignature))
        .digest('hex')
        .slice(0, 10);
    return `digest-ed-${editionNumber}-part-${partIndex + 1}-of-${totalParts}-${digest}`;
}

async function generateJobDigest(currentFetchedJobs, options = {}) {
    ensureStorage();

    const requestedMaxChars = Number.isFinite(options.maxChars) && options.maxChars > 500
        ? options.maxChars
        : DEFAULT_MAX_CHARS;
    const maxChars = Math.min(requestedMaxChars, FACEBOOK_MAX_CHARS);

    const editionNumber = getNextEditionNumber();
    const allActiveJobs = updateCumulativeJobs(currentFetchedJobs, options);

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
        contentHash: buildPartContentHash(editionNumber, index, totalParts, digestText),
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
    getEffectiveExpirationMs,
    isJobExpired,
    filterActiveJobs,
    FACEBOOK_MAX_CHARS
};
