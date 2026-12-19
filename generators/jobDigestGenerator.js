const fs = require('fs');
const path = require('path');

const ALL_JOBS_PATH = path.join(__dirname, '../storage/all_jobs.json');
const DIGEST_STATE_PATH = path.join(__dirname, '../storage/digest_state.json');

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

function updateCumulativeJobs(newJobs) {
    ensureStorage();
    try {
        const existingJobs = JSON.parse(fs.readFileSync(ALL_JOBS_PATH, 'utf8'));
        const jobMap = new Map();

        existingJobs.forEach(job => jobMap.set(job.contentHash, job));

        newJobs.forEach(job => {
            if (!jobMap.has(job.contentHash)) {
                jobMap.set(job.contentHash, {
                    ...job,
                    addedAt: new Date().toISOString()
                });
            } else {
                // Update existing job if new snippet is available
                const existing = jobMap.get(job.contentHash);
                if ((!existing.snippet || existing.snippet.length < 10) && job.snippet) {
                    existing.snippet = job.snippet;
                    jobMap.set(job.contentHash, existing);
                }
            }
        });

        const cumulativeJobs = Array.from(jobMap.values());
        fs.writeFileSync(ALL_JOBS_PATH, JSON.stringify(cumulativeJobs, null, 2));
        return cumulativeJobs;
    } catch (error) {
        console.error('Error updating cumulative jobs storage:', error.message);
        return newJobs;
    }
}

async function generateJobDigest(currentFetchedJobs) {
    ensureStorage();
    const editionNumber = getNextEditionNumber();
    const allActiveJobs = updateCumulativeJobs(currentFetchedJobs);

    const localJobs = allActiveJobs.filter(j => /ghana|accra|kumasi|takoradi|tamale/i.test(j.location || '') || /ghana/i.test(j.title));
    const internationalJobs = allActiveJobs.filter(j => !/ghana|accra|kumasi|takoradi|tamale/i.test(j.location || '') && !/ghana/i.test(j.title));

    let digestText = `Active Job Openings: Edition ${editionNumber}\n\n`;

    digestText += `Local Opportunities (Ghana)\n`;
    if (localJobs.length > 0) {
        localJobs.forEach((job, index) => {
            const cleanDesc = (job.snippet && job.snippet.length > 5)
                ? job.snippet.replace(/<[^>]*>/g, '').trim().substring(0, 140) + '...'
                : `Exciting career opportunity for ${job.title} at ${job.company}. Open to qualified professionals across Africa and worldwide.`;

            const cleanQual = job.minQualifications || 'Relevant professional background, practical skills, or portfolio (skills-based and entry/mid-level candidates welcome).';

            digestText += `${index + 1}. ${job.title} at ${job.company}\n`;
            digestText += `   - Description: ${cleanDesc}\n`;
            digestText += `   - Location: ${job.location}\n`;
            digestText += `   - Minimum Qualifications: ${cleanQual}\n`;
            digestText += `   - Apply: ${job.link}\n\n`;
        });
    } else {
        digestText += `- New local Ghana listings updating shortly.\n\n`;
    }

    digestText += `International & Global Remote Opportunities\n`;
    if (internationalJobs.length > 0) {
        internationalJobs.forEach((job, index) => {
            const cleanDesc = (job.snippet && job.snippet.length > 5)
                ? job.snippet.replace(/<[^>]*>/g, '').trim().substring(0, 140) + '...'
                : `Exciting career opportunity for ${job.title} at ${job.company}. Open to qualified professionals across Africa and worldwide.`;

            const cleanQual = job.minQualifications || 'Relevant professional background, practical skills, or portfolio (skills-based and entry/mid-level candidates welcome).';

            digestText += `${index + 1}. ${job.title} at ${job.company}\n`;
            digestText += `   - Description: ${cleanDesc}\n`;
            digestText += `   - Location: ${job.location}\n`;
            digestText += `   - Minimum Qualifications: ${cleanQual}\n`;
            digestText += `   - Apply: ${job.link}\n\n`;
        });
    } else {
        digestText += `- New international remote listings updating shortly.\n\n`;
    }

    digestText += `Safety Reminder: While we curate opportunities from trusted sources, please exercise caution. Never pay any money or fees to apply or secure employment.\n\n`;
    digestText += `#DailyOpportunityHub #CareerGrowth #RemoteJobs #GhanaJobs #JobSearch #Edition${editionNumber}`;

    return {
        editionNumber,
        digestText,
        localCount: localJobs.length,
        internationalCount: internationalJobs.length,
        totalActiveJobs: allActiveJobs.length
    };
}

module.exports = { generateJobDigest };
